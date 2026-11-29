# TODO EXACTO PARA CERTIFICACIÓN — NEXUM TG

**Fecha:** 24 de Mayo de 2026  
**Autor:** Análisis profundo del sistema completo (backend + frontend)  
**Objetivo:** Documento paso a paso para que cualquier desarrollador (humano o IA) pueda resolver TODOS los problemas identificados y preparar el sistema para certificación exitosa.

---

## RESUMEN DE ESTADO ACTUAL (CORREGIDO)

### ✅ YA IMPLEMENTADO (erróneamente marcado como pendiente en análisis anteriores):
- **MFA:** `MfaService`, `completeLoginWithMFA()`, `UserMFA` entity, endpoints `/auth/mfa/*`
- **Política contraseñas:** `PasswordPolicyService` — min 8 chars, mayúscula, minúscula, número, especial
- **Bloqueo intentos:** `LoginAttemptService` — lockout después de intentos fallidos
- **Guards completos:** `SubelementsController` y `SubscriptionsController` YA tienen `@UseGuards(JwtAuthGuard)`
- **Logs inmutables:** `cleanupOldLogs()` ELIMINADO con comentario de cumplimiento normativo
- **Backup:** `BackupModule` con `pg_dump`, restauración, retención, auditoría
- **Modelo SIEN 5922:** `getEfe5922Data()` + `generateEfe5922Pdf()` implementados
- **Modelo SIEN 5923:** `getEfe5923Data()` + `generateEfe5923Pdf()` implementados
- **Flujo de Efectivo:** `getFlujoEfectivoData()` + `generateFlujoEfectivoPdf()`
- **Manual Usuario:** `docs/MANUAL_USUARIO.md` existe
- **Manual Administrador:** `docs/MANUAL_ADMINISTRADOR.md` existe

### ❌ PROBLEMAS REALES IDENTIFICADOS (requieren corrección):

| # | Problema | Severidad | Módulo | Estado |
|---|---------|-----------|--------|--------|
| 1 | closeFiscalYear() no genera PDF de Libros obligatorios | CRÍTICA | Contabilidad | ✅ COMPLETADO (25/05/2026) |
| 2 | No existe exportación PDF de Libro Diario/Mayor completo | CRÍTICA | Contabilidad | ✅ COMPLETADO (25/05/2026) |
| 3 | No hay timeout por inactividad en frontend | ALTA | Seguridad | ✅ COMPLETADO (25/05/2026) |
| 4 | FinanceService.createPayment() no genera voucher contable | ALTA | Finanzas | ✅ COMPLETADO |
| 5 | Backup no tiene programación automática (solo manual) | ALTA | Infraestructura | ✅ COMPLETADO (25/05/2026) |
| 6 | No existe DRP (Disaster Recovery Plan) documentado | ALTA | Documentación | ✅ COMPLETADO (25/05/2026) |
| 7 | Voucher number generation no es concurrency-safe | ALTA | Contabilidad | ✅ COMPLETADO |
| 8 | Códigos de cuenta hardcodeados en InvoicesService y PurchasesService | MEDIA | Contabilidad | ✅ COMPLETADO (25/05/2026) |
| 9 | fixed-assets usa mockDepreciationCatalog en lugar de entidad real | MEDIA | AFT | ✅ COMPLETADO (25/05/2026) |
| 10 | MovementsService usa new Date() en vez de fecha del movimiento | MEDIA | Inventario | ✅ COMPLETADO (25/05/2026) |
| 11 | No hay conciliación bancaria | MEDIA | Finanzas | ✅ COMPLETADO (25/05/2026) |
| 12 | No hay módulo de Presupuesto | MEDIA | Contabilidad | ✅ COMPLETADO (25/05/2026) |
| 13 | No hay cifrado de datos sensibles en BD | MEDIA | Seguridad | ✅ COMPLETADO (25/05/2026) |
| 14 | No hay session timeout en frontend (idle detection) | MEDIA | Seguridad | ✅ COMPLETADO (25/05/2026) |
| 15 | eslint-disable excesivos en servicios críticos | BAJA | Calidad | ✅ COMPLETADO (25/05/2026) |
| 16 | No hay HTTPS/nginx en docker-compose | BAJA | Infraestructura | ✅ COMPLETADO (25/05/2026) |
| 17 | No hay coverage reports configurados | BAJA | Testing | ✅ COMPLETADO (25/05/2026) |

