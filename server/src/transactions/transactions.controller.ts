import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { TransactionsService } from './transactions.service';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';

@ApiTags('transactions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @ApiOperation({ summary: 'Criar uma nova transação (Despesa ou Receita)' })
  @Post()
  create(
    @Req() req: { user: { id: string; householdId: string } },
    @Body() dto: CreateTransactionDto,
  ) {
    return this.transactionsService.create(req.user, dto);
  }

  @ApiOperation({ summary: 'Listar todas as transações do lar' })
  @ApiQuery({ name: 'userId', required: false, description: 'Filtrar transações por um membro específico' })
  @Get()
  findAll(
    @Req() req: { user: { id: string; householdId: string } },
    @Query('userId') userId?: string,
  ) {
    return this.transactionsService.findAll(req.user, userId);
  }

  @ApiOperation({ summary: 'Buscar detalhes de uma transação específica' })
  @Get(':id')
  findOne(
    @Req() req: { user: { id: string; householdId: string } },
    @Param('id') id: string,
  ) {
    return this.transactionsService.findOne(req.user, id);
  }

  @ApiOperation({ summary: 'Editar uma transação existente' })
  @Patch(':id')
  update(
    @Req() req: { user: { id: string; householdId: string } },
    @Param('id') id: string,
    @Body() dto: UpdateTransactionDto,
  ) {
    return this.transactionsService.update(req.user, id, dto);
  }

  @ApiOperation({ summary: 'Remover uma transação' })
  @Delete(':id')
  remove(
    @Req() req: { user: { id: string; householdId: string } },
    @Param('id') id: string,
  ) {
    return this.transactionsService.remove(req.user, id);
  }
}

