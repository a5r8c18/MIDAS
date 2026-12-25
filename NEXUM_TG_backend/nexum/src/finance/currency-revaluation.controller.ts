import { Controller, Get, Post, Param, Body, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { CurrencyRevaluationService } from './currency-revaluation.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard, Roles } from '../auth/roles.guard';
import { UserRole } from '../entities/user.entity';
import { getCompanyId } from '../common/get-company-id';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPERADMIN, UserRole.ADMIN, UserRole.USER)
@Controller('finance/currency-revaluations')
export class CurrencyRevaluationController {
  constructor(private readonly service: CurrencyRevaluationService) {}

  @Get()
  findAll(@Req() req: Request) {
    return this.service.findAll(getCompanyId(req));
  }

  @Post('run')
  run(@Req() req: Request, @Body() body: { rateSource?: any; rate?: number; date?: string }) {
    const userName = (req as any).user?.name || 'System';
    return this.service.runRevaluation(getCompanyId(req), { ...body, userName });
  }

  @Get(':id')
  findOne(@Req() req: Request, @Param('id') id: string) {
    return this.service.findOne(getCompanyId(req), parseInt(id));
  }

  @Post(':id/annul')
  annul(@Req() req: Request, @Param('id') id: string, @Body() body: { reason?: string }) {
    const userName = (req as any).user?.name || 'System';
    return this.service.annul(getCompanyId(req), parseInt(id), body?.reason, userName);
  }
}