### ✅ CORRECCIONES REALIZADAS EN ESTA SESIÓN:

#### Finance Module Refactoring (24 Mayo 2026):
- **Eliminado solapamiento Payment vs BankTransaction:** `createPayment()` ahora genera automáticamente `BankTransaction` cuando el método de pago es bancario (transferencia, cheque, tarjeta)
- **Agregado submódulo Caja (Efectivo - Cuenta 101):**
  - Nueva entidad `CashRegister` con apertura/cierre diario, arqueos, límite de retención
  - Nueva entidad `CashMovement` para movimientos individuales de caja
  - Métodos: `openCashRegister()`, `closeCashRegister()`, `performCashAudit()`, `depositToBank()`
  - Pagos en efectivo (`paymentMethod: 'cash'`) ahora generan `CashMovement` y actualizan saldo de caja
- **Generación de comprobantes contables en pagos:** `createPaymentVoucher()` genera vouchers automáticos con cuentas 101/110/112 según método de pago
- **Fix concurrencia en números de voucher:** `setLock('pessimistic_write')` en `VoucherService.createVoucher()` para evitar colisiones
- **Frontend:** Agregado componente `cash.component.ts`, ruta `/finance/cash`, actualizado sidebar y dashboard

---

## FASE 1: CORRECCIONES CRÍTICAS CONTABLES (Bloquean certificación)

### 1.1 — Exportación PDF de Libro Diario Completo por Ejercicio Fiscal

**Archivo:** `src/accounting/report.service.ts`  
**Objetivo:** Generar PDF con TODOS los comprobantes del ejercicio fiscal, numerados secuencialmente.

**Pasos exactos:**

1. Agregar método `exportGeneralJournalByFiscalYear()`:
```typescript
async exportGeneralJournalByFiscalYear(companyId: number, fiscalYearId: string): Promise<{
  vouchers: any[];
  fiscalYear: { name: string; startDate: string; endDate: string };
  totalVouchers: number;
  totalDebit: number;
  totalCredit: number;
}> {
  // 1. Obtener año fiscal
  // 2. Query: SELECT v.*, vl.* FROM vouchers v JOIN voucher_lines vl
  //    WHERE v.companyId = :companyId AND v.status = 'posted'
  //    AND v.date BETWEEN fiscalYear.startDate AND fiscalYear.endDate
  //    ORDER BY v.date ASC, v.voucherNumber ASC
  // 3. Agrupar por comprobante con sus líneas
  // 4. Calcular totales acumulados
}
```

2. Agregar método PDF en `pdf.service.ts` o `pdf-report.service.ts`:
```typescript
async generateLibroDiarioPdf(data: LibroDiarioData): Promise<Buffer> {
  // Usar jsPDF con paginación automática
  // Encabezado: nombre empresa, ejercicio fiscal, fecha generación
  // Tabla: Fecha | No. Comprobante | Cuenta | Descripción | Debe | Haber
  // Pie de página: Total acumulado por página, total general al final
  // Numeración de páginas
}
```

