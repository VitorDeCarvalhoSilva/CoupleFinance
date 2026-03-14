import { Injectable, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface UpdateHouseholdSettingsDto {
  monthlyLimit?: number;
  billingDay?: number;
}

@Injectable()
export class HouseholdService {
  constructor(private readonly prisma: PrismaService) {}

  async updateSettings(householdId: string | null, dto: UpdateHouseholdSettingsDto) {
    if (!householdId) {
      throw new ForbiddenException('Você precisa pertencer a um Lar para realizar esta operação');
    }

    const data: any = {};
    
    if (dto.monthlyLimit !== undefined) {
      // Validação contra Decimal Overflow (Decimal(10,2) no Postgres)
      if (dto.monthlyLimit > 99999999.99) {
        throw new BadRequestException('O limite mensal não pode exceder 99.999.999,99');
      }
      data.monthlyLimit = dto.monthlyLimit;
    }

    if (dto.billingDay !== undefined) {
      if (dto.billingDay < 1 || dto.billingDay > 31) {
        throw new BadRequestException('O dia de faturamento deve ser entre 1 e 31');
      }
      data.billingDay = dto.billingDay;
    }

    return this.prisma.household.update({
      where: { id: householdId },
      data,
    });
  }
}
