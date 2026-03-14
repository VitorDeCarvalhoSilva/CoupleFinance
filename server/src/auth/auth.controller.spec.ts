import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtService } from '@nestjs/jwt';

describe('AuthController', () => {
  let controller: AuthController;
  let authService: {
    register: jest.Mock;
    login: jest.Mock;
    createHousehold: jest.Mock;
    joinHousehold: jest.Mock;
    verifyGoogleToken: jest.Mock;
  };

  beforeEach(async () => {
    authService = {
      register: jest.fn(),
      login: jest.fn(),
      createHousehold: jest.fn(),
      joinHousehold: jest.fn(),
      verifyGoogleToken: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        {
          provide: JwtService,
          useValue: {
            verifyAsync: jest.fn(),
            sign: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  describe('POST /auth/register', () => {
    it('deve delegar para o AuthService e retornar o usuário sem senha', async () => {
      authService.register.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        name: 'Test User',
        householdId: null,
      });

      const result = await controller.register({
        email: 'test@example.com',
        password: 'plain-password',
        name: 'Test User',
      });

      expect(authService.register).toHaveBeenCalledWith({
        email: 'test@example.com',
        password: 'plain-password',
        name: 'Test User',
      });
      expect(result).toEqual({
        id: 'user-1',
        email: 'test@example.com',
        name: 'Test User',
        householdId: null,
      });
      // garante que não há campo de senha no retorno da controller
      expect('password' in result).toBe(false);
    });
  });

  describe('POST /auth/login', () => {
    it('deve delegar para o AuthService e retornar um token JWT e o usuário', async () => {
      const mockResponse = {
        access_token: 'jwt-token',
        user: {
          id: 'user-1',
          name: 'Test User',
          email: 'test@example.com',
          householdId: null,
        },
      };
      authService.login.mockResolvedValue(mockResponse);

      const result = await controller.login({
        email: 'test@example.com',
        password: 'plain-password',
      });

      expect(authService.login).toHaveBeenCalledWith({
        email: 'test@example.com',
        password: 'plain-password',
      });
      expect(result).toEqual(mockResponse);
    });
  });

  describe('POST /auth/household/create', () => {
    it('deve criar um novo lar quando não houver inviteCode', async () => {
      authService.createHousehold.mockResolvedValue({
        id: 'household-1',
        name: 'Nosso Lar',
        inviteCode: 'CF-A1B2C3',
      });

      const dto = { name: 'Nosso Lar' };
      const req = { user: { id: 'user-1' } };
      const result = await controller.createHousehold(req as any, dto);

      expect(authService.createHousehold).toHaveBeenCalledWith('user-1', dto);
      expect(result).toEqual({
        id: 'household-1',
        name: 'Nosso Lar',
        inviteCode: 'CF-A1B2C3',
      });
    });
  });

  describe('POST /auth/household/join', () => {
    it('deve vincular usuário a um lar existente quando inviteCode for fornecido', async () => {
      authService.joinHousehold.mockResolvedValue({
        id: 'household-1',
        name: 'Nosso Lar',
        inviteCode: 'CF-A1B2C3',
      });

      const dto = { inviteCode: 'CF-A1B2C3' };
      const req = { user: { id: 'user-1' } };
      const result = await controller.joinHousehold(req as any, dto);

      expect(authService.joinHousehold).toHaveBeenCalledWith('user-1', dto);
      expect(result).toEqual({
        id: 'household-1',
        name: 'Nosso Lar',
        inviteCode: 'CF-A1B2C3',
      });
    });
  });

  describe('POST /auth/google', () => {
    it('deve delegar para o AuthService.verifyGoogleToken e retornar o token JWT local', async () => {
      authService.verifyGoogleToken.mockResolvedValue({
        access_token: 'jwt-from-google-login',
      });

      const result = await controller.googleLogin({
        googleToken: 'google-token',
      });

      expect(authService.verifyGoogleToken).toHaveBeenCalledWith({
        googleToken: 'google-token',
      });
      expect(result).toEqual({
        access_token: 'jwt-from-google-login',
      });
    });
  });
});

