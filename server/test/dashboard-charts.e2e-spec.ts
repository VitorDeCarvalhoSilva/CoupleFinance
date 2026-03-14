import 'dotenv/config';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TransactionType } from '@prisma/client';

describe('Dashboard Charts (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();
    prisma = app.get<PrismaService>(PrismaService);

    await prisma.transaction.deleteMany();
    await prisma.category.deleteMany();
    await prisma.user.deleteMany();
    await prisma.household.deleteMany();
  });

  afterAll(async () => {
    await app.close();
  });

  let tokenCouple1: string;
  let household1Id: string;
  let userId1: string;
  let tokenCouple2: string;
  let household2Id: string;

  it('Setup: Criar Massa de Dados (2 Casais)', async () => {
    // Casal 1 - Usuário A
    await request(app.getHttpServer()).post('/auth/register').send({ email: 'c1a@test.com', password: 'password', name: 'User 1A' });
    const login1a = await request(app.getHttpServer()).post('/auth/login').send({ email: 'c1a@test.com', password: 'password' });
    const house1 = await request(app.getHttpServer()).post('/auth/household/create').set('Authorization', `Bearer ${login1a.body.access_token}`).send({ name: 'House 1' });
    household1Id = house1.body.id;
    const inviteCode1 = house1.body.inviteCode;
    userId1 = login1a.body.user.id;
    const reLogin1a = await request(app.getHttpServer()).post('/auth/login').send({ email: 'c1a@test.com', password: 'password' });
    tokenCouple1 = reLogin1a.body.access_token;

    // Casal 1 - Usuário B (Entrando no Lar 1)
    await request(app.getHttpServer()).post('/auth/register').send({ email: 'c1b@test.com', password: 'password', name: 'User 1B' });
    const login1b = await request(app.getHttpServer()).post('/auth/login').send({ email: 'c1b@test.com', password: 'password' });
    await request(app.getHttpServer()).post('/auth/household/join').set('Authorization', `Bearer ${login1b.body.access_token}`).send({ inviteCode: inviteCode1 });

    // Casal 2
    await request(app.getHttpServer()).post('/auth/register').send({ email: 'c2@test.com', password: 'password', name: 'User 2' });
    const login2 = await request(app.getHttpServer()).post('/auth/login').send({ email: 'c2@test.com', password: 'password' });
    const house2 = await request(app.getHttpServer()).post('/auth/household/create').set('Authorization', `Bearer ${login2.body.access_token}`).send({ name: 'House 2' });
    household2Id = house2.body.id;
    const reLogin2 = await request(app.getHttpServer()).post('/auth/login').send({ email: 'c2@test.com', password: 'password' });
    tokenCouple2 = reLogin2.body.access_token;
  });

  const chartRoutes = [
    '/dashboard/charts/top-joint',
    '/dashboard/charts/history',
    '/dashboard/charts/burn-rate',
    '/dashboard/charts/heatmap',
    '/dashboard/charts/top-individual',
  ];

  describe('Segurança e Isolamento', () => {
    it.each(chartRoutes)('deve retornar 401 se não houver token em %s', async (route) => {
      await request(app.getHttpServer()).get(route).expect(401);
    });

    it.each(chartRoutes)('deve ignorar householdId passado via query param em %s', async (route) => {
      const res = await request(app.getHttpServer())
        .get(`${route}?householdId=${household2Id}`) // Tentativa de IDOR
        .set('Authorization', `Bearer ${tokenCouple1}`)
        .expect(200);
      
      // Heatmap não retorna cycle (baseado em semana de calendário)
      if (route !== '/dashboard/charts/heatmap') {
        expect(res.body.cycle).toBeDefined();
      }
      
      // Verifica se existe 'data' OU 'metrics' OU 'days' na resposta
      const hasContent = res.body.data !== undefined || res.body.metrics !== undefined || res.body.days !== undefined;
      expect(hasContent).toBe(true);
    });
  });

  describe('GET /dashboard/charts/top-joint', () => {
    it('deve retornar o top 5 de gastos compartilhados do ciclo atual, ordenados por valor', async () => {
      // 1. Criar Categorias para o Casal 1
      const cat1 = await prisma.category.create({ data: { name: 'Comida', icon: 'food', color: '#f00', type: TransactionType.EXPENSE, householdId: household1Id } });
      const cat2 = await prisma.category.create({ data: { name: 'Lazer', icon: 'game', color: '#0f0', type: TransactionType.EXPENSE, householdId: household1Id } });
      const cat3 = await prisma.category.create({ data: { name: 'Saúde', icon: 'med', color: '#00f', type: TransactionType.EXPENSE, householdId: household1Id } });
      const cat4 = await prisma.category.create({ data: { name: 'Transporte', icon: 'car', color: '#ff0', type: TransactionType.EXPENSE, householdId: household1Id } });
      const cat5 = await prisma.category.create({ data: { name: 'Moradia', icon: 'home', color: '#f0f', type: TransactionType.EXPENSE, householdId: household1Id } });
      const cat6 = await prisma.category.create({ data: { name: 'Extra', icon: 'plus', color: '#0ff', type: TransactionType.EXPENSE, householdId: household1Id } });

      // 2. Criar Transações Mistas
      // Obter ciclo atual (assumindo billingDay 1 e data de referência hoje)
      // Se hoje for 15/03, o ciclo é 01/03 a 31/03 (ou similar)
      const now = new Date();
      const inCycle = new Date(now.getFullYear(), now.getMonth(), 15);
      const outOfCycle = new Date(now.getFullYear(), now.getMonth() - 2, 15);

      const transactions = [
        { amount: 500, categoryId: cat1.id, isShared: true, type: TransactionType.EXPENSE, date: inCycle },
        { amount: 400, categoryId: cat2.id, isShared: true, type: TransactionType.EXPENSE, date: inCycle },
        { amount: 300, categoryId: cat3.id, isShared: true, type: TransactionType.EXPENSE, date: inCycle },
        { amount: 200, categoryId: cat4.id, isShared: true, type: TransactionType.EXPENSE, date: inCycle },
        { amount: 100, categoryId: cat5.id, isShared: true, type: TransactionType.EXPENSE, date: inCycle },
        { amount: 50, categoryId: cat6.id, isShared: true, type: TransactionType.EXPENSE, date: inCycle }, // Fica fora do Top 5
        { amount: 1000, categoryId: cat1.id, isShared: false, type: TransactionType.EXPENSE, date: inCycle }, // Individual (não entra)
        { amount: 2000, categoryId: cat1.id, isShared: true, type: TransactionType.INCOME, date: inCycle }, // Receita (não entra)
        { amount: 5000, categoryId: cat1.id, isShared: true, type: TransactionType.EXPENSE, date: outOfCycle }, // Fora do ciclo (não entra)
      ];

      for (const tx of transactions) {
        await prisma.transaction.create({
          data: {
            ...tx,
            description: 'Test Tx',
            paidById: userId1,
            householdId: household1Id,
          }
        });
      }

      // 3. Chamar Endpoint
      const res = await request(app.getHttpServer())
        .get('/dashboard/charts/top-joint')
        .set('Authorization', `Bearer ${tokenCouple1}`)
        .expect(200);

      // 4. Asserções
      expect(res.body.data.length).toBeLessThanOrEqual(5);
      expect(res.body.data[0].categoryId).toBe(cat1.id);
      expect(res.body.data[0].totalAmount).toBe(500); // Somente o shared de 500
      expect(res.body.data[0].name).toBe('Comida');
      
      // Validar ordenação decrescente
      const amounts = res.body.data.map((d: any) => d.totalAmount);
      const sortedAmounts = [...amounts].sort((a, b) => b - a);
      expect(amounts).toEqual(sortedAmounts);

      // Validar que cat6 (Extra) de 50 não entrou porque é o 6º maior
      const categoryNames = res.body.data.map((d: any) => d.name);
      expect(categoryNames).not.toContain('Extra');
    });
  });

  describe('GET /dashboard/charts/history', () => {
    it('deve retornar a evolução de gastos dos últimos 6 ciclos', async () => {
      // Limpar transações anteriores para evitar poluição
      await prisma.transaction.deleteMany();

      // 1. Criar uma categoria para os gastos
      const cat = await prisma.category.create({
        data: { name: 'Histórico', icon: 'clock', color: '#000', type: TransactionType.EXPENSE, householdId: household1Id }
      });

      // 2. Criar transações em meses diferentes
      const now = new Date();
      // Ciclo Atual (Mês 0)
      await prisma.transaction.create({
        data: { amount: 100, categoryId: cat.id, isShared: true, type: TransactionType.EXPENSE, description: 'M0', paidById: userId1, householdId: household1Id, date: now }
      });

      // Ciclo Anterior (Mês 1)
      const oneMonthAgo = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
      await prisma.transaction.create({
        data: { amount: 200, categoryId: cat.id, isShared: true, type: TransactionType.EXPENSE, description: 'M1', paidById: userId1, householdId: household1Id, date: oneMonthAgo }
      });

      // Dois Ciclos Atrás (Mês 2)
      const twoMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 2, now.getDate());
      await prisma.transaction.create({
        data: { amount: 300, categoryId: cat.id, isShared: true, type: TransactionType.EXPENSE, description: 'M2', paidById: userId1, householdId: household1Id, date: twoMonthsAgo }
      });

      // 3. Chamar Endpoint
      const res = await request(app.getHttpServer())
        .get('/dashboard/charts/history')
        .set('Authorization', `Bearer ${tokenCouple1}`)
        .expect(200);

      // 4. Asserções
      expect(res.body.data.length).toBe(6);
      
      // O último item (index 5) deve ser o ciclo atual (Mês 0)
      expect(res.body.data[5].totalAmount).toBe(100);
      
      // O penúltimo item (index 4) deve ser o mês anterior (Mês 1)
      expect(res.body.data[4].totalAmount).toBe(200);

      // O item antepenúltimo (index 3) deve ser o mês atrasado (Mês 2)
      expect(res.body.data[3].totalAmount).toBe(300);

      // Os outros devem ser 0
      expect(res.body.data[0].totalAmount).toBe(0);
    });
  });

  describe('GET /dashboard/charts/burn-rate', () => {
    it('deve retornar alerta: true se o gasto ultrapassar 50% antes de 50% do tempo', async () => {
      // Limpar para teste isolado
      await prisma.transaction.deleteMany();
      await prisma.household.update({ where: { id: household1Id }, data: { monthlyLimit: 1000 } });

      const cat = await prisma.category.create({
        data: { name: 'Burn', icon: 'fire', color: '#000', type: TransactionType.EXPENSE, householdId: household1Id }
      });

      // Criar gasto de 60% do limite (600) no início do ciclo (hoje)
      await prisma.transaction.create({
        data: {
          amount: 600,
          categoryId: cat.id,
          isShared: true,
          type: TransactionType.EXPENSE,
          description: 'High Spend',
          paidById: userId1,
          householdId: household1Id,
          date: new Date() 
        }
      });

      const res = await request(app.getHttpServer())
        .get('/dashboard/charts/burn-rate')
        .set('Authorization', `Bearer ${tokenCouple1}`)
        .expect(200);

      expect(res.body.metrics.alert).toBe(true);
      expect(res.body.metrics.totalSpent).toBe(600);
      expect(res.body.metrics.percentageSpent).toBe(60);
    });

    it('deve retornar alerta: false se os gastos estiverem sob controle', async () => {
      await prisma.transaction.deleteMany();
      await prisma.household.update({ where: { id: household1Id }, data: { monthlyLimit: 1000 } });

      const cat = await prisma.category.findFirst({ where: { householdId: household1Id } });

      // Gasto de 10% (100)
      await prisma.transaction.create({
        data: {
          amount: 100,
          categoryId: cat!.id,
          isShared: true,
          type: TransactionType.EXPENSE,
          description: 'Low Spend',
          paidById: userId1,
          householdId: household1Id,
          date: new Date()
        }
      });

      const res = await request(app.getHttpServer())
        .get('/dashboard/charts/burn-rate')
        .set('Authorization', `Bearer ${tokenCouple1}`)
        .expect(200);

      expect(res.body.metrics.alert).toBe(false);
    });
  });

  describe('GET /dashboard/charts/heatmap', () => {
    it('deve retornar gastos da semana atual, ignorando dias futuros', async () => {
      await prisma.transaction.deleteMany();
      
      const cat = await prisma.category.findFirst({ where: { householdId: household1Id } });

      // Simular "Hoje" como uma Quarta-feira (ex: 11/03/2026)
      const today = new Date(2026, 2, 11); 
      
      // Segunda-feira (09/03/2026) - Passado (Deve aparecer)
      const monday = new Date(2026, 2, 9);
      await prisma.transaction.create({
        data: { amount: 150, categoryId: cat!.id, isShared: true, type: TransactionType.EXPENSE, description: 'Segunda', paidById: userId1, householdId: household1Id, date: monday }
      });

      // Sexta-feira (13/03/2026) - Futuro (Deve ser ZERO)
      const friday = new Date(2026, 2, 13);
      await prisma.transaction.create({
        data: { amount: 500, categoryId: cat!.id, isShared: true, type: TransactionType.EXPENSE, description: 'Sexta', paidById: userId1, householdId: household1Id, date: friday }
      });

      const res = await request(app.getHttpServer())
        .get('/dashboard/charts/heatmap?date=2026-03-11') // Quarta-feira
        .set('Authorization', `Bearer ${tokenCouple1}`)
        .expect(200);

      expect(res.body.totalWeekly).toBe(150); // Apenas segunda
      expect(res.body.days.length).toBe(7);

      // Domingo (0), Segunda (1), Terça (2), Quarta (3) -> Devem/Podem ter valor
      // Quinta (4), Sexta (5), Sábado (6) -> OBRIGATORIAMENTE ZERO
      expect(res.body.days[1].amount).toBe(150); // Segunda
      expect(res.body.days[3].amount).toBe(0);   // Quarta (sem tx)
      expect(res.body.days[4].amount).toBe(0);   // Quinta (futuro)
      expect(res.body.days[5].amount).toBe(0);   // Sexta (futuro - ignorar transação de 500)
    });
  });

  describe('GET /dashboard/charts/top-individual', () => {
    it('deve retornar rankings separados de gastos individuais para cada membro do lar', async () => {
      await prisma.transaction.deleteMany();
      
      const cat = await prisma.category.create({
        data: { name: 'Pessoal', icon: 'user', color: '#000', type: TransactionType.EXPENSE, householdId: household1Id }
      });

      const now = new Date();

      // Gastos do Usuário 1 (Vitor) - Individuais
      await prisma.transaction.create({
        data: { amount: 300, categoryId: cat.id, isShared: false, type: TransactionType.EXPENSE, description: 'Vitor 1', paidById: userId1, householdId: household1Id, date: now }
      });

      // Gasto Compartilhado do Usuário 1 (NÃO deve aparecer no Top Individual)
      await prisma.transaction.create({
        data: { amount: 1000, categoryId: cat.id, isShared: true, type: TransactionType.EXPENSE, description: 'Shared', paidById: userId1, householdId: household1Id, date: now }
      });

      // Login do Usuário 2 (Lívia) para pegar o ID
      const user2 = await prisma.user.findFirst({ where: { email: 'c1-userB@test.com' } }); // Nota: O setup cria emails diferentes, vou buscar o parceiro do household1
      // No setup atual do teste, registramos c1 e c2. Vou buscar o segundo usuário do household1.
      const members = await prisma.user.findMany({ where: { householdId: household1Id } });
      const userId2 = members.find(m => m.id !== userId1)!.id;

      // Gastos do Usuário 2 (Lívia) - Individuais
      await prisma.transaction.create({
        data: { amount: 150, categoryId: cat.id, isShared: false, type: TransactionType.EXPENSE, description: 'Livia 1', paidById: userId2, householdId: household1Id, date: now }
      });

      const res = await request(app.getHttpServer())
        .get('/dashboard/charts/top-individual')
        .set('Authorization', `Bearer ${tokenCouple1}`)
        .expect(200);

      // Validar que os dados estão separados por usuário
      expect(res.body.data[userId1]).toBeDefined();
      expect(res.body.data[userId2]).toBeDefined();

      // Validar valores (somente individuais)
      expect(res.body.data[userId1][0].totalAmount).toBe(300);
      expect(res.body.data[userId2][0].totalAmount).toBe(150);
    });
  });
});
