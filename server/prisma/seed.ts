import 'dotenv/config';
import { PrismaClient, TransactionType } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

async function main() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  console.log('Cleaning categories...');
  await prisma.transaction.deleteMany();
  await prisma.category.deleteMany();

  console.log('Seeding default categories...');

  const defaultCategories = [
    { name: 'Alimentação', icon: 'food', color: '#FF5733', type: TransactionType.EXPENSE },
    { name: 'Lazer', icon: 'gamepad', color: '#33FF57', type: TransactionType.EXPENSE },
    { name: 'Transporte', icon: 'car', color: '#3357FF', type: TransactionType.EXPENSE },
    { name: 'Moradia', icon: 'home', color: '#FF33A1', type: TransactionType.EXPENSE },
    { name: 'Salário', icon: 'cash', color: '#33FFF5', type: TransactionType.INCOME },
  ];

  await prisma.category.createMany({
    data: defaultCategories,
  });

  console.log('Seed finished!');
  
  const allCategories = await prisma.category.findMany();
  console.log('Current categories:', allCategories.map(c => ({ id: c.id, name: c.name })));

  await prisma.$disconnect();
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
