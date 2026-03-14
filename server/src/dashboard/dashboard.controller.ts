import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';

@ApiTags('dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('dashboard/charts')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @ApiOperation({ summary: 'Top 5 maiores gastos compartilhados do ciclo atual' })
  @Get('top-joint')
  getTopJointExpenses(@Req() req: { user: { householdId: string | null } }) {
    return this.dashboardService.getTopJointExpenses(req.user.householdId);
  }

  @ApiOperation({ summary: 'Evolução financeira dos últimos 6 meses' })
  @Get('history')
  getHistory(@Req() req: { user: { householdId: string | null } }) {
    return this.dashboardService.getHistory(req.user.householdId);
  }

  @ApiOperation({ summary: 'Velocidade de gasto atual vs tempo decorrido no ciclo' })
  @Get('burn-rate')
  getBurnRate(@Req() req: { user: { householdId: string | null } }) {
    return this.dashboardService.getBurnRate(req.user.householdId);
  }

  @ApiOperation({ summary: 'Gastos por dia da semana (Domingo a Sábado)' })
  @ApiQuery({ name: 'date', required: false, description: 'Data de referência (YYYY-MM-DD)' })
  @Get('heatmap')
  getHeatmap(
    @Req() req: { user: { householdId: string | null } },
    @Query('date') date?: string,
  ) {
    const referenceDate = date ? new Date(date) : new Date();
    return this.dashboardService.getHeatmap(req.user.householdId, referenceDate);
  }

  @ApiOperation({ summary: 'Rankings separados do Top 5 gastos pessoais de cada membro' })
  @Get('top-individual')
  getTopIndividualExpenses(@Req() req: { user: { householdId: string | null } }) {
    return this.dashboardService.getTopIndividualExpenses(req.user.householdId);
  }
}
