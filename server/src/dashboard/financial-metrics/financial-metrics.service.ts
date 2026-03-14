import { Injectable } from '@nestjs/common';

@Injectable()
export class FinancialMetricsService {
  /**
   * Calcula a porcentagem do limite mensal que já foi consumida.
   * @param totalSpent Valor total gasto
   * @param monthlyLimit Limite mensal configurado
   * @returns Porcentagem com 2 casas decimais
   */
  calculatePercentageUsed(totalSpent: number, monthlyLimit: number): number {
    if (monthlyLimit <= 0) {
      return totalSpent > 0 ? 100 : 0;
    }

    const percentage = (totalSpent / monthlyLimit) * 100;
    return parseFloat(percentage.toFixed(2));
  }

  /**
   * Calcula o progresso temporal dentro de um ciclo financeiro.
   * @param startDate Início do ciclo
   * @param endDate Fim do ciclo
   * @param referenceDate Data atual/referência
   */
  calculateTimeProgress(
    startDate: Date,
    endDate: Date,
    referenceDate: Date,
  ): { percentage: number; daysElapsed: number; totalDays: number } {
    const totalMs = endDate.getTime() - startDate.getTime();
    const elapsedMs = referenceDate.getTime() - startDate.getTime();

    if (totalMs <= 0) {
      return { percentage: 0, daysElapsed: 0, totalDays: 0 };
    }

    let percentage = (elapsedMs / totalMs) * 100;

    // Clamping entre 0 e 100
    percentage = Math.max(0, Math.min(100, percentage));

    const totalDays = totalMs / (1000 * 60 * 60 * 24);
    const daysElapsed = Math.max(0, elapsedMs / (1000 * 60 * 60 * 24));

    return {
      percentage: parseFloat(percentage.toFixed(2)),
      daysElapsed: parseFloat(daysElapsed.toFixed(2)),
      totalDays: parseFloat(totalDays.toFixed(2)),
    };
  }
}
