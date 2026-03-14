import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { TransactionsService } from './transactions.service';
import { TransactionType } from '@prisma/client';

interface AuthUser {
  id: string;
  householdId: string;
}

describe('TransactionsService', () => {
  let service: TransactionsService;
  let prisma: {
    transaction: {
      create: jest.Mock;
      findMany: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
  };

  const user: AuthUser = {
    id: 'user-1',
    householdId: 'household-1',
  };

  beforeEach(async () => {
    prisma = {
      transaction: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<TransactionsService>(TransactionsService);
  });

  describe('create', () => {
    it('deve criar transação com householdId e paidById do usuário logado', async () => {
      prisma.transaction.create.mockImplementation(async ({ data }) => ({
        id: 'tx-1',
        ...data,
      }));

      const result = await service.create(user, {
        amount: 100,
        description: 'Jantar',
        type: TransactionType.EXPENSE,
        categoryId: 'cat-1',
        isShared: true,
      });

      expect(prisma.transaction.create).toHaveBeenCalledWith({
        data: {
          amount: 100,
          description: 'Jantar',
          type: TransactionType.EXPENSE,
          categoryId: 'cat-1',
          isShared: true,
          splitRatio: 0.5,
          paidById: 'user-1',
          householdId: 'household-1',
        },
      });
      expect(result).toMatchObject({
        id: 'tx-1',
        amount: 100,
      });
    });
  });

  describe('findAll', () => {
    it('deve listar transações filtradas exclusivamente pelo householdId do usuário', async () => {
      prisma.transaction.findMany.mockResolvedValue([
        { id: 'tx-1', householdId: 'household-1' },
      ]);

      const result = await service.findAll(user);

      expect(prisma.transaction.findMany).toHaveBeenCalledWith({
        where: { householdId: 'household-1' },
        orderBy: { date: 'desc' },
      });
      expect(result).toHaveLength(1);
      expect(result[0].householdId).toBe('household-1');
    });
  });

  describe('update', () => {
    it('deve atualizar transação quando pertencer ao mesmo householdId', async () => {
      prisma.transaction.findUnique.mockResolvedValue({
        id: 'tx-1',
        householdId: 'household-1',
      });
      prisma.transaction.update.mockResolvedValue({
        id: 'tx-1',
        householdId: 'household-1',
        description: 'Jantar editado',
      });

      const result = await service.update(user, 'tx-1', {
        description: 'Jantar editado',
      });

      expect(prisma.transaction.findUnique).toHaveBeenCalledWith({
        where: { id: 'tx-1' },
      });
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: 'tx-1' },
        data: { description: 'Jantar editado' },
      });
      expect(result.description).toBe('Jantar editado');
    });

    it('deve lançar ForbiddenException se transação pertencer a outro householdId', async () => {
      prisma.transaction.findUnique.mockResolvedValue({
        id: 'tx-2',
        householdId: 'household-2',
      });

      await expect(
        service.update(user, 'tx-2', { description: 'Hack' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.transaction.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('deve deletar transação quando pertencer ao mesmo householdId', async () => {
      prisma.transaction.findUnique.mockResolvedValue({
        id: 'tx-1',
        householdId: 'household-1',
      });
      prisma.transaction.delete.mockResolvedValue({
        id: 'tx-1',
        householdId: 'household-1',
      });

      const result = await service.remove(user, 'tx-1');

      expect(prisma.transaction.findUnique).toHaveBeenCalledWith({
        where: { id: 'tx-1' },
      });
      expect(prisma.transaction.delete).toHaveBeenCalledWith({
        where: { id: 'tx-1' },
      });
      expect(result.id).toBe('tx-1');
    });

    it('deve lançar ForbiddenException se transação pertencer a outro householdId', async () => {
      prisma.transaction.findUnique.mockResolvedValue({
        id: 'tx-2',
        householdId: 'household-2',
      });

      await expect(service.remove(user, 'tx-2')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.transaction.delete).not.toHaveBeenCalled();
    });
  });
});

