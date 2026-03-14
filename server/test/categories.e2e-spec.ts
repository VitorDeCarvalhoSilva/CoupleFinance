import 'dotenv/config';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TransactionType } from '@prisma/client';

describe('Categories (e2e)', () => {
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

    // Limpeza total
    await prisma.transaction.deleteMany();
    await prisma.category.deleteMany();
    await prisma.user.deleteMany();
    await prisma.household.deleteMany();
  });

  afterAll(async () => {
    // Limpeza final comentada para testes manuais
    // await prisma.transaction.deleteMany();
    // await prisma.category.deleteMany();
    // await prisma.user.deleteMany();
    // await prisma.household.deleteMany();
    await app.close();
  });

  let userToken: string;
  let householdId: string;
  let globalCategoryId: string;
  let householdCategoryId: string;

  it('Setup: Criar Usuário e Lar', async () => {
    // Registro
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'cat-test@example.com', password: 'password123', name: 'Cat User' })
      .expect(201);

    // Login
    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'cat-test@example.com', password: 'password123' })
      .expect(201);

    userToken = loginRes.body.access_token;

    // Criar Household
    const houseRes = await request(app.getHttpServer())
      .post('/auth/household/create')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'Casa de Teste' })
      .expect(201);

    householdId = houseRes.body.id;

    // Re-login para atualizar o token com householdId
    const reLoginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'cat-test@example.com', password: 'password123' })
      .expect(201);
    userToken = reLoginRes.body.access_token;
  });

  it('Setup: Criar Categoria Global (via Prisma)', async () => {
    const globalCat = await prisma.category.create({
      data: {
        name: 'Global Cat',
        icon: 'globe',
        color: '#000000',
        type: TransactionType.EXPENSE,
        householdId: null,
      },
    });
    globalCategoryId = globalCat.id;
  });

  describe('POST /categories', () => {
    it('deve criar uma categoria para o lar do usuário', async () => {
      const res = await request(app.getHttpServer())
        .post('/categories')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          name: 'Comida',
          icon: 'food',
          color: '#FF5733',
          type: TransactionType.EXPENSE,
        })
        .expect(201);

      expect(res.body.id).toBeDefined();
      expect(res.body.householdId).toBe(householdId);
      householdCategoryId = res.body.id;
    });

    it('deve falhar se o usuário não pertencer a um lar', async () => {
        // Criar usuário sem lar
        await request(app.getHttpServer())
            .post('/auth/register')
            .send({ email: 'no-house@example.com', password: 'password123', name: 'No House' })
            .expect(201);
        
        const login = await request(app.getHttpServer())
            .post('/auth/login')
            .send({ email: 'no-house@example.com', password: 'password123' })
            .expect(201);
        
        await request(app.getHttpServer())
            .post('/categories')
            .set('Authorization', `Bearer ${login.body.access_token}`)
            .send({ name: 'Fail', icon: 'x', color: '#000', type: TransactionType.EXPENSE })
            .expect(403);
    });
  });

  describe('GET /categories', () => {
    it('deve listar categorias globais e categorias da casa', async () => {
      const res = await request(app.getHttpServer())
        .get('/categories')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBeTruthy();
      const names = res.body.map((c: any) => c.name);
      expect(names).toContain('Global Cat');
      expect(names).toContain('Comida');
    });
  });

  describe('PATCH /categories/:id/...', () => {
    it('deve atualizar apenas o nome', async () => {
      await request(app.getHttpServer())
        .patch(`/categories/${householdCategoryId}/name`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: 'Alimentação' })
        .expect(200);

      const cat = await prisma.category.findUnique({ where: { id: householdCategoryId } });
      expect(cat?.name).toBe('Alimentação');
      expect(cat?.icon).toBe('food'); // Manteve o original
    });

    it('deve atualizar apenas o ícone', async () => {
      await request(app.getHttpServer())
        .patch(`/categories/${householdCategoryId}/icon`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ icon: 'restaurant' })
        .expect(200);

      const cat = await prisma.category.findUnique({ where: { id: householdCategoryId } });
      expect(cat?.icon).toBe('restaurant');
    });

    it('deve atualizar apenas a cor', async () => {
      await request(app.getHttpServer())
        .patch(`/categories/${householdCategoryId}/color`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ color: '#00FF00' })
        .expect(200);

      const cat = await prisma.category.findUnique({ where: { id: householdCategoryId } });
      expect(cat?.color).toBe('#00FF00');
    });

    it('Segurança: não deve permitir editar categoria global', async () => {
      await request(app.getHttpServer())
        .patch(`/categories/${globalCategoryId}/name`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: 'Hacked' })
        .expect(403);
    });
  });

  describe('DELETE /categories/:id', () => {
    it('Segurança: não deve permitir deletar categoria global', async () => {
      await request(app.getHttpServer())
        .delete(`/categories/${globalCategoryId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });

    it('deve deletar categoria da casa', async () => {
      await request(app.getHttpServer())
        .delete(`/categories/${householdCategoryId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      const cat = await prisma.category.findUnique({ where: { id: householdCategoryId } });
      expect(cat).toBeNull();
    });
  });
});
