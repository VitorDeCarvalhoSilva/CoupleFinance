import { Injectable, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BillingCycleService } from './billing-cycle/billing-cycle.service';
import { FinancialMetricsService } from './financial-metrics/financial-metrics.service';
import { TransactionType } from '@prisma/client';

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly billingCycleService: BillingCycleService,
    private readonly financialMetricsService: FinancialMetricsService,
  ) {}

  private async getHousehold(householdId: string | null) {
    if (!householdId) {
      throw new ForbiddenException('Usuário não pertence a um Lar');
    }

    const household = await this.prisma.household.findUnique({
      where: { id: householdId },
      select: { id: true, billingDay: true, monthlyLimit: true },
    });

    if (!household) {
      throw new ForbiddenException('Lar não encontrado');
    }

    return household;
  }

  async getTopJointExpenses(householdId: string | null) {
    const household = await this.getHousehold(householdId);
    const cycle = this.billingCycleService.calculateCycleWindow(
      household.billingDay,
      new Date(),
    );

    const aggregations = await this.prisma.transaction.groupBy({
      by: ['categoryId'],
      where: {
        householdId: household.id,
        type: TransactionType.EXPENSE,
        isShared: true,
        date: {
          gte: cycle.startDate,
          lte: cycle.endDate,
        },
      },
      _sum: {
        amount: true,
      },
      orderBy: {
        _sum: {
          amount: 'desc',
        },
      },
      take: 5,
    });

    const categoryIds = aggregations.map((a) => a.categoryId);
    const categories = await this.prisma.category.findMany({
      where: {
        id: { in: categoryIds },
      },
      select: {
        id: true,
        name: true,
        color: true,
        icon: true,
      },
    });

    const data = aggregations.map((agg) => {
      const category = categories.find((c) => c.id === agg.categoryId);
      return {
        categoryId: agg.categoryId,
        name: category?.name || 'Outros',
        color: category?.color || '#ccc',
        icon: category?.icon || 'tag',
        totalAmount: Number(agg._sum.amount),
      };
    });

    return {
      cycle,
      data,
    };
  }

  async getHistory(householdId: string | null) {
    const household = await this.getHousehold(householdId);
    const results: { label: string; totalAmount: number }[] = [];
    const now = new Date();

    for (let i = 5; i >= 0; i--) {
      const refDate = new Date(now.getFullYear(), now.getMonth() - i, 15);
      const cycle = this.billingCycleService.calculateCycleWindow(
        household.billingDay,
        refDate,
      );

      const aggregation = await this.prisma.transaction.aggregate({
        where: {
          householdId: household.id,
          isShared: true,
          type: TransactionType.EXPENSE,
          date: {
            gte: cycle.startDate,
            lte: cycle.endDate,
          },
        },
        _sum: {
          amount: true,
        },
      });

      const label = cycle.startDate.toLocaleString('pt-BR', {
        month: 'short',
        year: '2-digit',
      }).replace('.', '');

      results.push({
        label: label.charAt(0).toUpperCase() + label.slice(1),
        totalAmount: Number(aggregation._sum.amount) || 0,
      });
    }

    return {
      cycle: this.billingCycleService.calculateCycleWindow(household.billingDay, now),
      data: results,
    };
  }

  async getBurnRate(householdId: string | null) {
    const household = await this.getHousehold(householdId);
    const now = new Date();
    const cycle = this.billingCycleService.calculateCycleWindow(
      household.billingDay,
      now,
    );

    // 1. Somar gastos compartilhados do ciclo atual
    const aggregation = await this.prisma.transaction.aggregate({
      where: {
        householdId: household.id,
        type: TransactionType.EXPENSE,
        isShared: true,
        date: {
          gte: cycle.startDate,
          lte: cycle.endDate,
        },
      },
      _sum: {
        amount: true,
      },
    });

    const totalSpent = Number(aggregation._sum.amount) || 0;
    const limit = Number(household.monthlyLimit) || 0;

    // 2. Calcular porcentagens usando o FinancialMetricsService
    const percentageSpent = this.financialMetricsService.calculatePercentageUsed(
      totalSpent,
      limit,
    );

    const timeProgress = this.financialMetricsService.calculateTimeProgress(
      cycle.startDate,
      cycle.endDate,
      now,
    );

    // 3. Lógica de Alerta: > 50% gasto ANTES de 50% do tempo
    const alert = percentageSpent > 50 && timeProgress.percentage < 50;

    return {
      cycle,
      metrics: {
        totalSpent,
        limit,
        percentageSpent,
        timePercentage: timeProgress.percentage,
        alert,
      },
    };
  }

  async getHeatmap(householdId: string | null, referenceDate: Date = new Date()) {
    const household = await this.getHousehold(householdId);
    
    // 1. Calcular início (Domingo) e fim (Sábado) da semana de referência
    const startOfWeek = new Date(referenceDate);
    startOfWeek.setDate(referenceDate.getDate() - referenceDate.getDay());
    startOfWeek.setHours(0, 0, 0, 0);

    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);
    endOfWeek.setHours(23, 59, 59, 999);

    // 2. Buscar despesas compartilhadas no intervalo de 7 dias
    const transactions = await this.prisma.transaction.findMany({
      where: {
        householdId: household.id,
        type: TransactionType.EXPENSE,
        isShared: true,
        date: {
          gte: startOfWeek,
          lte: endOfWeek,
        },
      },
      select: {
        amount: true,
        date: true,
      },
    });

    // 3. Organizar em array de 7 dias (Domingo a Sábado)
    const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    let totalWeekly = 0;

    const days = dayNames.map((name, index) => {
      const dateForDay = new Date(startOfWeek);
      dateForDay.setDate(startOfWeek.getDate() + index);

      // Regra Crítica: Se o dia é posterior a "hoje", valor é obrigatoriamente 0
      if (dateForDay.getTime() > referenceDate.getTime()) {
        return { day: name, amount: 0 };
      }

      // Soma gastos do dia específico
      const dayAmount = transactions
        .filter((t) => {
          const txDate = new Date(t.date);
          return (
            txDate.getFullYear() === dateForDay.getFullYear() &&
            txDate.getMonth() === dateForDay.getMonth() &&
            txDate.getDate() === dateForDay.getDate()
          );
        })
        .reduce((sum, t) => sum + Number(t.amount), 0);

      totalWeekly += dayAmount;
      return { day: name, amount: parseFloat(dayAmount.toFixed(2)) };
    });

    return {
      totalWeekly: parseFloat(totalWeekly.toFixed(2)),
      days,
    };
  }

  async getTopIndividualExpenses(householdId: string | null) {
    const household = await this.getHousehold(householdId);
    const cycle = this.billingCycleService.calculateCycleWindow(
      household.billingDay,
      new Date(),
    );

    // 1. Buscar membros do Lar
    const members = await this.prisma.user.findMany({
      where: { householdId: household.id },
      select: { id: true, name: true },
    });

    const responseData: any = {};

    // 2. Para cada membro, calcular o Top 5 Individual
    for (const member of members) {
      const aggregations = await this.prisma.transaction.groupBy({
        by: ['categoryId'],
        where: {
          householdId: household.id,
          paidById: member.id,
          type: TransactionType.EXPENSE,
          isShared: false,
          date: {
            gte: cycle.startDate,
            lte: cycle.endDate,
          },
        },
        _sum: {
          amount: true,
        },
        orderBy: {
          _sum: {
            amount: 'desc',
          },
        },
        take: 5,
      });

      const categoryIds = aggregations.map((a) => a.categoryId);
      const categories = await this.prisma.category.findMany({
        where: { id: { in: categoryIds } },
        select: { id: true, name: true, color: true, icon: true },
      });

      responseData[member.id] = aggregations.map((agg) => {
        const category = categories.find((c) => c.id === agg.categoryId);
        return {
          categoryId: agg.categoryId,
          name: category?.name || 'Outros',
          color: category?.color || '#ccc',
          icon: category?.icon || 'tag',
          totalAmount: Number(agg._sum.amount),
        };
      });
    }

    return {
      cycle,
      data: responseData,
    };
  }
}
