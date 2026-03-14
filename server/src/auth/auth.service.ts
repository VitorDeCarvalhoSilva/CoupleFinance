import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { Household } from '@prisma/client';
import { OAuth2Client } from 'google-auth-library';

export interface RegisterDto {
  email: string;
  password: string;
  name: string;
}

export interface LoginDto {
  email: string;
  password: string;
}

export interface CreateHouseholdDto {
  name?: string;
}

export interface JoinHouseholdDto {
  inviteCode: string;
}

export interface GoogleLoginDto {
  googleToken: string;
}

@Injectable()
export class AuthService {
  private readonly googleClient: OAuth2Client;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {
    this.googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
  }

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (existing) {
      throw new BadRequestException('E-mail já cadastrado');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        password: hashedPassword,
        name: dto.name,
      },
    });

    const { password, ...safeUser } = user;
    return safeUser;
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user || !user.password) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const payload = {
      sub: user.id,
      email: user.email,
      householdId: user.householdId,
    };

    const accessToken = this.jwtService.sign(payload);

    return {
      access_token: accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        householdId: user.householdId,
      },
    };
  }

  async createHousehold(
    userId: string,
    dto: CreateHouseholdDto,
  ): Promise<Household> {
    const household = await this.createHouseholdWithUniqueCode(
      dto.name ?? 'Nosso Lar',
    );

    await this.prisma.user.update({
      where: { id: userId },
      data: { householdId: household.id },
    });

    return household;
  }

  async joinHousehold(
    userId: string,
    dto: JoinHouseholdDto,
  ): Promise<Household> {
    const household = await this.prisma.household.findUnique({
      where: { inviteCode: dto.inviteCode },
      include: { _count: { select: { members: true } } },
    });

    if (!household) {
      throw new BadRequestException('Código de convite inválido');
    }

    if (household._count.members >= 2) {
      throw new ForbiddenException(
        'O limite de membros (2) para este Lar já foi atingido',
      );
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { householdId: household.id },
    });

    return household;
  }

  private async createHouseholdWithUniqueCode(name: string): Promise<Household> {
    while (true) {
      const inviteCode = this.generateInviteCode();
      try {
        const household = await this.prisma.household.create({
          data: {
            name,
            inviteCode,
          },
        });
        return household;
      } catch (error) {
        const typedError = error as { code?: string };
        if (typedError.code === 'P2002') {
          continue;
        }
        throw error;
      }
    }
  }

  private generateInviteCode(): string {
    const prefix = 'CF-';
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const length = 6;
    let suffix = '';
    for (let index = 0; index < length; index += 1) {
      const randomIndex = Math.floor(Math.random() * chars.length);
      suffix += chars[randomIndex];
    }
    return `${prefix}${suffix}`;
  }

  async verifyGoogleToken(
    dto: GoogleLoginDto,
  ): Promise<{ access_token: string }> {
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: dto.googleToken,
        audience: process.env.GOOGLE_CLIENT_ID,
      });

      const payload = ticket.getPayload();

      if (!payload?.email) {
        throw new UnauthorizedException('Token do Google inválido');
      }

      const email = payload.email;
      const name = payload.name ?? email.split('@')[0];
      const avatarUrl = payload.picture;

      let user = await this.prisma.user.findUnique({
        where: { email },
      });

      if (!user) {
        user = await this.prisma.user.create({
          data: {
            email,
            name,
            avatarUrl,
          },
        });
      }

      const jwtPayload = {
        sub: user.id,
        email: user.email,
        householdId: user.householdId,
      };

      const accessToken = this.jwtService.sign(jwtPayload);

      return { access_token: accessToken };
    } catch (error) {
      throw new UnauthorizedException('Token do Google inválido');
    }
  }
}

