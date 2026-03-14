import { Module } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { BillingCycleService } from './billing-cycle/billing-cycle.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthModule } from '../auth/auth.module';
import { FinancialMetricsService } from './financial-metrics/financial-metrics.service';

@Module({
  imports: [AuthModule],
  controllers: [DashboardController],
  providers: [DashboardService, BillingCycleService, PrismaService, FinancialMetricsService],
})
export class DashboardModule {}
