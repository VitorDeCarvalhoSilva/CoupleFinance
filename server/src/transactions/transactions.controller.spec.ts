import 'reflect-metadata';
import { Test, TestingModule } from '@nestjs/testing';
import { TransactionType } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TransactionsController } from './transactions.controller';
import { TransactionsService } from './transactions.service';
import { JwtService } from '@nestjs/jwt';

describe('TransactionsController', () => {
  let controller: TransactionsController;
  let service: {
    create: jest.Mock;
    findAll: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
  };

  const user = {
    id: 'user-1',
    householdId: 'household-1',
  };

  beforeEach(async () => {
    service = {
      create: jest.fn(),
      findAll: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TransactionsController],
      providers: [
        { provide: TransactionsService, useValue: service },
        {
          provide: JwtService,
          useValue: {
            verifyAsync: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<TransactionsController>(TransactionsController);
  });

  describe('POST /transactions', () => {
    it('deve delegar para o service.create com usuário do JWT', async () => {
      service.create.mockResolvedValue({
        id: 'tx-1',
        amount: 100,
      });

      const req = { user };
      const body = {
        amount: 100,
        description: 'Cinema',
        type: TransactionType.EXPENSE,
        categoryId: 'cat-1',
        isShared: true,
      };

      const result = await controller.create(req as any, body as any);

      expect(service.create).toHaveBeenCalledWith(user, body);
      expect(result).toEqual({
        id: 'tx-1',
        amount: 100,
      });
    });
  });

  describe('GET /transactions', () => {
    it('deve delegar para o service.findAll com usuário do JWT', async () => {
      service.findAll.mockResolvedValue([]);

      const req = { user };
      const result = await controller.findAll(req as any);

      expect(service.findAll).toHaveBeenCalledWith(user, undefined);
      expect(result).toEqual([]);
    });
  });

  describe('PATCH /transactions/:id', () => {
    it('deve delegar para o service.update com usuário do JWT', async () => {
      service.update.mockResolvedValue({
        id: 'tx-1',
        description: 'Editado',
      });

      const req = { user };
      const dto = { description: 'Editado' };

      const result = await controller.update(req as any, 'tx-1', dto as any);

      expect(service.update).toHaveBeenCalledWith(user, 'tx-1', dto);
      expect(result).toEqual({
        id: 'tx-1',
        description: 'Editado',
      });
    });
  });

  describe('DELETE /transactions/:id', () => {
    it('deve delegar para o service.remove com usuário do JWT', async () => {
      service.remove.mockResolvedValue({ id: 'tx-1' });

      const req = { user };

      const result = await controller.remove(req as any, 'tx-1');

      expect(service.remove).toHaveBeenCalledWith(user, 'tx-1');
      expect(result).toEqual({ id: 'tx-1' });
    });
  });

  describe('segurança e autenticação', () => {
    it('deve estar protegido pelo JwtAuthGuard no nível de classe', () => {
      const guards = Reflect.getMetadata(
        '__guards__',
        TransactionsController,
      ) as Array<new () => unknown> | undefined;

      expect(guards).toBeDefined();
      expect(guards && guards[0]).toBe(JwtAuthGuard);
    });
  });
});

