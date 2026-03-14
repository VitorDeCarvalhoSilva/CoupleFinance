import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';

interface AuthUser {
  id: string;
  householdId: string | null;
}

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  private checkHousehold(user: AuthUser) {
    if (!user.householdId) {
      throw new ForbiddenException(
        'Você precisa pertencer a um Lar para realizar esta operação',
      );
    }
    return user.householdId;
  }

  async create(user: AuthUser, dto: CreateTransactionDto) {
    const householdId = this.checkHousehold(user);

    const splitRatio =
      dto.isShared === true ? dto.splitRatio ?? 0.5 : dto.splitRatio ?? 1;

    return this.prisma.transaction.create({
      data: {
        amount: dto.amount,
        description: dto.description,
        type: dto.type,
        categoryId: dto.categoryId,
        isShared: dto.isShared,
        splitRatio,
        paidById: user.id,
        householdId,
      },
    });
  }

  async findAll(user: AuthUser, userId?: string) {
    if (!user.householdId) {
      return [];
    }

    const where: any = {
      householdId: user.householdId,
    };

    // Se um userId for passado, adicionamos ao filtro.
    // A segurança é mantida pois o householdId SEMPRE faz parte da query.
    // Se o userId pertencer a outro Lar, o resultado será [] naturalmente.
    if (
      userId &&
      userId !== 'undefined' &&
      userId !== 'null' &&
      userId.trim() !== ''
    ) {
      where.paidById = userId.trim();
    }

    return this.prisma.transaction.findMany({
      where,
      orderBy: { date: 'desc' },
    });
  }

  async findOne(user: AuthUser, id: string) {
    const householdId = this.checkHousehold(user);

    const transaction = await this.prisma.transaction.findFirst({
      where: { id, householdId },
    });

    if (!transaction) {
      throw new NotFoundException('Transação não encontrada');
    }

    return transaction;
  }

  async update(user: AuthUser, id: string, dto: UpdateTransactionDto) {
    const householdId = this.checkHousehold(user);

    const existing = await this.prisma.transaction.findUnique({
      where: { id },
    });

    if (!existing || existing.householdId !== householdId) {
      throw new ForbiddenException(
        'Você não tem permissão para alterar esta transação',
      );
    }

    return this.prisma.transaction.update({
      where: { id },
      data: dto,
    });
  }

  async remove(user: AuthUser, id: string) {
    const householdId = this.checkHousehold(user);

    const existing = await this.prisma.transaction.findUnique({
      where: { id },
    });

    if (!existing || existing.householdId !== householdId) {
      throw new ForbiddenException(
        'Você não tem permissão para excluir esta transação',
      );
    }

    return this.prisma.transaction.delete({
      where: { id },
    });
  }
}

