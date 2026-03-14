import { Injectable } from '@nestjs/common';

@Injectable()
export class BillingCycleService {
  /**
   * Calcula a janela do ciclo financeiro baseado no dia de faturamento.
   */
  calculateCycleWindow(billingDay: number, referenceDate: Date): { startDate: Date; endDate: Date } {
    const refYear = referenceDate.getFullYear();
    const refMonth = referenceDate.getMonth();

    let startYear = refYear;
    let startMonth = refMonth;

    // Calcula a data de faturamento do mês atual (ajustada se o dia não existir)
    const currentMonthBilling = this.getAdjustedDate(refYear, refMonth, billingDay);

    // Se a data de referência for ANTES do faturamento ajustado do mês atual,
    // o ciclo começou no mês anterior.
    if (referenceDate.getTime() < currentMonthBilling.getTime()) {
      startMonth -= 1;
      if (startMonth < 0) {
        startMonth = 11;
        startYear -= 1;
      }
    }

    // A data de início do ciclo atual
    const startDate = this.getAdjustedDate(startYear, startMonth, billingDay);

    // O próximo billing day define o fim deste ciclo
    let nextMonth = startMonth + 1;
    let nextYear = startYear;
    if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }

    const nextBillingDate = this.getAdjustedDate(nextYear, nextMonth, billingDay);
    
    // O fim do ciclo é o milissegundo anterior ao início do próximo ciclo
    const endDate = new Date(nextBillingDate.getTime() - 1);

    return { startDate, endDate };
  }

  /**
   * Retorna uma data no dia especificado, com horário zerado.
   * Se o dia não existir no mês (ex: 31 de Abril), retorna o último dia do mês.
   */
  private getAdjustedDate(year: number, month: number, day: number): Date {
    // Pegar o último dia do mês pretendido
    const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
    const actualDay = Math.min(day, lastDayOfMonth);
    
    return new Date(year, month, actualDay, 0, 0, 0, 0);
  }
}