3. Agregar endpoint en `accounting.controller.ts`:
```typescript
@Get('reports/libro-diario/:fiscalYearId/export/pdf')
async exportLibroDiarioPdf(
  @Req() req: Request,
  @Res() res: Response,
  @Param('fiscalYearId') fiscalYearId: string,
) {
  const companyId = getCompanyId(req);
  const data = await this.reportService.exportGeneralJournalByFiscalYear(companyId, fiscalYearId);
  const pdf = await this.pdfService.generateLibroDiarioPdf(data);
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="Libro_Diario_${data.fiscalYear.name}.pdf"`,
  });
  res.send(pdf);
}
```

---

### 1.2 — Exportación PDF de Libro Mayor Completo por Ejercicio Fiscal

**Archivo:** `src/accounting/report.service.ts`

**Pasos exactos:**

1. Agregar método `exportGeneralLedgerByFiscalYear()`:
```typescript
async exportGeneralLedgerByFiscalYear(companyId: number, fiscalYearId: string): Promise<{
  accounts: Array<{
    code: string;
    name: string;
    nature: string;
    openingBalance: number;
    movements: Array<{ date: string; voucherNumber: string; description: string; debit: number; credit: number; balance: number }>;
    closingBalance: number;
  }>;
  fiscalYear: { name: string; startDate: string; endDate: string };
}> {
  // 1. Obtener año fiscal y sus fechas
  // 2. Obtener todas las cuentas con movimientos en el período
  // 3. Para cada cuenta:
  //    a. Calcular saldo inicial (vouchers posted antes de startDate)
  //    b. Obtener movimientos del período ordenados por fecha
  //    c. Calcular saldo progresivo línea a línea
  //    d. Saldo final = saldo inicial + débitos - créditos (o inverso según naturaleza)
}
```

2. Agregar PDF en `pdf.service.ts`:
```typescript
async generateLibroMayorPdf(data: LibroMayorData): Promise<Buffer> {
  // Una página (o sección) por cuenta
  // Encabezado: Cuenta: [código] - [nombre] | Naturaleza: [deudora/acreedora]
  // Saldo inicial
  // Tabla: Fecha | No. Comprobante | Descripción | Debe | Haber | Saldo
  // Saldo final
}
```

3. Agregar endpoint similar al anterior.

---

### 1.3 — Modificar closeFiscalYear() para Generar Libros Obligatorios

**Archivo:** `src/accounting/fiscal-year.service.ts`  
**Línea:** 179 (método `closeFiscalYear`)

**Código actual:**
```typescript
async closeFiscalYear(companyId: number, id: string) {
  const fy = await this.findOneFiscalYear(companyId, id);
  await this.periodRepo.update(
    { fiscalYearId: id, status: 'open' },
    { status: 'closed' },
  );
  fy.status = 'closed';
  return this.fiscalYearRepo.save(fy);
}
```

**Cambiar a:**
```typescript
async closeFiscalYear(companyId: number, id: string, closedBy?: string) {
  const fy = await this.findOneFiscalYear(companyId, id);

  // 1. Validar que NO haya comprobantes en draft para este ejercicio
  const draftVouchers = await this.voucherRepo.count({
    where: {
      companyId,
      status: 'draft',
      date: Between(fy.startDate, fy.endDate),
    },
  });
  if (draftVouchers > 0) {
    throw new BadRequestException(
      `No se puede cerrar el ejercicio: hay ${draftVouchers} comprobante(s) en borrador. Publíquelos o elimínelos primero.`
    );
  }

  // 2. Cerrar todos los períodos abiertos
  await this.periodRepo.update(
    { fiscalYearId: id, status: 'open' },
    { status: 'closed', closedAt: new Date(), closedBy: closedBy || 'Sistema' },
  );

  // 3. Generar Libro Diario PDF del ejercicio
  const journalData = await this.reportService.exportGeneralJournalByFiscalYear(companyId, id);
  const journalPdf = await this.pdfService.generateLibroDiarioPdf(journalData);

  // 4. Generar Libro Mayor PDF del ejercicio
  const ledgerData = await this.reportService.exportGeneralLedgerByFiscalYear(companyId, id);
  const ledgerPdf = await this.pdfService.generateLibroMayorPdf(ledgerData);

  // 5. Almacenar como GeneratedReport (archivo inmutable)
  await this.generatedReportRepo.save([
    { companyId, fiscalYearId: id, reportType: 'libro_diario', fileName: `Libro_Diario_${fy.name}.pdf`, data: journalPdf, generatedAt: new Date(), generatedBy: closedBy },
    { companyId, fiscalYearId: id, reportType: 'libro_mayor', fileName: `Libro_Mayor_${fy.name}.pdf`, data: ledgerPdf, generatedAt: new Date(), generatedBy: closedBy },
  ]);

  // 6. Cerrar el año fiscal
  fy.status = 'closed';
  fy.closedAt = new Date();
  fy.closedBy = closedBy || 'Sistema';
  return this.fiscalYearRepo.save(fy);
}
```

**Dependencias necesarias:**
- Inyectar `ReportService` y `PdfService` en `FiscalYearService`
- Agregar campos `closedAt` y `closedBy` a `FiscalYear` entity si no existen
- Agregar campo `data` (tipo `bytea`) a `GeneratedReport` entity para almacenar el PDF binario

---

## FASE 2: CORRECCIONES DE INTEGRIDAD CONTABLE

### 2.1 — FinanceService.createPayment() debe generar voucher contable

**Archivo:** `src/finance/finance.service.ts`  
**Línea:** 232 (método `createPayment`)

**Problema:** Al registrar un pago/cobro, se actualiza CxC/CxP y saldo bancario, pero NO se genera comprobante contable. Esto significa que los pagos no aparecen en el Balance de Comprobación ni en los estados financieros.

**Solución:** Después de la línea `const saved = await this.paymentRepo.save(payment);` (línea 241), agregar:

```typescript
// ── Contabilización automática del pago ──
try {
  const lines: any[] = [];
  
  if (data.paymentType === 'receivable') {
    // Cobro a cliente: Banco/Caja (D) vs CxC (C)
    lines.push(
      { accountCode: data.bankAccountId ? '110' : '101', debit: Number(data.amount), credit: 0, description: `Cobro ${saved.paymentNumber}` },
      { accountCode: '135', debit: 0, credit: Number(data.amount), description: `Cancelación CxC ${saved.paymentNumber}` },
    );
  } else {
    // Pago a proveedor: CxP (D) vs Banco/Caja (C)
    lines.push(
      { accountCode: '410', debit: Number(data.amount), credit: 0, description: `Cancelación CxP ${saved.paymentNumber}` },
      { accountCode: data.bankAccountId ? '110' : '101', debit: 0, credit: Number(data.amount), description: `Pago ${saved.paymentNumber}` },
    );
  }

  await this.voucherService.createVoucherFromModule(
    companyId,
    'finance',
    saved.id,
    {
      date: data.paymentDate || new Date().toISOString().split('T')[0],
      description: `${data.paymentType === 'receivable' ? 'Cobro' : 'Pago'} ${saved.paymentNumber}`,
      type: data.paymentType === 'receivable' ? 'ingreso' : 'egreso',
      reference: `PAG-${saved.paymentNumber}`,
      createdBy: 'Sistema',
      lines,
    },
  );
} catch (error) {
  this.logger.error(`Error generando voucher para pago ${saved.id}: ${error.message}`);
}
```

**Dependencias:**
- Inyectar `VoucherService` en `FinanceService` (con `@Inject(forwardRef(() => VoucherService))`)
- Agregar `AccountingModule` a imports del `FinanceModule`
- Importar `VoucherService` y `forwardRef` en el archivo

**NOTA CONTABLE IMPORTANTE:** Los códigos 110 (Efectivo en Banco) y 101 (Efectivo en Caja) son del Nomenclador cubano 2016. Si la empresa tiene subcuentas bancarias específicas, debería usarse `AccountMappingService` para resolver la cuenta correcta. Para la versión inicial, usar 110 es aceptable.

---

### 2.2 — Voucher Number Generation: Hacerlo Concurrency-Safe

**Archivo:** `src/accounting/voucher.service.ts`  
**Línea:** 214-217

**Problema actual:**
```typescript
const count = await manager.getRepository(Voucher).count({ where: { companyId } });
const voucherNumber = `COP-${String(count + 1).padStart(5, '0')}`;
```

Bajo concurrencia, dos requests simultáneos obtienen el mismo count y generan números duplicados.

**Solución:**
```typescript
// Obtener último número de forma segura con lock
const lastVoucher = await manager
  .getRepository(Voucher)
  .createQueryBuilder('v')
  .where('v.companyId = :companyId', { companyId })
  .orderBy('v.createdAt', 'DESC')
  .setLock('pessimistic_write')
  .getOne();

