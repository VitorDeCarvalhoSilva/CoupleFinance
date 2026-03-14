import 'dotenv/config';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TransactionType } from '@prisma/client';

describe('User Journey Flow (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get<PrismaService>(PrismaService);

    // Limpeza inicial do banco
    await prisma.transaction.deleteMany();
    await prisma.user.deleteMany();
    await prisma.category.deleteMany();
    await prisma.household.deleteMany();
  });

  afterAll(async () => {
    // Limpeza final comentada para permitir testes manuais após rodar os testes
    // await prisma.transaction.deleteMany();
    // await prisma.user.deleteMany();
    // await prisma.category.deleteMany();
    // await prisma.household.deleteMany();
    await app.close();
  });

  let userAToken: string;
  let userBToken: string;
  let userCToken: string;
  let inviteCode: string;
  let categoryId: string;
  let transactionId: string;

  it('Passo 1: Registrar Usuário A e logar', async () => {
    const email = 'user-a@example.com';
    const password = 'password123';

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password, name: 'Usuário A' })
      .expect(201);

    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(201);

    userAToken = loginRes.body.access_token;
    expect(userAToken).toBeDefined();
  });

  it('Passo 2: Usuário A cria um Household', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/household/create')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ name: 'Lar do Usuário A' })
      .expect(201);

    inviteCode = res.body.inviteCode;
    expect(inviteCode).toBeDefined();
    expect(inviteCode.startsWith('CF-')).toBeTruthy();

    // RE-LOGIN para atualizar o token com householdId
    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'user-a@example.com', password: 'password123' })
      .expect(201);
    userAToken = loginRes.body.access_token;
  });

  it('Passo 3: Registrar Usuário B e logar', async () => {
    const email = 'user-b@example.com';
    const password = 'password123';

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password, name: 'Usuário B' })
      .expect(201);

    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(201);

    userBToken = loginRes.body.access_token;
    expect(userBToken).toBeDefined();
  });

  it('Passo 4: Usuário B faz POST em /auth/household/join usando o inviteCode do Usuário A', async () => {
    await request(app.getHttpServer())
      .post('/auth/household/join')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ inviteCode })
      .expect(201);

    // RE-LOGIN para atualizar o token com householdId
    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'user-b@example.com', password: 'password123' })
      .expect(201);
    userBToken = loginRes.body.access_token;

    // Verificar se o usuário B agora tem o mesmo householdId que o A
    const userB = await prisma.user.findFirst({ where: { email: 'user-b@example.com' } });
    const userA = await prisma.user.findFirst({ where: { email: 'user-a@example.com' } });
    expect(userB!.householdId).toBe(userA!.householdId);
    expect(userB!.householdId).not.toBeNull();
  });

  it('Passo 5 (Teste de Limite): Registrar Usuário C e tentar ingressar no mesmo Lar', async () => {
    const email = 'user-c@example.com';
    const password = 'password123';

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password, name: 'Usuário C' })
      .expect(201);

    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(201);

    userCToken = loginRes.body.access_token;

    await request(app.getHttpServer())
      .post('/auth/household/join')
      .set('Authorization', `Bearer ${userCToken}`)
      .send({ inviteCode })
      .expect(403) // ForbiddenException
      .expect((res) => {
        expect(res.body.message).toBe('O limite de membros (2) para este Lar já foi atingido');
      });
  });

  it('Preparação: Criar uma categoria para as transações', async () => {
    const category = await prisma.category.create({
      data: {
        name: 'Alimentação',
        icon: 'food',
        color: '#FF0000',
        type: TransactionType.EXPENSE,
      },
    });
    categoryId = category.id;
  });

  it('Passo 6: Usuário A cria uma transação (isShared: true)', async () => {
    const res = await request(app.getHttpServer())
      .post('/transactions')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        amount: 150.5,
        description: 'Mercado Mensal',
        type: TransactionType.EXPENSE,
        categoryId: categoryId,
        isShared: true,
      })
      .expect(201);

    transactionId = res.body.id;
    expect(transactionId).toBeDefined();
  });

  it('Passo 7: Usuário B faz GET em /transactions e verifica se a transação do Usuário A aparece', async () => {
    const res = await request(app.getHttpServer())
      .get('/transactions')
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(200);

    expect(Array.isArray(res.body)).toBeTruthy();
    const tx = res.body.find((t: any) => t.id === transactionId);
    expect(tx).toBeDefined();
    expect(tx.description).toBe('Mercado Mensal');
    expect(Number(tx.amount)).toBe(150.5);
  });

  it('Passo 8: Usuário A edita a transação', async () => {
    await request(app.getHttpServer())
      .patch(`/transactions/${transactionId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        description: 'Mercado Mensal - Atualizado',
        amount: 160,
      })
      .expect(200);

    const tx = await prisma.transaction.findUnique({ where: { id: transactionId } });
    expect(tx!.description).toBe('Mercado Mensal - Atualizado');
    expect(Number(tx!.amount)).toBe(160);
  });

  it('Passo 9: Usuário A deleta a transação', async () => {
    await request(app.getHttpServer())
      .delete(`/transactions/${transactionId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);

    const tx = await prisma.transaction.findUnique({ where: { id: transactionId } });
    expect(tx).toBeNull();
  });
});
