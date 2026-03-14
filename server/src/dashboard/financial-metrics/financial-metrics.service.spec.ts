import { Test, TestingModule } from '@nestjs/testing';
import { FinancialMetricsService } from './financial-metrics.service';

describe('FinancialMetricsService', () => {
  let service: FinancialMetricsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [FinancialMetricsService],
    }).compile();

    service = module.get<FinancialMetricsService>(FinancialMetricsService);
  });

  describe('calculatePercentageUsed', () => {
    it('deve calcular porcentagem com precisão de 2 casas decimais (142.87 / 3000)', () => {
      const result = service.calculatePercentageUsed(142.87, 3000);
      expect(result).toBe(4.76); // (142.87 / 3000) * 100 = 4.762333...
    });

    it('deve tratar divisões infinitas arredondando corretamente (100 / 3)', () => {
      const result = service.calculatePercentageUsed(100, 300);
      expect(result).toBe(33.33);
    });

    it('deve retornar 0 se o limite for zero ou negativo e NÃO houver gastos', () => {
      expect(service.calculatePercentageUsed(0, 0)).toBe(0);
      expect(service.calculatePercentageUsed(0, -10)).toBe(0);
    });

    it('deve retornar 100 (ou mais) se houver gastos e o limite for zero (Bug Reproduction)', () => {
      // Se gastei 100 e meu limite é 0, eu usei mais que 100%. 
      // Atualmente o código retorna 0, o que é o erro relatado.
      const result = service.calculatePercentageUsed(100, 0);
      expect(result).toBeGreaterThan(0); 
    });

    it('deve permitir porcentagens acima de 100%', () => {
      const result = service.calculatePercentageUsed(110, 100);
      expect(result).toBe(110);
    });
  });

  describe('calculateTimeProgress', () => {
    it('deve calcular progresso exato de 50% em um ciclo de 31 dias', () => {
      const startDate = new Date(2026, 0, 1, 0, 0, 0, 0);
      const endDate = new Date(2026, 1, 1, 0, 0, 0, 0); // 31 dias depois (Fev 1st 00:00)
      
      // 15.5 dias depois do início
      const referenceDate = new Date(startDate.getTime() + (15.5 * 24 * 60 * 60 * 1000));
      
      const result = service.calculateTimeProgress(startDate, endDate, referenceDate);
      
      expect(result.percentage).toBe(50);
      expect(result.daysElapsed).toBe(15.5);
      expect(result.totalDays).toBe(31);
    });

    it('deve respeitar o limite de 100% mesmo se a data de referência for futura', () => {
      const startDate = new Date(2026, 0, 1);
      const endDate = new Date(2026, 0, 10);
      const referenceDate = new Date(2026, 0, 15); // 5 dias após o fim
      
      const result = service.calculateTimeProgress(startDate, endDate, referenceDate);
      expect(result.percentage).toBe(100);
    });

    it('deve respeitar o limite de 0% se a data de referência for anterior ao início', () => {
      const startDate = new Date(2026, 0, 10);
      const endDate = new Date(2026, 0, 20);
      const referenceDate = new Date(2026, 0, 5); // 5 dias antes do início
      
      const result = service.calculateTimeProgress(startDate, endDate, referenceDate);
      expect(result.percentage).toBe(0);
    });

    it('deve retornar zeros se a duração do ciclo for inválida', () => {
      const date = new Date();
      const result = service.calculateTimeProgress(date, date, date);
      expect(result.percentage).toBe(0);
    });
  });
});