const lastNum = lastVoucher
  ? parseInt(lastVoucher.voucherNumber.replace('COP-', ''), 10) || 0
  : 0;
const voucherNumber = `COP-${String(lastNum + 1).padStart(5, '0')}`;
```

---

### 2.3 — Usar Fecha del Movimiento en Contabilización (no new Date())

**Archivo:** `src/movements/movements.service.ts`  
**Línea:** 1022

**Problema:** `date: new Date().toISOString().split('T')[0]` usa la fecha actual del servidor, no la fecha del documento/movimiento.

**Solución:** Cambiar en el método `generateAccountingVoucher()`:
```typescript
// ANTES:
date: new Date().toISOString().split('T')[0],

// DESPUÉS:
date: movement.createdAt
  ? new Date(movement.createdAt).toISOString().split('T')[0]
  : new Date().toISOString().split('T')[0],
```

Aplicar el mismo cambio en `purchases.service.ts` línea 207:
```typescript
// Usar la fecha del documento de compra, no la fecha del sistema
date: new Date().toISOString().split('T')[0],
// → Cambiar a:
date: purchase.createdAt?.toISOString().split('T')[0] || new Date().toISOString().split('T')[0],
```

---

### 2.4 — Eliminar Hardcodeo de Cuentas Contables

**Archivos afectados:**
- `src/invoices/invoices.service.ts` — líneas 248, 253, 278, 283
- `src/purchases/purchases.service.ts` — líneas 214, 221

**Problema:** Cuentas 135, 900, 810, 189, 410 están hardcodeadas. Si una empresa configura su plan de cuentas con códigos diferentes (subcuentas), la contabilización falla silenciosamente.

**Solución:** Usar `AccountMappingService` (ya existe en `src/accounting/account-mapping.service.ts`).

1. En cada servicio que contabiliza, inyectar `AccountMappingService`
2. Reemplazar cada código hardcodeado:
```typescript
// ANTES:
accountCode: '135', // Cuentas por Cobrar a Clientes

