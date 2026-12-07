import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Request, Response, NextFunction } from 'express';

export const CORRELATION_ID_HEADER = 'x-correlation-id';

@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const incoming = req.headers[CORRELATION_ID_HEADER];
    const correlationId =
      typeof incoming === 'string' && incoming.length <= 128
        ? incoming
        : randomUUID();

    (req as Request & { correlationId: string }).correlationId =
      correlationId;
    res.setHeader(CORRELATION_ID_HEADER, correlationId);
    next();
  }
}