import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { TransactionType } from '@prisma/client';

export interface CreateCategoryDto {
  name: string;
  icon: string;
  color: string;
  type: TransactionType;
}

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(householdId: string | null, dto: CreateCategoryDto) {
    if (!householdId) {
      throw new ForbiddenException('Você precisa pertencer a um Lar para criar categorias');
    }

    return this.prisma.category.create({
      data: {
        ...dto,
        householdId,
      },
    });
  }

  async findAll(householdId: string | null) {
    return this.prisma.category.findMany({
      where: {
        OR: [
          { householdId: null }, // Globais
          { householdId: householdId ?? 'NOT_FOUND' }, // Da casa
        ],
      },
      orderBy: { name: 'asc' },
    });
  }

  async updateName(id: string, householdId: string | null, name: string) {
    await this.validateOwnership(id, householdId);
    return this.prisma.category.update({
      where: { id },
      data: { name },
    });
  }

  async updateIcon(id: string, householdId: string | null, icon: string) {
    await this.validateOwnership(id, householdId);
    return this.prisma.category.update({
      where: { id },
      data: { icon },
    });
  }

  async updateColor(id: string, householdId: string | null, color: string) {
    await this.validateOwnership(id, householdId);
    return this.prisma.category.update({
      where: { id },
      data: { color },
    });
  }

  async remove(id: string, householdId: string | null) {
    await this.validateOwnership(id, householdId);
    return this.prisma.category.delete({
      where: { id },
    });
  }

  private async validateOwnership(id: string, householdId: string | null) {
    const category = await this.prisma.category.findUnique({
      where: { id },
    });

    if (!category) {
      throw new NotFoundException('Categoria não encontrada');
    }

    if (!category.householdId) {
      throw new ForbiddenException('Não é permitido alterar ou excluir categorias padrão do sistema');
    }

    if (category.householdId !== householdId) {
      throw new ForbiddenException('Você não tem permissão para alterar esta categoria');
    }
  }
}
