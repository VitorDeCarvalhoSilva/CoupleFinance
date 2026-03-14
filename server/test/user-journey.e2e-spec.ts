import 'dotenv/config';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TransactionType } from '@prisma/client';

describe('User Journey (e2e)', () => {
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

    // Limpeza inicial do banco
    await prisma.transaction.deleteMany();
    await prisma.category.deleteMany();
    await prisma.user.deleteMany();
    await prisma.household.deleteMany();
    
    // Seed para garantir que haja alguma categoria global, se necessário
    await prisma.category.create({
      data: {
        name: 'Geral',
        icon: 'tag',
        color: '#ccc',
        type: TransactionType.EXPENSE,
      }
    });
  });

  afterAll(async () => {
    // Manter dados para o usuário ver, se ele quiser, ou limpar?
    // Vou limpar apenas se não der erro, mas para não atrapalhar, deixo sem limpar (mesmo do req anterior)
    await app.close();
  });

  let tokenA: string;
  let tokenB: string;
  let inviteCode: string;
  let categoryId: string;
  let txAId: string;
  let txBId: string;

  it('Passo 1: Registrar Usuário A e Usuário B', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'journey-a@test.com', password: 'password', name: 'User A' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'journey-b@test.com', password: 'password', name: 'User B' })
      .expect(201);
  });

  it('Passo 2: Logar Usuário A e guardar o token', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'journey-a@test.com', password: 'password' })
      .expect(201);

    tokenA = res.body.access_token;
    expect(tokenA).toBeDefined();
  });

  it('Passo 3: Logar Usuário B e guardar o token', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'journey-b@test.com', password: 'password' })
      .expect(201);

    tokenB = res.body.access_token;
    expect(tokenB).toBeDefined();
  });

  it('Passo 4: Usuário A cria um Household e guarda o inviteCode', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/household/create')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Household Journey' })
      .expect(201);

    inviteCode = res.body.inviteCode;
    expect(inviteCode).toBeDefined();

    // Re-login para pegar token atualizado (com householdId)
    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'journey-a@test.com', password: 'password' })
      .expect(201);
    tokenA = loginRes.body.access_token;
  });

  it('Passo 5: Usuário B usa o inviteCode para entrar no Household do Usuário A', async () => {
    await request(app.getHttpServer())
      .post('/auth/household/join')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ inviteCode })
      .expect(201);

    // Re-login para pegar token atualizado (com householdId)
    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'journey-b@test.com', password: 'password' })
      .expect(201);
    tokenB = loginRes.body.access_token;
  });

  it('Passo 6: Usuário A altera as configurações do Household (billingDay para 5, monthlyLimit para 4000)', async () => {
    await request(app.getHttpServer())
      .patch('/household/settings')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ billingDay: 5, monthlyLimit: 4000 })
      .expect(200);
  });

  it('Passo 7: Usuário A cria a categoria "Supermercado". Guardar o ID.', async () => {
    const res = await request(app.getHttpServer())
      .post('/categories')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Supermercado',
        icon: 'cart',
        color: '#FF0000',
        type: TransactionType.EXPENSE,
      })
      .expect(201);

    categoryId = res.body.id;
    expect(categoryId).toBeDefined();
  });

  it('Passo 8: Usuário B edita a cor dessa mesma categoria', async () => {
    await request(app.getHttpServer())
      .patch(`/categories/${categoryId}/color`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ color: '#00FF00' })
      .expect(200);
      
    const cat = await prisma.category.findUnique({ where: { id: categoryId } });
    expect(cat?.color).toBe('#00FF00');
  });

  it('Passo 9: Usuário A cria uma transação de despesa usando a categoria "Supermercado". Guardar ID.', async () => {
    const res = await request(app.getHttpServer())
      .post('/transactions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        amount: 250.0,
        description: 'Compras do mês',
        type: TransactionType.EXPENSE,
        categoryId: categoryId,
        isShared: true,
      })
      .expect(201);

    txAId = res.body.id;
    expect(txAId).toBeDefined();
  });

  it('Passo 10: Usuário B cria uma transação própria', async () => {
    // O requisito diz "sem categoria", mas é obrigatório no DTO. Vou usar a mesma ou a global.
    // Usaremos a categoria global criada no beforeAll para simular
    const globalCat = await prisma.category.findFirst({ where: { householdId: null } });
    
    const res = await request(app.getHttpServer())
      .post('/transactions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        amount: 50.0,
        description: 'Lanche',
        type: TransactionType.EXPENSE,
        categoryId: globalCat!.id, // obrigatório
        isShared: false,
      })
      .expect(201);

    txBId = res.body.id;
    expect(txBId).toBeDefined();
  });

  it('Passo 11: Usuário A altera o valor da transação que ele criou', async () => {
    await request(app.getHttpServer())
      .patch(`/transactions/${txAId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ amount: 300.0 })
      .expect(200);

    const tx = await prisma.transaction.findUnique({ where: { id: txAId } });
    expect(Number(tx?.amount)).toBe(300);
  });

  it('Passo 12: Usuário B deleta a transação que o Usuário A criou', async () => {
    await request(app.getHttpServer())
      .delete(`/transactions/${txAId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);

    const tx = await prisma.transaction.findUnique({ where: { id: txAId } });
    expect(tx).toBeNull();
  });
});
