import 'dotenv/config';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TransactionType } from '@prisma/client';

describe('Data Isolation (Multi-tenancy) (e2e)', () => {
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

    // Limpeza total do banco para garantir ambiente isolado
    await prisma.transaction.deleteMany();
    await prisma.category.deleteMany();
    await prisma.user.deleteMany();
    await prisma.household.deleteMany();
  });

  afterAll(async () => {
    await app.close();
  });

  const households: any[] = [];

  it('Setup: Criar Massa de Dados (10 Casais)', async () => {
    for (let i = 1; i <= 10; i++) {
      const emailA = `couple${i}-userA@test.com`;
      const emailB = `couple${i}-userB@test.com`;
      const password = 'password';

      // Registrar e Logar Usuário A
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({ email: emailA, password, name: `User ${i}A` })
        .expect(201);
      
      const loginARes = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: emailA, password })
        .expect(201);
      
      let tokenA = loginARes.body.access_token;

      // Usuário A cria Household
      const houseRes = await request(app.getHttpServer())
        .post('/auth/household/create')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ name: `Household ${i}` })
        .expect(201);
      
      const householdId = houseRes.body.id;
      const inviteCode = houseRes.body.inviteCode;

      // Re-login A para atualizar householdId
      const reLoginARes = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: emailA, password })
        .expect(201);
      tokenA = reLoginARes.body.access_token;

      // Registrar e Logar Usuário B
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({ email: emailB, password, name: `User ${i}B` })
        .expect(201);
      
      const loginBRes = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: emailB, password })
        .expect(201);
      
      let tokenB = loginBRes.body.access_token;

      // Usuário B entra no Household
      await request(app.getHttpServer())
        .post('/auth/household/join')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ inviteCode })
        .expect(201);

      // Re-login B para atualizar householdId
      const reLoginBRes = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: emailB, password })
        .expect(201);
      tokenB = reLoginBRes.body.access_token;

      // Configurar Household
      await request(app.getHttpServer())
        .patch('/household/settings')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ monthlyLimit: 1000 * i, billingDay: (i % 28) + 1 })
        .expect(200);

      // Criar 2 Categorias
      const categoryIds: string[] = [];
      for (let j = 1; j <= 2; j++) {
        const catRes = await request(app.getHttpServer())
          .post('/categories')
          .set('Authorization', `Bearer ${tokenA}`)
          .send({
            name: `Cat ${i}-${j}`,
            icon: 'icon',
            color: '#000000',
            type: TransactionType.EXPENSE,
          })
          .expect(201);
        categoryIds.push(catRes.body.id);
      }

      // Criar 3 Transações
      const transactionIds: string[] = [];
      for (let j = 1; j <= 3; j++) {
        const txRes = await request(app.getHttpServer())
          .post('/transactions')
          .set('Authorization', `Bearer ${tokenA}`)
          .send({
            amount: 100 * j,
            description: `Tx ${i}-${j}`,
            type: TransactionType.EXPENSE,
            categoryId: categoryIds[0],
            isShared: true,
          })
          .expect(201);
        transactionIds.push(txRes.body.id);
      }

      households.push({
        index: i,
        householdId,
        tokenA,
        tokenB,
        categoryIds,
        transactionIds,
      });
    }
  }, 30000); // Aumentar timeout para setup massivo

  it('Asserção: Regra do Array Fechado (Casal 1 deve ver APENAS seus dados)', async () => {
    const couple1 = households[0];

    // Transações
    const txRes = await request(app.getHttpServer())
      .get('/transactions')
      .set('Authorization', `Bearer ${couple1.tokenA}`)
      .expect(200);
    
    expect(txRes.body.length).toBe(3); // Criamos 3 transações por casal
    txRes.body.forEach((tx: any) => {
      expect(tx.householdId).toBe(couple1.householdId);
    });

    // Categorias (Assumindo que não há globais no momento da limpeza total)
    const catRes = await request(app.getHttpServer())
      .get('/categories')
      .set('Authorization', `Bearer ${couple1.tokenB}`)
      .expect(200);
    
    expect(catRes.body.length).toBe(2); // Criamos 2 categorias por casal
    catRes.body.forEach((cat: any) => {
      expect(cat.householdId).toBe(couple1.householdId);
    });
  });

  it('Asserção de Segurança: Tentativa de Invasão (Casal 1 tentando acessar Casal 5)', async () => {
    const couple1 = households[0];
    const couple5 = households[4];

    // DELETE transaction do outro
    await request(app.getHttpServer())
      .delete(`/transactions/${couple5.transactionIds[0]}`)
      .set('Authorization', `Bearer ${couple1.tokenA}`)
      .expect((res) => {
        expect([403, 404]).toContain(res.status);
      });

    // PATCH categoria do outro
    await request(app.getHttpServer())
      .patch(`/categories/${couple5.categoryIds[0]}/name`)
      .set('Authorization', `Bearer ${couple1.tokenB}`)
      .send({ name: 'Hacked' })
      .expect((res) => {
        expect([403, 404]).toContain(res.status);
      });

    // GET transaction individual do outro
    await request(app.getHttpServer())
      .get(`/transactions/${couple5.transactionIds[1]}`)
      .set('Authorization', `Bearer ${couple1.tokenA}`)
      .expect((res) => {
        expect([403, 404]).toContain(res.status);
      });
  });

  it('Asserção de Segurança: Invasão de Configurações (Casal 1 tentando alterar Household do Casal 5)', async () => {
    const couple1 = households[0];
    const couple5 = households[4];

    // Como o householdId é extraído do token, vamos testar se passando no body (caso o DTO permita ingenuamente) ele ignora
    // Nossa rota é /household/settings e usa req.user.householdId
    await request(app.getHttpServer())
      .patch('/household/settings')
      .set('Authorization', `Bearer ${couple1.tokenA}`)
      .send({
        householdId: couple5.householdId, // Tentativa de injeção no body
        monthlyLimit: 999999
      })
      .expect(200);

    // Validar que o Household 5 NÃO foi alterado
    const dbHouse5 = await prisma.household.findUnique({ where: { id: couple5.householdId } });
    expect(Number(dbHouse5?.monthlyLimit)).toBe(5000); // 1000 * 5 do setup
    
    // Validar que o Household 1 FOI alterado (pois o token era dele)
    const dbHouse1 = await prisma.household.findUnique({ where: { id: couple1.householdId } });
    expect(Number(dbHouse1?.monthlyLimit)).toBe(999999);
  });
});
