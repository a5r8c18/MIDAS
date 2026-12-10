/* eslint-disable @typescript-eslint/no-unsafe-argument */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '../entities/user.entity';
import { LoggerService } from '../common/logger.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly logger: LoggerService,
  ) {
    this.logger.setContext('JwtAuthGuard');
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;
    const url = request.url;
    const method = request.method;

    this.logger.debug(`Request: ${method} ${url} (auth: ${!!authHeader})`);

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Token de autenticación requerido');
    }

    const token = authHeader.split(' ')[1];

    try {
      const payload = this.jwtService.verify(token);

      this.logger.debug(
        `Token verificado: ${payload.email} (${payload.role}) companyId=${payload.companyId}`,
      );

      // Adjuntar usuario decodificado al request
      request.user = {
        id: payload.sub,
        sessionId: payload.jti,
        email: payload.email,
        name: payload.name,
        role: payload.role,
        companyId: payload.companyId,
        companyIds: payload.companyIds,
        tenantId: payload.tenantId,
        tenantType: payload.tenantType,
      };

      // Defensa en profundidad: si la petición trae X-Tenant-ID debe coincidir
      // con el tenant del JWT. Solo el superadmin puede operar sobre otro
      // tenant vía header.
      const headerTenantId = request.headers['x-tenant-id'];
      if (
        headerTenantId &&
        payload.role !== UserRole.SUPERADMIN &&
        String(headerTenantId) !== String(payload.tenantId)
      ) {
        throw new ForbiddenException(
          'X-Tenant-ID no coincide con el tenant del usuario',
        );
      }

      return true;
    } catch (error) {
      if (error instanceof ForbiddenException) {
        throw error;
      }
      this.logger.warn(
        `Token inválido o expirado en ${method} ${url}: ${String(error?.message ?? error)}`,
      );
      throw new UnauthorizedException('Token inválido o expirado');
    }
  }
}