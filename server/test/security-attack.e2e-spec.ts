import 'dotenv/config';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TransactionType } from '@prisma/client';

describe('Security and Business Logic Attack (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
    }));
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

  async function createUserAndLogin(email: string, name: string) {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password: 'password123', name })
      .expect(201);
    
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'password123' })
      .expect(201);
    
    return res.body.access_token;
  }

  describe('1. IDOR & Invite Code Attacks', () => {
    it('Deve falhar ao tentar entrar em um Lar com inviteCode inexistente', async () => {
      const token = await createUserAndLogin('attacker1@test.com', 'Attacker');
      await request(app.getHttpServer())
        .post('/auth/household/join')
        .set('Authorization', `Bearer ${token}`)
        .send({ inviteCode: 'HACK-999' })
        .expect((res) => {
            // Se o código não existe, deve ser 404 ou 400 se houver validação de formato
            expect([400, 404]).toContain(res.status);
        });
    });

    it('Deve impedir que um usuário altere o limite de um Lar que não é o seu via IDOR no body', async () => {
        const victimTokenInitial = await createUserAndLogin('victim@test.com', 'Victim');
        await request(app.getHttpServer())
            .post('/auth/household/create')
            .set('Authorization', `Bearer ${victimTokenInitial}`)
            .send({ name: 'Victim Home' })
            .expect(201);
        
        // Login para pegar o ID da casa da vítima (vulnerabilidade se o login retornar isso, mas vamos pegar do prisma)
        const victimHouse = await prisma.household.findFirst({ where: { name: 'Victim Home' } });
        const victimHouseId = victimHouse!.id;

        const attackerTokenInitial = await createUserAndLogin('attacker2@test.com', 'Attacker 2');
        await request(app.getHttpServer())
            .post('/auth/household/create')
            .set('Authorization', `Bearer ${attackerTokenInitial}`)
            .send({ name: 'Attacker Home' })
            .expect(201);
        
        // Re-login do atacante para ter um token válido com householdId
        const attackerToken = await request(app.getHttpServer())
            .post('/auth/login')
            .send({ email: 'attacker2@test.com', password: 'password123' })
            .then(res => res.body.access_token);

        // Tentativa de alterar o limite da vítima
        await request(app.getHttpServer())
            .patch('/household/settings')
            .set('Authorization', `Bearer ${attackerToken}`)
            .send({ 
                id: victimHouseId, 
                monthlyLimit: 1 
            })
            .expect(200);

        const victimHouseUpdated = await prisma.household.findUnique({ where: { id: victimHouseId } });
        expect(Number(victimHouseUpdated?.monthlyLimit)).not.toBe(1);
    });

    it('Deve impedir que um usuário acesse/altere transações de outro Lar (Deep IDOR)', async () => {
        // Setup Vítima
        const victimToken = await createUserAndLogin('victim2@test.com', 'Victim');
        await request(app.getHttpServer()).post('/auth/household/create').set('Authorization', `Bearer ${victimToken}`).send({ name: 'V' }).expect(201);
        const vToken = await request(app.getHttpServer()).post('/auth/login').send({ email: 'victim2@test.com', password: 'password123' }).then(r => r.body.access_token);
        
        const catRes = await request(app.getHttpServer()).post('/categories').set('Authorization', `Bearer ${vToken}`).send({ name: 'Secret', icon: 'i', color: '#000', type: TransactionType.EXPENSE }).expect(201);
        const txRes = await request(app.getHttpServer()).post('/transactions').set('Authorization', `Bearer ${vToken}`).send({ amount: 10, description: 'S', type: TransactionType.EXPENSE, categoryId: catRes.body.id, isShared: true }).expect(201);

        // Setup Atacante
        const attackerToken = await createUserAndLogin('attacker3@test.com', 'Attacker');
        await request(app.getHttpServer()).post('/auth/household/create').set('Authorization', `Bearer ${attackerToken}`).send({ name: 'A' }).expect(201);
        const aToken = await request(app.getHttpServer()).post('/auth/login').send({ email: 'attacker3@test.com', password: 'password123' }).then(r => r.body.access_token);

        // Ataque DELETE
        await request(app.getHttpServer())
            .delete(`/transactions/${txRes.body.id}`)
            .set('Authorization', `Bearer ${aToken}`)
            .expect(403);

        // Ataque UPDATE CATEGORY
        await request(app.getHttpServer())
            .patch(`/categories/${catRes.body.id}/name`)
            .set('Authorization', `Bearer ${aToken}`)
            .send({ name: 'Hacked' })
            .expect(403);
    });
  });

  describe('2. Financial Integrity Attacks', () => {
    it('Deve falhar ao tentar inserir um valor que excede Decimal(10,2)', async () => {
        const tokenInitial = await createUserAndLogin('overflow@test.com', 'Overflow');
        await request(app.getHttpServer()).post('/auth/household/create').set('Authorization', `Bearer ${tokenInitial}`).send({ name: 'Overflow Home' }).expect(201);
        const token = await request(app.getHttpServer()).post('/auth/login').send({ email: 'overflow@test.com', password: 'password123' }).then(r => r.body.access_token);

        // 999.999.999,00 tem 11 dígitos no total (incluindo os decimais). Decimal(10,2) só aceita 8 antes da vírgula.
        await request(app.getHttpServer())
            .patch('/household/settings')
            .set('Authorization', `Bearer ${token}`)
            .send({ monthlyLimit: 999999999 })
            .expect((res) => {
                // O Prisma ou o Postgres deve lançar um erro de precisão (geralmente vira 500 se não tratado)
                expect(res.status).toBeGreaterThanOrEqual(400);
            });
    });
    
    // ... rest of financial tests

    it('Deve rejeitar transações com valor negativo', async () => {
        const tokenInitial = await createUserAndLogin('finance1@test.com', 'Finance');
        await request(app.getHttpServer())
            .post('/auth/household/create')
            .set('Authorization', `Bearer ${tokenInitial}`)
            .send({ name: 'Finance Home' })
            .expect(201);
        
        const token = await request(app.getHttpServer())
            .post('/auth/login')
            .send({ email: 'finance1@test.com', password: 'password123' })
            .then(res => res.body.access_token);

        const catRes = await request(app.getHttpServer())
            .post('/categories')
            .set('Authorization', `Bearer ${token}`)
            .send({ name: 'Food', icon: 'food', color: '#ff0000', type: TransactionType.EXPENSE })
            .expect(201);

        await request(app.getHttpServer())
            .post('/transactions')
            .set('Authorization', `Bearer ${token}`)
            .send({
                amount: -100,
                description: 'Hacked Cashback',
                type: TransactionType.EXPENSE,
                categoryId: catRes.body.id,
                isShared: true
            })
            .expect(400); 
    });

    it('Deve rejeitar transações com valor zero', async () => {
        const tokenInitial = await createUserAndLogin('finance2@test.com', 'Finance');
        await request(app.getHttpServer())
            .post('/auth/household/create')
            .set('Authorization', `Bearer ${tokenInitial}`)
            .send({ name: 'Finance Home 2' })
            .expect(201);
        
        const token = await request(app.getHttpServer())
            .post('/auth/login')
            .send({ email: 'finance2@test.com', password: 'password123' })
            .then(res => res.body.access_token);

        const catRes = await request(app.getHttpServer())
            .post('/categories')
            .set('Authorization', `Bearer ${token}`)
            .send({ name: 'Food', icon: 'food', color: '#ff0000', type: TransactionType.EXPENSE })
            .expect(201);

        await request(app.getHttpServer())
            .post('/transactions')
            .set('Authorization', `Bearer ${token}`)
            .send({
                amount: 0,
                description: 'Zero transaction',
                type: TransactionType.EXPENSE,
                categoryId: catRes.body.id,
                isShared: true
            })
            .expect(400);
    });
  });

  describe('3. Calendar and Billing Day Edge Cases', () => {
    it('Deve calcular corretamente o ciclo quando billingDay é 31 em um mês de 30 dias', async () => {
        const tokenInitial = await createUserAndLogin('calendar1@test.com', 'Calendar');
        await request(app.getHttpServer())
            .post('/auth/household/create')
            .set('Authorization', `Bearer ${tokenInitial}`)
            .send({ name: 'Calendar Home' })
            .expect(201);
        
        const token = await request(app.getHttpServer())
            .post('/auth/login')
            .send({ email: 'calendar1@test.com', password: 'password123' })
            .then(res => res.body.access_token);
        
        await request(app.getHttpServer())
            .patch('/household/settings')
            .set('Authorization', `Bearer ${token}`)
            .send({ billingDay: 31 })
            .expect(200);

        const res = await request(app.getHttpServer())
            .get('/dashboard/charts/burn-rate')
            .set('Authorization', `Bearer ${token}`)
            .expect(200);

        const { startDate, endDate } = res.body.cycle;
        const start = new Date(startDate);
        const end = new Date(endDate);

        expect(start.getTime()).toBeLessThan(end.getTime());
    });
  });

  describe('4. Heatmap Future Dates Logic', () => {
    it('Deve ignorar transações futuras no Mapa de Calor', async () => {
        const tokenInitial = await createUserAndLogin('heatmap1@test.com', 'Heatmap');
        await request(app.getHttpServer())
            .post('/auth/household/create')
            .set('Authorization', `Bearer ${tokenInitial}`)
            .send({ name: 'Heatmap Home' })
            .expect(201);
        
        const token = await request(app.getHttpServer())
            .post('/auth/login')
            .send({ email: 'heatmap1@test.com', password: 'password123' })
            .then(res => res.body.access_token);
        
        const catRes = await request(app.getHttpServer())
            .post('/categories')
            .set('Authorization', `Bearer ${token}`)
            .send({ name: 'Bills', icon: 'bill', color: '#000', type: TransactionType.EXPENSE })
            .expect(201);

        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);

        const user = await prisma.user.findUnique({ where: { email: 'heatmap1@test.com' } });
        const house = await prisma.household.findFirst({ where: { members: { some: { id: user!.id } } } });

        await prisma.transaction.create({
            data: {
                amount: 500,
                description: 'Future Expense',
                type: TransactionType.EXPENSE,
                categoryId: catRes.body.id,
                paidById: user!.id,
                householdId: house!.id,
                date: tomorrow,
                isShared: true
            }
        });

        const res = await request(app.getHttpServer())
            .get('/dashboard/charts/heatmap')
            .set('Authorization', `Bearer ${token}`)
            .expect(200);

        const tomorrowName = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][tomorrow.getDay()];
        const tomorrowData = res.body.days.find((d: any) => d.day === tomorrowName);
        
        const today = new Date();
        const endOfWeek = new Date();
        endOfWeek.setDate(today.getDate() + (6 - today.getDay()));
        
        if (tomorrow <= endOfWeek) {
            expect(tomorrowData.amount).toBe(0);
        }
    });
  });

  describe('5. Extreme Financial Metrics', () => {
    it('Deve lidar graciosamente com limite mensal de R$ 0,01', async () => {
        const tokenInitial = await createUserAndLogin('extreme1@test.com', 'Extreme');
        await request(app.getHttpServer())
            .post('/auth/household/create')
            .set('Authorization', `Bearer ${tokenInitial}`)
            .send({ name: 'Extreme Home' })
            .expect(201);
        
        const token = await request(app.getHttpServer())
            .post('/auth/login')
            .send({ email: 'extreme1@test.com', password: 'password123' })
            .then(res => res.body.access_token);
        
        await request(app.getHttpServer())
            .patch('/household/settings')
            .set('Authorization', `Bearer ${token}`)
            .send({ monthlyLimit: 0.01 })
            .expect(200);

        const res = await request(app.getHttpServer())
            .get('/dashboard/charts/burn-rate')
            .set('Authorization', `Bearer ${token}`)
            .expect(200);
        
        expect(res.body.metrics.limit).toBe(0.01);
    });

    it('Deve retornar 0% ou Erro ao invés de Infinity se o limite for R$ 0,00', async () => {
        const tokenInitial = await createUserAndLogin('zero1@test.com', 'Zero');
        await request(app.getHttpServer())
            .post('/auth/household/create')
            .set('Authorization', `Bearer ${tokenInitial}`)
            .send({ name: 'Zero Home' })
            .expect(201);
        
        const token = await request(app.getHttpServer())
            .post('/auth/login')
            .send({ email: 'zero1@test.com', password: 'password123' })
            .then(res => res.body.access_token);
        
        await request(app.getHttpServer())
            .patch('/household/settings')
            .set('Authorization', `Bearer ${token}`)
            .send({ monthlyLimit: 0 })
            .expect(200);

        const catRes = await request(app.getHttpServer())
            .post('/categories')
            .set('Authorization', `Bearer ${token}`)
            .send({ name: 'Food', icon: 'food', color: '#000', type: TransactionType.EXPENSE })
            .expect(201);
        
        await request(app.getHttpServer())
            .post('/transactions')
            .set('Authorization', `Bearer ${token}`)
            .send({
                amount: 100,
                description: 'Lunch',
                type: TransactionType.EXPENSE,
                categoryId: catRes.body.id,
                isShared: true
            })
            .expect(201);

        const res = await request(app.getHttpServer())
            .get('/dashboard/charts/burn-rate')
            .set('Authorization', `Bearer ${token}`)
            .expect(200);
        
        expect(res.body.metrics.percentageSpent).toBe(0); 
    });
  });

  describe('6. Referential Integrity and Deletion Attacks', () => {
    it('Deve verificar o comportamento ao deletar um membro do Lar com transações ativas', async () => {
        // 1. Criar Casal
        const tokenA = await createUserAndLogin('couple_memberA@test.com', 'Member A');
        await request(app.getHttpServer()).post('/auth/household/create').set('Authorization', `Bearer ${tokenA}`).send({ name: 'Integrity Home' }).expect(201);
        const house = await prisma.household.findFirst({ where: { name: 'Integrity Home' } });
        
        const tokenB = await createUserAndLogin('couple_memberB@test.com', 'Member B');
        await request(app.getHttpServer()).post('/auth/household/join').set('Authorization', `Bearer ${tokenB}`).send({ inviteCode: house!.inviteCode }).expect(201);

        // Re-login para pegar householdId
        const tA = await request(app.getHttpServer()).post('/auth/login').send({ email: 'couple_memberA@test.com', password: 'password123' }).then(r => r.body.access_token);
        const tB = await request(app.getHttpServer()).post('/auth/login').send({ email: 'couple_memberB@test.com', password: 'password123' }).then(r => r.body.access_token);

        // 2. Criar Categoria e Transação paga pelo Membro B
        const catRes = await request(app.getHttpServer()).post('/categories').set('Authorization', `Bearer ${tB}`).send({ name: 'Shared', icon: 's', color: '#000', type: TransactionType.EXPENSE }).expect(201);
        await request(app.getHttpServer()).post('/transactions').set('Authorization', `Bearer ${tB}`).send({
            amount: 150,
            description: 'Shared Dinner',
            type: TransactionType.EXPENSE,
            categoryId: catRes.body.id,
            isShared: true
        }).expect(201);

        // 3. Deletar Membro B via Prisma (simulando deleção de conta)
        const userB = await prisma.user.findUnique({ where: { email: 'couple_memberB@test.com' } });
        
        let deletionError = null;
        try {
            await prisma.user.delete({ where: { id: userB!.id } });
        } catch (error) {
            deletionError = error;
        }

        if (deletionError) {
            // Se falhar, documentamos que o sistema impede a exclusão de usuários com histórico (Restrict)
            // console.log('Deleção bloqueada por integridade referencial (Comportamento esperado de Restrict)');
            return;
        }

        // 4. Se a deleção passar, o Dashboard do Membro A deve continuar funcionando
        const res = await request(app.getHttpServer())
            .get('/dashboard/charts/burn-rate')
            .set('Authorization', `Bearer ${tA}`)
            .expect(200);
        
        expect(res.body.metrics.totalSpent).toBe(150);
    });
  });
});
