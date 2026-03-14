import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { TransactionsModule } from './transactions/transactions.module';
import { CategoriesModule } from './categories/categories.module';
import { HouseholdModule } from './household/household.module';
import { DashboardModule } from './dashboard/dashboard.module';

@Module({
  imports: [AuthModule, TransactionsModule, CategoriesModule, HouseholdModule, DashboardModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
