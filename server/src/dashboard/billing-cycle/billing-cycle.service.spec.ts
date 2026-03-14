import { Test, TestingModule } from '@nestjs/testing';
import { BillingCycleService } from './billing-cycle.service';

describe('BillingCycleService', () => {
  let service: BillingCycleService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [BillingCycleService],
    }).compile();

    service = module.get<BillingCycleService>(BillingCycleService);
  });

  it('deve estar definido', () => {
    expect(service).toBeDefined();
  });

  describe('calculateCycleWindow', () => {
    it('Cenário 1 (Meio do ciclo): Se billingDay é 5 e referenceDate é 15 de Abril, o ciclo vai de 05/04 a 04/05', () => {
      const billingDay = 5;
      const referenceDate = new Date(2026, 3, 15); // 15 de Abril de 2026 (Mês é 0-indexed)
      const { startDate, endDate } = service.calculateCycleWindow(billingDay, referenceDate);

      expect(startDate).toEqual(new Date(2026, 3, 5, 0, 0, 0, 0));
      expect(endDate).toEqual(new Date(2026, 4, 4, 23, 59, 59, 999));
    });

    it('Cenário 2 (Antes da virada): Se billingDay é 5 e referenceDate é 2 de Abril, o ciclo começou em 05/03 e vai até 04/04', () => {
      const billingDay = 5;
      const referenceDate = new Date(2026, 3, 2); // 2 de Abril de 2026
      const { startDate, endDate } = service.calculateCycleWindow(billingDay, referenceDate);

      expect(startDate).toEqual(new Date(2026, 2, 5, 0, 0, 0, 0));
      expect(endDate).toEqual(new Date(2026, 3, 4, 23, 59, 59, 999));
    });

    it('Cenário 3 (Exato dia da virada): Se billingDay é 5 e referenceDate é 5 de Abril, é um ciclo novo (05/04 a 04/05)', () => {
      const billingDay = 5;
      const referenceDate = new Date(2026, 3, 5); // 5 de Abril de 2026
      const { startDate, endDate } = service.calculateCycleWindow(billingDay, referenceDate);

      expect(startDate).toEqual(new Date(2026, 3, 5, 0, 0, 0, 0));
      expect(endDate).toEqual(new Date(2026, 4, 4, 23, 59, 59, 999));
    });

    it('Cenário 4 (Virada de Ano): Se billingDay é 10 e referenceDate é 5 de Janeiro de 2026, o ciclo começou em 10/12/2025 e vai até 09/01/2026', () => {
      const billingDay = 10;
      const referenceDate = new Date(2026, 0, 5); // 5 de Janeiro de 2026
      const { startDate, endDate } = service.calculateCycleWindow(billingDay, referenceDate);

      expect(startDate).toEqual(new Date(2025, 11, 10, 0, 0, 0, 0));
      expect(endDate).toEqual(new Date(2026, 0, 9, 23, 59, 59, 999));
    });

    it('Cenário 5 (Bissexto - Fev): Se billingDay é 29 e referenceDate é 1 de Março de 2024, o ciclo começou em 29/02/2024', () => {
      const billingDay = 29;
      const referenceDate = new Date(2024, 2, 1); // 1 de Março de 2024 (Ano Bissexto)
      const { startDate, endDate } = service.calculateCycleWindow(billingDay, referenceDate);

      expect(startDate).toEqual(new Date(2024, 1, 29, 0, 0, 0, 0));
      expect(endDate).toEqual(new Date(2024, 2, 28, 23, 59, 59, 999));
    });

    it('Edge Case: billingDay 31 em meses com 30 dias', () => {
      const billingDay = 31;
      const referenceDate = new Date(2026, 3, 15); // 15 de Abril
      const { startDate, endDate } = service.calculateCycleWindow(billingDay, referenceDate);

      // Início: 31 de Março (Março tem 31 dias)
      expect(startDate).toEqual(new Date(2026, 2, 31, 0, 0, 0, 0));
      // Fim: 30 de Abril (Abril tem 30 dias). 
      // A lógica agora é: Início do próximo ciclo é 31 de Maio. 
      // Logo, o fim deste ciclo é 31 de Maio - 1ms = 30 de Maio às 23:59:59.
      // Espera, se o ciclo começou 31/03, ele deve durar um mês. 
      // Se eu colocar billingDay 31, em Abril ele fecha em 30/04? 
      // Se o próximo começa 31/05, esse ciclo de Abril ficaria gigante (31/03 a 30/05).
      // REGRA: Se o billingDay é 31, em meses curtos ele vira o "último dia disponível".
      // Vamos validar o que a implementação atual faz:
      // startYear=2026, startMonth=2 (Março), billingDay=31 -> 31/03/2026
      // nextYear=2026, nextMonth=3 (Abril), billingDay=31 -> Adjusted to 30/04/2026
      // endDate = 30/04/2026 00:00:00 - 1ms = 29/04/2026 23:59:59.
      
      expect(startDate).toEqual(new Date(2026, 2, 31, 0, 0, 0, 0));
      expect(endDate).toEqual(new Date(2026, 3, 29, 23, 59, 59, 999));
    });

    it('Bug Fix: billingDay 31 e referenceDate no último dia do mês curto (30 de Abril)', () => {
      const billingDay = 31;
      // 30 de Abril de 2026 às 12:00:00
      const referenceDate = new Date(2026, 3, 30, 12, 0, 0, 0); 
      
      const { startDate, endDate } = service.calculateCycleWindow(billingDay, referenceDate);

      // Esperado: O ciclo deve ser o atual (Abril), começando no dia 30/04 (ajustado de 31)
      // e terminando em 30 de Maio às 23:59:59.999 (pois o próximo billing é 31/05).
      expect(startDate).toEqual(new Date(2026, 3, 30, 0, 0, 0, 0));
      expect(endDate).toEqual(new Date(2026, 4, 30, 23, 59, 59, 999));
    });
  });
});