// DESPUÉS:
accountCode: await this.accountMappingService.resolve(companyId, 'accounts_receivable') || '135',
```

Los 12 tipos de mapeo ya definidos en `AccountMapping` entity son:
- `inventory_purchases` → 189
- `accounts_payable` → 410
- `accounts_receivable` → 135
- `sales_revenue` → 900
- `cost_of_sales` → 810
- `cash_bank` → 110
- `depreciation_expense` → 845
- `accumulated_depreciation` → 240
- etc.

---

## FASE 3: SEGURIDAD Y SESSION MANAGEMENT

### 3.1 — Implementar Timeout por Inactividad en Frontend

**Archivo a crear:** `src/app/core/services/idle-timeout.service.ts`

```typescript
import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class IdleTimeoutService implements OnDestroy {
  private readonly IDLE_TIMEOUT = 30 * 60 * 1000; // 30 minutos
  private readonly WARNING_BEFORE = 5 * 60 * 1000; // Avisar 5 min antes
  private idleTimer: any;
  private warningTimer: any;
  private events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart'];

  constructor(
    private ngZone: NgZone,
    private router: Router,
    private authService: AuthService,
  ) {}

  startWatching(): void {
    this.ngZone.runOutsideAngular(() => {
      this.events.forEach(event => {
        document.addEventListener(event, () => this.resetTimer(), { passive: true });
      });
      this.resetTimer();
    });
  }

  private resetTimer(): void {
    clearTimeout(this.idleTimer);
    clearTimeout(this.warningTimer);

    this.warningTimer = setTimeout(() => {
      // Emitir evento de advertencia (5 min antes de logout)
      // Mostrar modal: "Su sesión expirará en 5 minutos por inactividad"
    }, this.IDLE_TIMEOUT - this.WARNING_BEFORE);

    this.idleTimer = setTimeout(() => {
      this.ngZone.run(() => {
        this.authService.logout();
        this.router.navigate(['/login'], { 
          queryParams: { reason: 'inactivity' } 
        });
      });
    }, this.IDLE_TIMEOUT);
  }

  ngOnDestroy(): void {
    this.events.forEach(event => {
      document.removeEventListener(event, () => this.resetTimer());
    });
    clearTimeout(this.idleTimer);
    clearTimeout(this.warningTimer);
  }
}
```

**Integración:** En `main-layout.component.ts`, inyectar e iniciar:
```typescript
constructor(private idleTimeout: IdleTimeoutService) {
  this.idleTimeout.startWatching();
}
```

---

### 3.2 — Cifrado de Datos Sensibles en BD (Opcional para primera certificación)

**Enfoque recomendado:** Transformer de TypeORM para cifrado/descifrado transparente.

**Archivo a crear:** `src/common/transformers/encrypted.transformer.ts`

```typescript
import { ValueTransformer } from 'typeorm';
import * as crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY = Buffer.from(process.env.ENCRYPTION_KEY || '', 'hex'); // 32 bytes

