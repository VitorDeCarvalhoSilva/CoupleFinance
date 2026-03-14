import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { CategoriesService, CreateCategoryDto } from './categories.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

@ApiTags('categories')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @ApiOperation({ summary: 'Criar uma categoria personalizada para o lar' })
  @Post()
  create(
    @Req() req: { user: { householdId: string | null } },
    @Body() dto: CreateCategoryDto,
  ) {
    return this.categoriesService.create(req.user.householdId, dto);
  }

  @ApiOperation({ summary: 'Listar categorias globais e categorias do lar' })
  @Get()
  findAll(@Req() req: { user: { householdId: string | null } }) {
    return this.categoriesService.findAll(req.user.householdId);
  }

  @ApiOperation({ summary: 'Atualizar apenas o nome da categoria' })
  @Patch(':id/name')
  updateName(
    @Param('id') id: string,
    @Req() req: { user: { householdId: string | null } },
    @Body('name') name: string,
  ) {
    return this.categoriesService.updateName(id, req.user.householdId, name);
  }

  @ApiOperation({ summary: 'Atualizar apenas o ícone da categoria' })
  @Patch(':id/icon')
  updateIcon(
    @Param('id') id: string,
    @Req() req: { user: { householdId: string | null } },
    @Body('icon') icon: string,
  ) {
    return this.categoriesService.updateIcon(id, req.user.householdId, icon);
  }

  @ApiOperation({ summary: 'Atualizar apenas a cor da categoria' })
  @Patch(':id/color')
  updateColor(
    @Param('id') id: string,
    @Req() req: { user: { householdId: string | null } },
    @Body('color') color: string,
  ) {
    return this.categoriesService.updateColor(id, req.user.householdId, color);
  }

  @ApiOperation({ summary: 'Remover uma categoria personalizada' })
  @Delete(':id')
  remove(
    @Param('id') id: string,
    @Req() req: { user: { householdId: string | null } },
  ) {
    return this.categoriesService.remove(id, req.user.householdId);
  }
}
