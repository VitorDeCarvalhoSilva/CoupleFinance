import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import {
  AuthService,
  CreateHouseholdDto,
  JoinHouseholdDto,
  LoginDto,
  RegisterDto,
  GoogleLoginDto,
} from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @ApiOperation({ summary: 'Registrar um novo usuário' })
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @ApiOperation({ summary: 'Login tradicional' })
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Criar um novo lar para o usuário logado' })
  @UseGuards(JwtAuthGuard)
  @Post('household/create')
  createHousehold(
    @Req() req: { user: { id: string } },
    @Body() dto: CreateHouseholdDto,
  ) {
    return this.authService.createHousehold(req.user.id, dto);
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'Entrar em um lar existente via código de convite' })
  @UseGuards(JwtAuthGuard)
  @Post('household/join')
  joinHousehold(
    @Req() req: { user: { id: string } },
    @Body() dto: JoinHouseholdDto,
  ) {
    return this.authService.joinHousehold(req.user.id, dto);
  }

  @ApiOperation({ summary: 'Login/Registro via Google OAuth' })
  @Post('google')
  googleLogin(@Body() dto: GoogleLoginDto) {
    return this.authService.verifyGoogleToken(dto);
  }
}

