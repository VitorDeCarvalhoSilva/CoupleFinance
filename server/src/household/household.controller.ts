import {
  Controller,
  Patch,
  Body,
  Req,
  UseGuards,
} from '@nestjs/common';
import { HouseholdService, UpdateHouseholdSettingsDto } from './household.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

@ApiTags('household')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('household')
export class HouseholdController {
  constructor(private readonly householdService: HouseholdService) {}

  @ApiOperation({ summary: 'Atualizar configurações do lar (Limite e Vencimento)' })
  @Patch('settings')
  updateSettings(
    @Req() req: { user: { householdId: string | null } },
    @Body() dto: UpdateHouseholdSettingsDto,
  ) {
    return this.householdService.updateSettings(req.user.householdId, dto);
  }
}