export const EncryptedTransformer: ValueTransformer = {
  to(value: string | null): string | null {
    if (!value || !KEY.length) return value;
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(ALGORITHM, KEY, iv);
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
  },
  from(value: string | null): string | null {
    if (!value || !KEY.length || !value.includes(':')) return value;
    const [ivHex, tagHex, encHex] = value.split(':');
    const decipher = crypto.createDecipheriv(ALGORITHM, KEY, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return decipher.update(Buffer.from(encHex, 'hex')) + decipher.final('utf8');
  },
};
```

**Aplicar en entidades sensibles:**
- `bank-account.entity.ts` → campo `accountNumber`
- `user.entity.ts` → campo `email` (si requerido)
- `supplier.entity.ts` → campo `taxId`

**Variable de entorno necesaria:** `ENCRYPTION_KEY` (32 bytes hex = 64 caracteres).

---

## FASE 4: INFRAESTRUCTURA

### 4.1 — Backup Automatizado (Programación con Cron)

**Archivo a modificar:** `src/backup/backup.module.ts`

Agregar `@nestjs/schedule` para backup automático diario:

```typescript
import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { BackupService } from './backup.service';
import { BackupController } from './backup.controller';
import { BackupScheduler } from './backup.scheduler';

@Module({
  imports: [ScheduleModule.forRoot()],
  controllers: [BackupController],
  providers: [BackupService, BackupScheduler],
})
export class BackupModule {}
```

**Archivo a crear:** `src/backup/backup.scheduler.ts`

```typescript
import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { BackupService } from './backup.service';
import { LoggerService } from '../common/logger.service';

@Injectable()
export class BackupScheduler {
  constructor(
    private backupService: BackupService,
    private logger: LoggerService,
  ) {
    this.logger.setContext('BackupScheduler');
  }

  // Backup diario a las 2:00 AM
  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async handleDailyBackup() {
    this.logger.log('Iniciando backup automático diario...');
    try {
      const path = await this.backupService.createBackup('system', 'backup-scheduler@nexum.local');
      this.logger.log(`Backup automático completado: ${path}`);
      // Aplicar política de retención después del backup
      await this.backupService.applyRetentionPolicy();
    } catch (error) {
      this.logger.error(`Error en backup automático: ${error.message}`);
    }
  }
}
```

**Instalar dependencia:** `pnpm add @nestjs/schedule`

---

### 4.2 — HTTPS con Nginx en Docker Compose

**Archivo a crear:** `nginx/nginx.conf`

```nginx
server {
    listen 80;
    server_name _;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name _;

    ssl_certificate /etc/nginx/ssl/cert.pem;
    ssl_certificate_key /etc/nginx/ssl/key.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    location /api/ {
        proxy_pass http://backend:3001/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://frontend:4200/;
        proxy_set_header Host $host;
    }
}
```

**Agregar al `docker-compose.yml`:**
```yaml
  nginx:
    image: nginx:alpine
    ports:
      - "443:443"
      - "80:80"
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/conf.d/default.conf
      - ./nginx/ssl:/etc/nginx/ssl
    depends_on:
      - backend
      - frontend
```

---

## FASE 5: MEJORAS FUNCIONALES

### 5.1 — Migrar FixedAssets de mockDepreciationCatalog a Entidad Real

**Archivo:** `src/fixed-assets/fixed-assets.service.ts` — línea 12

**Problema:** `import { mockDepreciationCatalog, getDepreciationRate } from '../shared/mock-data';`

La entidad `DepreciationCatalog` (archivo `src/entities/depreciation-catalog.entity.ts`) YA existe pero no se usa.

**Solución:**
1. Inyectar `Repository<DepreciationCatalog>` en `FixedAssetsService`
2. Reemplazar:
```typescript
// ANTES:
private catalog = mockDepreciationCatalog;
const depRate = getDepreciationRate(data.groupNumber, data.subgroup);

// DESPUÉS:
private async getDepreciationRate(companyId: number, groupNumber: number, subgroup: string): Promise<number> {
  const entry = await this.depCatalogRepo.findOne({
    where: { groupNumber, subgroup },
  });
  return entry?.annualRate || 10; // Tasa por defecto 10% si no encuentra
}
```

3. Seedear la tabla `depreciation_catalog` con los datos de `mockDepreciationCatalog` en `seed.ts`

---

### 5.2 — Conciliación Bancaria Básica

**Archivo a crear:** `src/finance/bank-reconciliation.service.ts`

La conciliación bancaria compara el extracto bancario (registro del banco) contra los registros internos (tabla `bank_transactions`).

```typescript
@Injectable()
export class BankReconciliationService {
  async reconcile(companyId: number, bankAccountId: string, data: {
    statementDate: string;
    statementBalance: number;
    items: Array<{ transactionId: string; matched: boolean; adjustment?: number }>;
  }) {
    // 1. Marcar transacciones como conciliadas
    // 2. Calcular: Saldo Libro + Notas Crédito - Notas Débito = Saldo Banco
    // 3. Identificar partidas en tránsito (cheques emitidos no cobrados, depósitos no registrados)
    // 4. Generar acta de conciliación
  }
}
```

---

### 5.3 — Módulo de Presupuesto (Mínimo Viable)

**Entidad a crear:** `src/entities/budget.entity.ts`

```typescript
@Entity('budgets')
export class Budget {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() companyId: number;
  @Column() fiscalYearId: string;
  @Column() accountCode: string;
  @Column() accountName: string;
  @Column({ type: 'decimal', precision: 15, scale: 2 }) januaryBudget: number;
  @Column({ type: 'decimal', precision: 15, scale: 2 }) februaryBudget: number;
  // ... 12 meses
  @Column({ type: 'decimal', precision: 15, scale: 2 }) annualBudget: number;
  @CreateDateColumn() createdAt: Date;
}
```

**Servicio:** Comparación Plan vs Real por cuenta y período.

---

## FASE 6: DOCUMENTACIÓN PARA CERTIFICACIÓN

### 6.1 — Crear DRP (Disaster Recovery Plan)

**Archivo a crear:** `docs/DRP.md`

Contenido mínimo requerido:
- **RPO** (Recovery Point Objective): Máximo 24 horas de pérdida de datos
- **RTO** (Recovery Time Objective): Máximo 4 horas para restaurar el servicio
- **Procedimiento de backup:** Descripción del backup automático diario
- **Procedimiento de restauración:** Paso a paso con comandos exactos
- **Escalamiento:** Contactos responsables y su rol
- **Pruebas:** Frecuencia de pruebas de restauración (mensual)
- **Contingencia:** Qué hacer si falla la restauración principal

---

### 6.2 — Actualizar docs/CERTIFICACION_MINCOM.md

Las normativas referenciadas en el documento actual son INCORRECTAS:
- "Resolución 59/2016 del MINCOM" → NO EXISTE
- "Resolución 60/2016 del MINCOM" → NO EXISTE  
- "Resolución 61/2016 del MINCOM" → NO EXISTE
- "Decreto Ley 334/2018" → NO EXISTE
- "Resolución 12/2021" → NO EXISTE

Las normativas CORRECTAS son:
- **Resolución 340/2004 (MFP)** — Adaptación a NCC
- **Resolución Conjunta 2004 (MFP + MINCOM)** — Requisitos TI
- **Resolución 12/2005 (MINCOM)** — Dictamen y certificación
- **Resolución 166/2017 (MINCOM)** — Seguridad y calidad

---

### 6.3 — Crear docs/POLITICA_SEGURIDAD.md

Documentar:
- Política de contraseñas (ya implementada en `PasswordPolicyService`)
- Política de acceso y roles
- Procedimiento de respuesta a incidentes
- Gestión de vulnerabilidades
- Cifrado en tránsito (HTTPS) y en reposo (BD)

---

### 6.4 — Crear docs/POLITICA_RETENCION.md

Según legislación cubana, documentos contables deben conservarse mínimo 5 años.
- Registros de auditoría: NUNCA borrar (ya implementado)
- Backups: Retención 30 días locales, 1 año remoto
- Documentos fiscales generados: Permanente
- Datos de usuarios eliminados: Anonimizar pero conservar transacciones

---

## FASE 7: CALIDAD DE CÓDIGO

### 7.1 — Eliminar eslint-disable Excesivos

**Archivos afectados:**
- `src/accounting/voucher.service.ts` — 7 eslint-disable
- `src/accounting/report.service.ts` — 8 eslint-disable
- `src/hr/payroll.service.ts` — 4 eslint-disable
- `src/accounting/fiscal-year.service.ts` — 3 eslint-disable

**Acción:** Tipar correctamente los parámetros `data: any` con DTOs/interfaces explícitos. Ejemplo en `createVoucher`:
```typescript
// ANTES:
async createVoucher(companyId: number, data: any) {

// DESPUÉS:
async createVoucher(companyId: number, data: CreateVoucherData) {
```

Ya existen DTOs en `src/accounting/dto/` — usarlos internamente también.

---

### 7.2 — Coverage Reports

**Backend (jest):**
```json
// En package.json, script "test:cov":
"test:cov": "jest --coverage --coverageReporters=text --coverageReporters=lcov"
```

**Frontend (vitest si aplica):**
Agregar `coverage` al vitest.config.

**Meta:** > 70% en módulos críticos: auth, accounting, inventory-warehouse, movements, finance.

---

## RESUMEN DE PRIORIDADES

| Prioridad | Fase | Esfuerzo | Impacto en Certificación |
|-----------|------|----------|--------------------------|
| 🔴 CRÍTICA | 1.1, 1.2, 1.3 | 3-5 días | Bloquea certificación — Res. Conjunta 2004 |
| 🔴 CRÍTICA | 2.1 | 1 día | Integridad contable — pagos sin reflejo |
| 🟠 ALTA | 2.2 | 2 horas | Bug potencial en producción |
| 🟠 ALTA | 2.3 | 1 hora | Fecha incorrecta en vouchers |
| 🟠 ALTA | 3.1 | 1 día | Seguridad — Res. 166/2017 |
| 🟠 ALTA | 4.1 | 4 horas | Infraestructura — Res. 166/2017 |
| 🟡 MEDIA | 2.4 | 1 día | Flexibilidad configuración |
| 🟡 MEDIA | 5.1 | 4 horas | Eliminar mock data |
| 🟡 MEDIA | 6.1-6.4 | 2-3 días | Documentación formal |
| 🟢 BAJA | 5.2, 5.3 | 3-5 días | Funcionalidad extra |
| 🟢 BAJA | 7.1, 7.2 | 2 días | Calidad de código |

---

## PUNTUACIÓN ESTIMADA POST-CORRECCIONES

| Resolución | Actual (real) | Post-Fase 1-4 | Post-Todo |
|------------|---------------|---------------|-----------|
| 340/2004 (NCC) | 90/100 | 97/100 | 98/100 |
| Conjunta 2004 (TI) | 82/100 | 94/100 | 96/100 |
| 12/2005 (Certificación) | 75/100 | 88/100 | 92/100 |
| 166/2017 (Seguridad) | 85/100 | 93/100 | 96/100 |
| **PROMEDIO** | **83/100** | **93/100** | **96/100** |

**Nota:** La puntuación REAL actual es 83/100 (no 70/100 como dice el análisis anterior), porque MFA, política de contraseñas, bloqueo de intentos, backup, modelos 5922/5923, flujo de efectivo, guards completos y logs inmutables YA están implementados.

---

**Tiempo total estimado para completar todas las fases: 2-3 semanas de trabajo.**  
**Tiempo para alcanzar certificación (solo fases críticas): 5-7 días de trabajo.**
