import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { UnauthorizedException, BadRequestException } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';

jest.mock('bcrypt');
const verifyIdTokenMock = jest.fn();

jest.mock('google-auth-library', () => ({
  OAuth2Client: jest.fn().mockImplementation(() => ({
    verifyIdToken: verifyIdTokenMock,
  })),
}));

const bcryptHashMock = bcrypt.hash as jest.Mock;
const bcryptCompareMock = bcrypt.compare as jest.Mock;

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    user: {
      create: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
    };
    household: {
      create: jest.Mock;
      findUnique: jest.Mock;
    };
  };
  let jwtService: JwtService;

  beforeEach(async () => {
    prisma = {
      user: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      household: {
        create: jest.fn(),
        findUnique: jest.fn(),
      },
    };

    const jwtServiceMock = {
      sign: jest.fn().mockReturnValue('signed-jwt-token'),
    } as unknown as JwtService;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwtServiceMock },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    jwtService = module.get<JwtService>(JwtService);

    bcryptHashMock.mockReset();
    bcryptCompareMock.mockReset();
  });

  describe('register', () => {
    it('deve criar usuário e hashear a senha usando bcrypt', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      bcryptHashMock.mockResolvedValue('hashed-password');
      prisma.user.create.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        password: 'hashed-password',
        name: 'Test User',
        householdId: null,
      });

      const result = await service.register({
        email: 'test@example.com',
        password: 'plain-password',
        name: 'Test User',
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'test@example.com' },
      });
      expect(bcryptHashMock).toHaveBeenCalledWith('plain-password', 10);
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: {
          email: 'test@example.com',
          password: 'hashed-password',
          name: 'Test User',
        },
      });
      expect(result).toEqual({
        id: 'user-1',
        email: 'test@example.com',
        name: 'Test User',
        householdId: null,
      });
    });

    it('deve lançar erro se e-mail já estiver cadastrado', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'existing-user',
        email: 'test@example.com',
        password: 'hashed-password',
        name: 'Existing User',
        householdId: null,
      });

      await expect(
        service.register({
          email: 'test@example.com',
          password: 'plain-password',
          name: 'Test User',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('login', () => {
    it('deve validar credenciais e retornar um token JWT', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        password: 'hashed-password',
        name: 'Test User',
        householdId: 'household-1',
      });
      bcryptCompareMock.mockResolvedValue(true);

      const result = await service.login({
        email: 'test@example.com',
        password: 'plain-password',
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'test@example.com' },
      });
      expect(bcryptCompareMock).toHaveBeenCalledWith(
        'plain-password',
        'hashed-password',
      );
      expect(jwtService.sign).toHaveBeenCalledWith({
        sub: 'user-1',
        email: 'test@example.com',
        householdId: 'household-1',
      });
      expect(result).toEqual({
        access_token: 'signed-jwt-token',
        user: {
          id: 'user-1',
          name: 'Test User',
          email: 'test@example.com',
          householdId: 'household-1',
        },
      });
    });

    it('deve lançar UnauthorizedException se usuário não existir', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login({
          email: 'unknown@example.com',
          password: 'plain-password',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('deve lançar UnauthorizedException se a senha for inválida', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        password: 'hashed-password',
        name: 'Test User',
        householdId: 'household-1',
      });
      bcryptCompareMock.mockResolvedValue(false);

      await expect(
        service.login({
          email: 'test@example.com',
          password: 'wrong-password',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('createHousehold', () => {
    it('deve criar um novo lar com inviteCode único e vincular o usuário', async () => {
      prisma.household.create.mockImplementation(async ({ data }) => ({
        id: 'household-1',
        name: data.name,
        inviteCode: data.inviteCode,
        billingDay: 1,
        monthlyLimit: null,
      }));

      prisma.user.update.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        password: 'hashed-password',
        name: 'Test User',
        householdId: 'household-1',
      });

      const result = await service.createHousehold('user-1', {
        name: 'Nosso Lar',
      });

      expect(prisma.household.create).toHaveBeenCalled();
      const createArgs = prisma.household.create.mock.calls[0][0];
      const inviteCode: string = createArgs.data.inviteCode;
      expect(inviteCode).toBeDefined();
      expect(typeof inviteCode).toBe('string');
      expect(inviteCode.startsWith('CF-')).toBe(true);
      expect(inviteCode.length).toBe(9); // "CF-" + 6 caracteres
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { householdId: 'household-1' },
      });
      expect(result).toMatchObject({
        id: 'household-1',
        name: 'Nosso Lar',
      });
    });

    it('deve tentar gerar um novo inviteCode quando já existir (P2002)', async () => {
      const uniqueConstraintError = Object.assign(new Error('Unique'), {
        code: 'P2002',
      });

      prisma.household.create
        .mockRejectedValueOnce(uniqueConstraintError)
        .mockResolvedValueOnce({
          id: 'household-2',
          name: 'Nosso Lar',
          inviteCode: 'CF-A1B2C3',
          billingDay: 1,
          monthlyLimit: null,
        });

      prisma.user.update.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        password: 'hashed-password',
        name: 'Test User',
        householdId: 'household-2',
      });

      const result = await service.createHousehold('user-1', {
        name: 'Nosso Lar',
      });

      expect(prisma.household.create).toHaveBeenCalledTimes(2);
      expect(result).toMatchObject({
        id: 'household-2',
        inviteCode: 'CF-A1B2C3',
      });
    });
  });

  describe('joinHousehold', () => {
    it('deve vincular usuário a um lar existente quando inviteCode for fornecido', async () => {
      prisma.household.findUnique.mockResolvedValue({
        id: 'household-1',
        name: 'Nosso Lar',
        inviteCode: 'CF-A1B2C3',
        billingDay: 1,
        monthlyLimit: null,
        _count: { members: 1 },
      });
      prisma.user.update.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        password: 'hashed-password',
        name: 'Test User',
        householdId: 'household-1',
      });

      const result = await service.joinHousehold('user-1', {
        inviteCode: 'CF-A1B2C3',
      });

      expect(prisma.household.findUnique).toHaveBeenCalledWith({
        where: { inviteCode: 'CF-A1B2C3' },
        include: { _count: { select: { members: true } } },
      });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { householdId: 'household-1' },
      });
      expect(result).toMatchObject({
        id: 'household-1',
        inviteCode: 'CF-A1B2C3',
      });
    });

    it('deve lançar ForbiddenException quando o limite de 2 membros for atingido', async () => {
      prisma.household.findUnique.mockResolvedValue({
        id: 'household-1',
        name: 'Nosso Lar',
        inviteCode: 'CF-A1B2C3',
        billingDay: 1,
        monthlyLimit: null,
        _count: { members: 2 },
      });

      await expect(
        service.joinHousehold('user-1', {
          inviteCode: 'CF-A1B2C3',
        }),
      ).rejects.toThrow('O limite de membros (2) para este Lar já foi atingido');
    });

    it('deve lançar BadRequestException quando inviteCode não existir', async () => {
      prisma.household.findUnique.mockResolvedValue(null);

      await expect(
        service.joinHousehold('user-1', {
          inviteCode: 'CF-XXXXX1',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('verifyGoogleToken', () => {
    const googleToken = 'valid-google-token';
    const email = 'googleuser@example.com';
    const name = 'Google User';
    const picture = 'http://avatar.example.com/img.png';

    beforeEach(() => {
      process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
      verifyIdTokenMock.mockReset();
    });

    it('deve criar novo usuário quando e-mail não existir e retornar token JWT', async () => {
      verifyIdTokenMock.mockResolvedValue({
        getPayload: () => ({
          email,
          name,
          picture,
        }),
      });

      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'user-google-1',
        email,
        name,
        avatarUrl: picture,
        password: null,
        householdId: null,
      });

      const result = await service.verifyGoogleToken({ googleToken });
      expect(verifyIdTokenMock).toHaveBeenCalledWith({
        idToken: googleToken,
        audience: 'test-google-client-id',
      });
      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email },
      });
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: {
          email,
          name,
          avatarUrl: picture,
        },
      });
      expect(jwtService.sign).toHaveBeenCalledWith({
        sub: 'user-google-1',
        email,
        householdId: null,
      });
      expect(result).toEqual({ access_token: 'signed-jwt-token' });
    });

    it('deve reutilizar usuário existente e não criar duplicado', async () => {
      verifyIdTokenMock.mockResolvedValue({
        getPayload: () => ({
          email,
          name,
          picture,
        }),
      });

      prisma.user.findUnique.mockResolvedValue({
        id: 'user-google-2',
        email,
        name,
        avatarUrl: picture,
        password: null,
        householdId: 'household-1',
      });

      const result = await service.verifyGoogleToken({ googleToken });

      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(jwtService.sign).toHaveBeenCalledWith({
        sub: 'user-google-2',
        email,
        householdId: 'household-1',
      });
      expect(result).toEqual({ access_token: 'signed-jwt-token' });
    });

    it('deve lançar UnauthorizedException se token Google for inválido', async () => {
      verifyIdTokenMock.mockRejectedValue(new Error('invalid token'));

      await expect(
        service.verifyGoogleToken({ googleToken: 'invalid-token' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});

