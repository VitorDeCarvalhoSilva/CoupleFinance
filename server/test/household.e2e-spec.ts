import 'dotenv/config';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Household (e2e)', () => {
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

    // Limpeza inicial
    await prisma.transaction.deleteMany();
    await prisma.category.deleteMany();
    await prisma.user.deleteMany();
    await prisma.household.deleteMany();
  });

  afterAll(async () => {
    await app.close();
  });

  let userToken: string;
  let householdId: string;

  it('Setup: Criar Usuário e Lar', async () => {
    const email = 'house-test@example.com';
    const password = 'password123';

    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password, name: 'House User' })
      .expect(201);

    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(201);

    userToken = loginRes.body.access_token;

    const houseRes = await request(app.getHttpServer())
      .post('/auth/household/create')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'Casa de Teste' })
      .expect(201);

    householdId = houseRes.body.id;

    // Re-login para obter token com householdId
    const reLoginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(201);
    userToken = reLoginRes.body.access_token;
  });

  describe('PATCH /household/settings', () => {
    it('deve retornar 401 se o usuário não estiver autenticado', async () => {
      await request(app.getHttpServer())
        .patch('/household/settings')
        .send({ monthlyLimit: 1000 })
        .expect(401);
    });

    it('deve atualizar monthlyLimit e billingDay com sucesso', async () => {
      const res = await request(app.getHttpServer())
        .patch('/household/settings')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          monthlyLimit: 2500.50,
          billingDay: 15
        })
        .expect(200);

      expect(res.body.monthlyLimit).toBe("2500.5");
      expect(res.body.billingDay).toBe(15);

      const dbHouse = await prisma.household.findUnique({ where: { id: householdId } });
      expect(Number(dbHouse?.monthlyLimit)).toBe(2500.50);
      expect(dbHouse?.billingDay).toBe(15);
    });

    it('não deve permitir a atualização de campos sensíveis como id ou inviteCode', async () => {
      const originalHouse = await prisma.household.findUnique({ where: { id: householdId } });
      
      await request(app.getHttpServer())
        .patch('/household/settings')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          id: 'hacked-id',
          inviteCode: 'HACKED-CODE',
          monthlyLimit: 3000
        })
        .expect(200);

      const updatedHouse = await prisma.household.findUnique({ where: { id: householdId } });
      expect(updatedHouse?.id).toBe(householdId);
      expect(updatedHouse?.inviteCode).toBe(originalHouse?.inviteCode);
      expect(Number(updatedHouse?.monthlyLimit)).toBe(3000);
    });

    it('deve retornar 400 se o monthlyLimit exceder a capacidade do banco (Decimal Overflow)', async () => {
      await request(app.getHttpServer())
        .patch('/household/settings')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          monthlyLimit: 99999999.99 // Valor máximo para Decimal(10,2) é 99.999.999,99
        })
        .expect(200); // Esse deve passar

      await request(app.getHttpServer())
        .patch('/household/settings')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          monthlyLimit: 999999999 // Este deve falhar (estouro)
        })
        .expect(400); // Esperamos 400 após o fix, mas agora vai dar 500
    });
  });
});
