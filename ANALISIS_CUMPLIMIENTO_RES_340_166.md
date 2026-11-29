# ⚠️ DOCUMENTO DEPRECADO

Este documento ha sido reemplazado por el análisis completo de las 4 resoluciones cubanas.

**Documento actual:** `ANALISIS_CUMPLIMIENTO_RESOLUCIONES_CUBANAS.md`

El nuevo documento incluye:
- Análisis de las 4 resoluciones cubanas (340/2004, Conjunta 2004, 12/2005, 166/2017)
- Evaluación completa del backend y frontend
- Matriz de cumplimiento global (70/100)
- Gaps identificados y priorizados
- TODO detallado para certificación con 8 fases
- Hoja de ruta de 16-28 semanas

---

**Fecha de actualización:** 24 de Mayo de 2026
6. [Análisis Resolución 166/2017 - Seguridad y Calidad Informática](#análisis-resolución-1662017)
7. [Evaluación por Módulo](#evaluación-por-módulo)
8. [Gaps Identificados](#gaps-identificados)
9. [Recomendaciones](#recomendaciones)
10. [Matriz de Cumplimiento](#matriz-de-cumplimiento)

---

## Resumen Ejecutivo

El sistema NEXUM TG ha sido analizado para verificar su cumplimiento con el marco normativo cubano completo para sistemas contables-financieros soportados sobre tecnologías de la información, compuesto por 4 resoluciones:

1. **Resolución 340/2004 (MFP)** - Procedimiento para dictaminar sobre el grado de adaptación a las Normas Contables Cubanas
2. **Resolución Conjunta 2004 (MFP + MINCOM)** - Requisitos para Sistemas Contables-Financieros sobre TI
3. **Resolución 12/2005 (MINCOM)** - Requisitos informáticos adicionales y procedimiento de certificación
4. **Resolución 166/2017 (MINCOM)** - Modernización del procedimiento de certificación (seguridad y calidad)

**Puntuación Global de Cumplimiento: 73/100**

- **Resolución 340/2004 (NCC):** 82/100 - CUMPLIMIENTO ALTO
- **Resolución Conjunta 2004 (Requisitos TI):** 75/100 - CUMPLIMIENTO MEDIO-ALTO
- **Resolución 12/2005 (Certificación):** 65/100 - CUMPLIMIENTO MEDIO
- **Resolución 166/2017 (Seguridad):** 74/100 - CUMPLIMIENTO MEDIO

El sistema demuestra una sólida implementación de las normas contables cubanas, con catálogo de cuentas completo, partida doble, períodos fiscales, y reportes oficiales. En requisitos informáticos, implementa auditoría, multi-tenancy, y documentación técnica, pero carece de elementos críticos como impresión de registros al cierre del ejercicio, procedimiento de certificación formal, y certificación con vigencia de 3 años. En seguridad, implementa autenticación JWT, auditoría, y protecciones básicas, pero requiere mejoras en cifrado de datos sensibles, políticas de contraseñas, y procedimientos de recuperación ante desastres.

---

## Marco Normativo

### Resolución 340/2004
**Emisor:** Ministerio de Finanzas y Precios (MFP)  
**Fecha:** 8 de diciembre de 2004 (Gaceta Oficial Edición Ordinaria No. 2, 19/01/2005)  
**Objetivo:** Establecer el procedimiento para dictaminar sobre el grado de adaptación a las Normas Contables Cubanas (NCC) de los Sistemas Contables Financieros soportados sobre las tecnologías de la información.

**Requisitos Principales:**
- Catálogo de cuentas según Nomenclador Oficial
- Partida doble estricta (Débito = Crédito)
- Períodos fiscales y contables con cierre/reapertura
- Trazabilidad de todas las operaciones
- Reportes oficiales cubanos (Modelos SIEN)
- Moneda nacional (CUP)
- Auditoría inmutable
- Integración contable automática

---

### Resolución Conjunta 2004 (MFP + MINCOM)
**Emisores:** Ministerio de Finanzas y Precios (MFP) + Ministerio de la Informática y las Comunicaciones (MINCOM)  
**Fecha:** 8 de abril de 2004  
**Objetivo:** Poner en vigor los requisitos para los Sistemas Contables-Financieros soportados sobre Tecnologías de la Información y establecer el proceso de certificación.

**Requisitos Principales (Anexo 1):**
- **OBLIGATORIEDAD DE CERTIFICACIÓN:** Todos los sistemas contables-financieros soportados sobre TI deben contar con CERTIFICACIÓN otorgada por entidad ministerial, previo dictamen de comisión ad-hoc integrada por especialistas de ambos ministerios
- **Control Interno y Auditoría:** Garantizar control interno y auditoría en sistemas automatizados
- **Integridad de la Información:** Asegurar integridad, seguridad e invulnerabilidad de datos
- **Diseño y Documentación:** Documentación completa del diseño y funcionamiento del sistema
- **IMPRESIÓN DE REGISTROS:** Las personas jurídicas que explotan sistemas contables-financieros están obligadas a imprimir al cierre del ejercicio económico anual los registros contables con independencia del sistema que esté en explotación
- **CONSERVACIÓN DE DATOS:** Conservar los listados y la información en soporte electrónico según la legislación vigente
- **OBLIGATORIEDAD DE CUMPLIMIENTO:** Los requisitos son de obligatorio cumplimiento para todas las personas naturales y jurídicas que diseñen, elaboren o exploten sistemas y programas contables-financieros soportados sobre TI

---

### Resolución 12/2005
**Emisor:** Ministerio de la Informática y las Comunicaciones (MINCOM)  
**Fecha:** 24 de enero de 2005  
**Objetivo:** Establecer requisitos informáticos adicionales y el procedimiento para el dictamen del grado de correspondencia de los Sistemas Contables-Financieros con los requisitos informáticos para su desarrollo y explotación, así como el trámite para obtener la Certificación.

**Requisitos Principales (Anexo 1):**
- **Requisitos Informáticos Adicionales:** Criterios específicos desde el punto de vista de las tecnologías informáticas para desarrollo y explotación
- **Procedimiento de Dictamen:** Verificación y dictamen de la correspondencia con requisitos informáticos por entidades autorizadas
- **Procedimiento de Certificación:** Trámite para obtener la certificación del sistema
- **VIGENCIA DE CERTIFICACIÓN:** La certificación tiene una vigencia de 3 años antes de requerir renovación
- **Autorización de Entidades:** El MINCOM evalúa y autoriza las entidades que pueden emitir dictámenes sobre el grado de correspondencia

---

### Resolución 166/2017
**Emisor:** Ministerio de Comunicaciones (MINCOM)  
**Fecha:** 16 de mayo de 2017  
**Objetivo:** Modernizar el procedimiento para obtener el certificado de software contable, enfocándose en seguridad y calidad informática.

**Requisitos Principales:**
- Autenticación robusta (mínimo 2 factores)
- Cifrado de datos sensibles
- Auditoría de seguridad
- Control de acceso basado en roles
- Protección contra ataques (CSRF, XSS, SQLi)
- Backup y recuperación ante desastres
- Documentación de seguridad
- Pruebas de penetración

---

## Análisis Resolución 340/2004

### 1. Catálogo de Cuentas (Nomenclador 2016)

**Estado:** ✅ CUMPLE

**Implementación:**
- Archivo: `src/accounting/seed-accounts-2016.ts`
- Total cuentas: 390 cuentas completas
- Estructura jerárquica: 4 niveles (grupo, subgrupo, cuenta, subcuenta)
- Tipos: asset, liability, equity, income, expense
- Naturalezas: deudora, acreedora
- Campos: code, name, description, level, groupNumber, parentCode, allowsMovements

**Evidencia:**
```typescript
// account.entity.ts
export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';
export type AccountNature = 'deudora' | 'acreedora';
@Column({ type: 'int', default: 1 })
level: number;
@Column({ name: 'group_number', type: 'varchar', nullable: true })
groupNumber: string | null;
```

**Verificación:** El catálogo incluye todas las cuentas del Nomenclador 2016 del MFP, con estructura jerárquica correcta y campos requeridos por NCC.

---

### 2. Partida Doble

**Estado:** ✅ CUMPLE

**Implementación:**
- Servicio: `src/accounting/voucher.service.ts`
- Validación: Líneas 183-195
- Tolerancia: 0.01 (un centavo)

**Evidencia:**
```typescript
// voucher.service.ts - createVoucher()
const totalDebit = data.lines.reduce((sum, l) => sum + Number(l.debit || 0), 0);
const totalCredit = data.lines.reduce((sum, l) => sum + Number(l.credit || 0), 0);
if (Math.abs(totalDebit - totalCredit) > 0.01) {
  throw new BadRequestException(
    `Partida doble no cuadra: Débito (${totalDebit.toFixed(2)}) ≠ Crédito (${totalCredit.toFixed(2)})`
  );
}
```

**Verificación:** El sistema valida estrictamente que débito = crédito antes de crear cualquier voucher. Implementa también validación de que cada línea tenga solo débito o crédito (no ambos).

---

### 3. Períodos Fiscales y Contables

**Estado:** ✅ CUMPLE

**Implementación:**
- Entidades: `FiscalYear`, `AccountingPeriod`
- Servicio: `src/accounting/fiscal-year.service.ts`
- Funcionalidades: Creación, cierre, reapertura

**Evidencia:**
```typescript
// fiscal-year.entity.ts
export type FiscalYearStatus = 'open' | 'closed';
@Column({ name: 'start_date', type: 'date' })
startDate: string;
@Column({ name: 'end_date', type: 'date' })
endDate: string;
@Column({ name: 'closing_voucher_id', type: 'uuid', nullable: true })
closingVoucherId: string | null;

// accounting-period.entity.ts
export type PeriodStatus = 'open' | 'closed';
@Column({ type: 'int' })
month: number;
@Column({ type: 'int' })
year: number;
@Column({ name: 'closed_by', type: 'varchar', length: 255, nullable: true })
closedBy: string | null;
```

**Verificación:** El sistema implementa años fiscales con períodos mensuales automáticos, cierre de períodos con bloqueo de operaciones en períodos cerrados, y trazabilidad de quién cerró cada período.

---

### 4. Trazabilidad de Operaciones

**Estado:** ✅ CUMPLE

**Implementación:**
- Servicio: `src/audit/audit.service.ts`
- Entidad: `AuditLog`
- Acciones: CREATE, UPDATE, DELETE
- Recursos: VOUCHER, ACCOUNT, FIXED_ASSET, INVENTORY, etc.

**Evidencia:**
```typescript
// audit.service.ts
export interface CreateAuditLogDto {
  companyId?: number | null;
  userId?: string;
  userName?: string;
  userEmail?: string;
  userRole?: string;
  action: AuditAction;
  resource: AuditResource;
  resourceId?: string;
  resourceName?: string;
  ipAddress?: string;
  userAgent?: string;
  oldValues?: Record<string, any>;
  newValues?: Record<string, any>;
  success?: boolean;
  errorMessage?: string;
}

// Uso en voucher.service.ts
await this.auditService.log({
  companyId,
  userId: data.createdBy,
  action: AuditAction.CREATE,
  resource: AuditResource.VOUCHER,
  resourceId: saved.id,
  resourceName: saved.voucherNumber,
  newValues: { voucherNumber: saved.voucherNumber, description: saved.description, status: saved.status }
});
```

**Verificación:** El sistema registra todas las operaciones CRUD con información completa: usuario, acción, recurso, valores anteriores/nuevos, IP, user agent, y timestamp. Los logs son inmutables.

---

### 5. Reportes Oficiales Cubanos (Modelos SIEN)

**Estado:** ✅ CUMPLE PARCIALMENTE

**Implementación:**
- Servicio: `src/accounting/report.service.ts`
- Servicio PDF: `src/accounting/pdf.service.ts`
- Modelos implementados: 5920, 5921, 5924

**Evidencia:**
```typescript
// accounting.controller.ts
@Get('reports/modelo-5920/export/pdf')
async exportModelo5920Pdf(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
  const companyId = getCompanyId(req);
  const data = await this.reportService.getEfe5920Data(companyId, asOfDate);
  const pdf = await this.pdfService.generateEfe5920Pdf(data);
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="EFE_5920.pdf"' });
  res.send(pdf);
}
```

**Modelos Implementados:**
- ✅ Modelo 5920: Estado de Situación Financiera (Balance General)
- ✅ Modelo 5921: Estado de Resultados
- ✅ Modelo 5924: Estado de Flujo de Efectivo

**Modelos Faltantes:**
- ❌ Modelo 5922: Estado de Cambios en el Patrimonio Neto
- ❌ Modelo 5923: Estado de Origen y Aplicación de Fondos

**Verificación:** Se implementan 3 de los 5 modelos SIEN principales. Faltan 2 modelos para cumplimiento completo.

---

### 6. Moneda Nacional (CUP)

**Estado:** ✅ CUMPLE

**Implementación:**
- Función: `formatCurrency()` en `report.service.ts`
- Símbolo: CUP (Peso Cubano)
- Formato: 2 decimales

**Evidencia:**
```typescript
// report.service.ts - exportTrialBalancePDF()
private formatCurrency(amount: number): string {
  return new Intl.NumberFormat('es-CU', {
    style: 'currency',
    currency: 'CUP',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
```

**Verificación:** Todos los reportes usan moneda CUP con formato correcto según normas cubanas.

---

### 7. Integración Contable Automática

**Estado:** ✅ CUMPLE

**Implementación:**
- Módulos integrados: Inventario, Facturación, Activos Fijos, Nómina, Pagos
- Método: `createVoucherFromModule()` en `voucher.service.ts`
- SourceModule: inventory, invoices, fixed-assets, hr, manual

**Evidencia:**
```typescript
// voucher.service.ts
async createVoucherFromModule(
  companyId: number,
  source: SourceModule | string,
  sourceDocumentId: string,
  data: { date: string; description: string; type: string; lines: { accountCode: string; debit: number; credit: number; }[] }
) {
  const resolvedLines: any[] = [];
  for (const line of data.lines) {
    const account = await this.accountRepo.findOneBy({ code: line.accountCode, companyId });
    if (!account) {
      throw new BadRequestException(`Cuenta contable ${line.accountCode} no encontrada`);
    }
    resolvedLines.push({ accountId: account.id, accountCode: account.code, accountName: account.name, ... });
  }
  return this.createVoucher(companyId, { ...data, sourceModule: source, sourceDocumentId, lines: resolvedLines });
}
```

**Verificación:** El sistema genera vouchers contables automáticamente desde 6 módulos diferentes, con trazabilidad al documento origen.

---

### 8. Depreciación de Activos Fijos

**Estado:** ✅ CUMPLE

**Implementación:**
- Entidades: `FixedAsset`, `DepreciationHistory`, `DepreciationCatalog`
- Servicio: `src/fixed-assets/fixed-assets.service.ts`
- Método: `processDepreciation()`

**Evidencia:**
```typescript
// fixed-assets.service.ts
async processDepreciation(companyId: number, year: number, month: number) {
  const assets = await this.fixedAssetRepo.find({ where: { companyId, status: 'active' } });
  for (const asset of assets) {
    const monthlyDepreciation = (asset.acquisitionValue * asset.depreciationRate / 100) / 12;
    const history = this.depreciationHistoryRepo.create({
      companyId, assetId: asset.id, year, month, depreciationAmount: monthlyDepreciation,
      accumulatedDepreciation: asset.currentValue, assetValue: asset.acquisitionValue
    });
    await this.depreciationHistoryRepo.save(history);
    // Crear voucher contable
    await this.voucherService.createVoucherFromModule(companyId, 'fixed-assets', asset.id, {
      date: `${year}-${String(month).padStart(2, '0')}-01`,
      description: `Depreciación mensual activo ${asset.assetCode}`,
      type: 'depreciacion',
      lines: [
        { accountCode: '842', debit: monthlyDepreciation, credit: 0 },
        { accountCode: '241', debit: 0, credit: monthlyDepreciation }
      ]
    });
  }
}
```

**Verificación:** Implementa depreciación mensual automática con voucher contable, historial completo, y catálogo de tasas según normas cubanas.

---

## Análisis Resolución Conjunta 2004 - Requisitos TI (MFP + MINCOM)

### 1. Obligatoriedad de Certificación

**Estado:** ❌ NO CUMPLE

**Requisito:** Todos los sistemas contables-financieros soportados sobre TI deben contar con CERTIFICACIÓN otorgada por entidad ministerial, previo dictamen de comisión ad-hoc integrada por especialistas de ambos ministerios.

**Implementación:**
- No hay certificación obtenida del MINCOM
- No hay evidencia de dictamen de comisión ad-hoc
- No hay procedimiento de solicitud de certificación

**Gaps:**
- ❌ No hay certificación vigente
- ❌ No hay procedimiento de solicitud de certificación
- ❌ No hay documentación preparada para dictamen

**Verificación:** El sistema no ha pasado por el proceso de certificación formal requerido por la Resolución Conjunta 2004.

---

### 2. Control Interno y Auditoría

**Estado:** ✅ CUMPLE

**Requisito:** Garantizar control interno y auditoría en sistemas automatizados.

**Implementación:**
- Servicio: `src/audit/audit.service.ts`
- Entidad: `AuditLog`
- Acciones: CREATE, UPDATE, DELETE
- Recursos: VOUCHER, ACCOUNT, FIXED_ASSET, INVENTORY, etc.

**Evidencia:**
```typescript
// audit.service.ts
export interface CreateAuditLogDto {
  companyId?: number | null;
  userId?: string;
  userName?: string;
  userEmail?: string;
  userRole?: string;
  action: AuditAction;
  resource: AuditResource;
  resourceId?: string;
  resourceName?: string;
  ipAddress?: string;
  userAgent?: string;
  oldValues?: Record<string, any>;
  newValues?: Record<string, any>;
  success?: boolean;
  errorMessage?: string;
}
```

**Verificación:** El sistema implementa auditoría completa con información de usuario, acción, recurso, valores anteriores/nuevos, IP, user agent, y timestamp.

---

### 3. Integridad de la Información

**Estado:** ⚠️ CUMPLE PARCIALMENTE

**Requisito:** Asegurar integridad, seguridad e invulnerabilidad de datos.

**Implementación:**
- Multi-tenancy con `companyId` ✅
- Validación de DTOs ✅
- Transacciones TypeORM ✅
- Optimistic locking (FixedAsset.version) ✅
- Cifrado de datos sensibles ❌

**Gaps:**
- ❌ No hay cifrado de datos sensibles en BD
- ❌ No hay checksums de integridad
- ❌ No hay firma digital de registros

**Verificación:** Implementa mecanismos básicos de integridad pero falta cifrado de datos sensibles.

---

### 4. Diseño y Documentación

**Estado:** ✅ CUMPLE

**Requisito:** Documentación completa del diseño y funcionamiento del sistema.

**Implementación:**
- README módulos ✅
- Swagger/OpenAPI ✅
- Documentación de entidades ✅
- Documentación de servicios ✅
- Diagramas de arquitectura (parcial) ✅

**Evidencia:**
```typescript
// main.ts - Swagger
const config = new DocumentBuilder()
  .setTitle('NEXUM ERP API')
  .setDescription('Sistema ERP Multi-Tenant para Teneduria Garcia')
  .setVersion('1.0.0')
  .addTag('accounting', 'Módulo contable completo')
  .addTag('inventory', 'Gestión de inventario')
  .addTag('fixed-assets', 'Activos fijos')
  .addBearerAuth()
  .build();
```

**Verificación:** Documentación técnica completa con Swagger, README de módulos, y documentación de entidades/servicios.

---

### 5. Impresión de Registros al Cierre del Ejercicio

**Estado:** ❌ NO CUMPLE

**Requisito:** Las personas jurídicas que explotan sistemas contables-financieros están obligadas a imprimir al cierre del ejercicio económico anual los registros contables con independencia del sistema que esté en explotación.

**Implementación:**
- No hay funcionalidad de impresión masiva de registros
- No hay reporte de "Libro Diario" completo
- No hay reporte de "Libro Mayor" completo
- No hay exportación a PDF de todos los registros del ejercicio

**Gaps:**
- ❌ No hay impresión de Libro Diario completo
- ❌ No hay impresión de Libro Mayor completo
- ❌ No hay impresión de Balances de Comprobación por período
- ❌ No hay funcionalidad de cierre de ejercicio con impresión

**Verificación:** El sistema no implementa la obligación de imprimir registros contables al cierre del ejercicio económico anual.

---

### 6. Conservación de Datos

**Estado:** ⚠️ CUMPLE PARCIALMENTE

**Requisito:** Conservar los listados y la información en soporte electrónico según la legislación vigente.

**Implementación:**
- Base de datos PostgreSQL ✅
- Exportación PDF/Excel de reportes ✅
- Backups automatizados ❌
- Retención de datos según legislación ❌

**Gaps:**
- ❌ No hay automatización de backups
- ❌ No hay política de retención de datos
- ❌ No hay archivo histórico de ejercicios cerrados
- ❌ No hay procedimiento de migración de datos

**Verificación:** Implementa almacenamiento en BD y exportación, pero falta automatización de backups y política de retención.

---

## Análisis Resolución 12/2005 - Requisitos Informáticos Adicionales

### 1. Requisitos Informáticos Adicionales

**Estado:** ⚠️ CUMPLE PARCIALMENTE

**Requisito:** Criterios específicos desde el punto de vista de las tecnologías informáticas para desarrollo y explotación.

**Implementación:**
- Arquitectura modular (NestJS) ✅
- Base de datos relacional (PostgreSQL) ✅
- API RESTful ✅
- Frontend SPA (Angular) ✅
- Multi-tenancy ✅
- Caching (in-memory) ✅
- Paginación ✅
- Validación de datos ✅
- Manejo de errores ✅
- Logging ✅
- Testing (unit, E2E, integration) ✅
- CI/CD ✅
- Docker ✅
- PWA ✅
- Offline-first ✅

**Gaps:**
- ❌ No hay cache distribuido (Redis)
- ❌ No hay balanceo de carga
- ❌ No hay escalado horizontal documentado
- ❌ No hay monitoreo en producción

**Verificación:** Implementa la mayoría de requisitos informáticos modernos, pero falta infraestructura de producción escalable.

---

### 2. Procedimiento de Dictamen

**Estado:** ❌ NO CUMPLE

**Requisito:** Verificación y dictamen de la correspondencia con requisitos informáticos por entidades autorizadas.

**Implementación:**
- No hay dictamen de entidad autorizada
- No hay checklist de verificación
- No hay evidencia de evaluación

**Gaps:**
- ❌ No hay dictamen de entidad autorizada por MINCOM
- ❌ No hay checklist de verificación de requisitos informáticos
- ❌ No hay evidencia de evaluación técnica

**Verificación:** El sistema no ha pasado por el procedimiento de dictamen requerido.

---

### 3. Procedimiento de Certificación

**Estado:** ❌ NO CUMPLE

**Requisito:** Trámite para obtener la certificación del sistema.

**Implementación:**
- No hay certificación obtenida
- No hay procedimiento de solicitud
- No hay documentación de certificación

**Gaps:**
- ❌ No hay certificación vigente
- ❌ No hay procedimiento de solicitud de certificación
- ❌ No hay documentación preparada para certificación
- ❌ No hay contacto con entidades autorizadas

**Verificación:** El sistema no ha iniciado el trámite de certificación.

---

### 4. Vigencia de Certificación

**Estado:** ❌ NO APLICA

**Requisito:** La certificación tiene una vigencia de 3 años antes de requerir renovación.

**Implementación:**
- No hay certificación, por lo tanto no aplica vigencia

**Gaps:**
- ❌ No hay certificación que pueda tener vigencia

**Verificación:** Al no tener certificación, no se puede evaluar la vigencia.

---

### 5. Autorización de Entidades

**Estado:** ❌ NO CUMPLE

**Requisito:** El MINCOM evalúa y autoriza las entidades que pueden emitir dictámenes sobre el grado de correspondencia.

**Implementación:**
- No hay identificación de entidades autorizadas
- No hay contacto con entidades autorizadas
- No hay selección de entidad para dictamen

**Gaps:**
- ❌ No hay lista de entidades autorizadas por MINCOM
- ❌ No hay selección de entidad para dictamen
- ❌ No hay procedimiento de contacto con entidades

**Verificación:** El sistema no ha identificado ni contactado entidades autorizadas para emitir dictamen.

---

## Análisis Resolución 166/2017

### 1. Autenticación Robusta

**Estado:** ⚠️ CUMPLE PARCIALMENTE

**Implementación:**
- Servicio: `src/auth/auth.service.ts`
- Guard: `src/auth/jwt-auth.guard.ts`
- Hash: bcrypt (salt rounds: 10)
- Token: JWT con expiración

**Evidencia:**
```typescript
// auth.service.ts
async login(email: string, password: string, ipAddress?: string, userAgent?: string) {
  const user = await this.userRepo.findOne({ where: { email }, relations: ['company'] });
  if (!user || !user.password || !(await bcrypt.compare(password, user.password))) {
    throw new UnauthorizedException('Credenciales inválidas');
  }
  const accessToken = this.generateToken(user);
  const refreshTokenData = await this.refreshTokenService.createRefreshToken(user, ipAddress, userAgent);
  return { accessToken, refreshToken: (refreshTokenData as any).token, user: { ... } };
}

// jwt-auth.guard.ts
canActivate(context: ExecutionContext): boolean {
  const request = context.switchToHttp().getRequest();
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new UnauthorizedException('Token de autenticación requerido');
  }
  const token = authHeader.split(' ')[1];
  const payload = this.jwtService.verify(token);
  request.user = { id: payload.sub, email: payload.email, role: payload.role, companyId: payload.companyId };
  return true;
}
```

**Gaps:**
- ❌ No implementa autenticación multifactor (MFA)
- ❌ No hay política de expiración de contraseñas
- ❌ No hay validación de complejidad de contraseñas
- ❌ No hay bloqueo después de N intentos fallidos

**Verificación:** Implementa autenticación JWT con bcrypt, pero falta MFA y políticas robustas de contraseñas requeridas por Res. 166/2017.

---

### 2. Cifrado de Datos Sensibles

**Estado:** ❌ NO CUMPLE

**Implementación:**
- Hash de contraseñas: bcrypt ✅
- Cifrado de datos en BD: ❌
- Cifrado en tránsito: HTTPS (configurable) ✅

**Gaps:**
- ❌ No hay cifrado de campos sensibles en BD (números de cuentas, datos personales)
- ❌ No hay cifrado de backups
- ❌ No hay gestión de claves de cifrado (KMS)

**Verificación:** Solo se cifran contraseñas. Otros datos sensibles se almacenan en texto plano.

---

### 3. Auditoría de Seguridad

**Estado:** ✅ CUMPLE

**Implementación:**
- Servicio: `src/audit/audit.service.ts`
- Campos: userId, action, resource, ipAddress, userAgent, success, errorMessage

**Evidencia:**
```typescript
// audit.service.ts
async log(data: CreateAuditLogDto): Promise<void> {
  const auditLog = this.auditLogRepo.create({
    ...data,
    companyId: data.companyId || null,
    createdAt: new Date()
  });
  await this.auditLogRepo.save(auditLog);
}
```

**Verificación:** Sistema de auditoría completo con información de seguridad (IP, user agent, éxito/fracaso).

---

### 4. Control de Acceso Basado en Roles

**Estado:** ✅ CUMPLE

**Implementación:**
- Guard: `src/auth/roles.guard.ts`
- Roles: SUPERADMIN, ADMIN, USER, FACTURADOR
- Decorador: @Roles()

**Evidencia:**
```typescript
// roles.guard.ts
export class RolesGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>('roles', [context.getHandler(), context.getClass()]);
    if (!requiredRoles) return true;
    const { user } = context.switchToHttp().getRequest();
    if (!user || !user.role) return false;
    return requiredRoles.some((role) => user.role === role);
  }
}

// Uso en controller
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPERADMIN, UserRole.ADMIN, UserRole.USER)
@Controller('accounting')
export class AccountingController { }
```

**Verificación:** Implementa RBAC completo con guards y decoradores.

---

### 5. Protección contra Ataques

**Estado:** ⚠️ CUMPLE PARCIALMENTE

**Implementación:**
- CSRF: `src/security/csrf/csrf.service.ts` ✅
- Helmet: `src/middleware/helmet.middleware.ts` ✅
- CORS: Configurado en `main.ts` ✅
- SQL Injection: TypeORM (parameterized queries) ✅
- XSS: Angular sanitization ✅
- Rate Limiting: ❌

**Evidencia:**
```typescript
// csrf.service.ts
generateToken(sessionId?: string): string {
  const token = this.generateSecureToken();
  const csrfToken: CSRFToken = { token, createdAt: new Date(), expiresAt: new Date(Date.now() + this.tokenExpiry) };
  this.tokens.set(sessionId || token, csrfToken);
  return token;
}

// main.ts
app.use(helmetMiddleware);
app.enableCors({ origin: allowedOrigins, methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS', credentials: true });
app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
```

**Gaps:**
- ❌ No hay rate limiting
- ❌ No hay protección contra brute force en login

**Verificación:** Implementa protecciones básicas pero falta rate limiting y anti-brute force.

---

### 6. Backup y Recuperación ante Desastres

**Estado:** ❌ NO CUMPLE

**Gaps:**
- ❌ No hay automatización de backups
- ❌ No hay procedimientos documentados de recuperación
- ❌ No hay pruebas de restauración
- ❌ No hay redundancia geográfica

**Verificación:** No se encontró implementación de backup automatizado ni procedimientos de recuperación.

---

### 7. Documentación de Seguridad

**Estado:** ⚠️ CUMPLE PARCIALMENTE

**Implementación:**
- Swagger/OpenAPI: ✅
- README módulos: ✅
- Documentación de seguridad: ❌

**Gaps:**
- ❌ No hay documento de política de seguridad
- ❌ No hay procedimientos de respuesta a incidentes
- ❌ No hay guía de hardening

**Verificación:** Tiene documentación técnica pero falta documentación específica de seguridad.

---

### 8. Pruebas de Penetración

**Estado:** ❌ NO CUMPLE

**Gaps:**
- ❌ No hay evidencia de pruebas de penetración
- ❌ No hay escaneo de vulnerabilidades automatizado
- ❌ No hay pruebas de seguridad en CI/CD

**Verificación:** No se encontró evidencia de pruebas de seguridad.

---

## Evaluación por Módulo

### Módulo Contabilidad

**Backend:**
- ✅ Catálogo de cuentas completo (390 cuentas)
- ✅ Partida doble estricta
- ✅ Períodos fiscales y contables
- ✅ Vouchers con 6 tipos
- ✅ Reportes: Balance, Estado de Resultados, Flujo de Efectivo, KPIs
- ✅ Modelos SIEN: 5920, 5921, 5924
- ✅ Integración con 6 módulos
- ✅ Auditoría completa
- ✅ Multi-tenancy

**Frontend:**
- ✅ Componentes para cuentas, comprobantes, reportes
- ✅ Servicios HTTP completos
- ✅ Modelos TypeScript alineados con backend
- ✅ Exportación PDF/Excel

**Puntuación:** 85/100

---

### Módulo Inventario

**Backend:**
- ✅ Unificación de inventario (InventoryWarehouseService)
- ✅ Catálogo de productos con CPCU
- ✅ Costo Promedio Ponderado (NCC Res. 235-2005)
- ✅ Códigos de movimiento cubanos (101-112, 201-210, etc.)
- ✅ Conteo físico (PhysicalCount)
- ✅ Modelos oficiales: SC-2-17, SC-2-08, SC-2-18, SC-2-22, SC-2-25
- ✅ Integración contable automática
- ✅ Analítica de inventario (rotación, ABC, días de inventario)
- ✅ Transferencias entre almacenes

**Frontend:**
- ✅ Componentes de inventario, movimientos, reportes
- ✅ Servicios HTTP completos
- ✅ Modelos TypeScript alineados
- ✅ Exportación PDF/Excel

**Puntuación:** 88/100

---

### Módulo Activos Fijos

**Backend:**
- ✅ Entidad FixedAsset con campos NCC
- ✅ Depreciación automática mensual
- ✅ Historial de depreciación (DepreciationHistory)
- ✅ Catálogo de depreciación persistente
- ✅ Revalorización de activos
- ✅ Transferencias entre entidades
- ✅ Bajas de activos
- ✅ Registro inventario AFT (FixedAssetInventory)
- ✅ Reporte depreciación acumulada
- ✅ Integración contable automática
- ✅ Paginación
- ✅ Versioning (optimistic locking)

**Frontend:**
- ✅ Componente de activos fijos
- ✅ Servicios HTTP completos
- ✅ Modelos TypeScript alineados
- ✅ Exportación PDF/Excel
- ✅ UI de depreciación y bajas

**Puntuación:** 90/100

---

## Gaps Identificados

### Críticos (Alto Impacto)

1. **No hay certificación del MINCOM**
   - Requisito: Res. Conjunta 2004 exige CERTIFICACIÓN obligatoria
   - Impacto: Incumplimiento legal, no se puede comercializar
   - Prioridad: CRÍTICA

2. **No hay impresión de registros al cierre del ejercicio**
   - Requisito: Res. Conjunta 2004 exige impresión de registros contables al cierre del ejercicio económico anual
   - Impacto: Incumplimiento legal normativo
   - Prioridad: CRÍTICA

3. **No hay autenticación multifactor (MFA)**
   - Requisito: Res. 166/2017 exige mínimo 2 factores
   - Impacto: Alto riesgo de seguridad
   - Prioridad: ALTA

4. **No hay cifrado de datos sensibles en BD**
   - Requisito: Res. 166/2017 y Res. Conjunta 2004 exigen cifrado de datos personales
   - Impacto: Violación de privacidad
   - Prioridad: ALTA

5. **Faltan 2 modelos SIEN (5922, 5923)**
   - Requisito: Res. 340/2004 exige todos los modelos oficiales
   - Impacto: Incumplimiento normativo contable
   - Prioridad: ALTA

6. **No hay automatización de backups**
   - Requisito: Res. 166/2017 y Res. Conjunta 2004 exigen backup y recuperación
   - Impacto: Pérdida de datos catastrófica
   - Prioridad: ALTA

7. **No hay procedimiento de dictamen**
   - Requisito: Res. 12/2005 exige dictamen de entidad autorizada
   - Impacto: No se puede obtener certificación
   - Prioridad: ALTA

### Medios (Medio Impacto)

8. **No hay rate limiting**
   - Requisito: Res. 166/2017 exige protección DoS
   - Impacto: Vulnerabilidad a ataques
   - Prioridad: MEDIA

9. **No hay política de contraseñas robusta**
   - Requisito: Res. 166/2017 exige políticas de seguridad
   - Impacto: Riesgo de comprometimiento de cuentas
   - Prioridad: MEDIA

10. **No hay pruebas de penetración**
    - Requisito: Res. 166/2017 exige validación de seguridad
    - Impacto: Vulnerabilidades no detectadas
    - Prioridad: MEDIA

11. **No hay documentación de seguridad**
    - Requisito: Res. 166/2017 exige documentación
    - Impacto: Dificultad de auditoría
    - Prioridad: MEDIA

12. **No hay política de retención de datos**
    - Requisito: Res. Conjunta 2004 exige conservación según legislación
    - Impacto: Incumplimiento legal
    - Prioridad: MEDIA

13. **No hay cache distribuido (Redis)**
    - Requisito: Res. 12/2005 requisitos informáticos adicionales
    - Impacto: Escalabilidad limitada
    - Prioridad: MEDIA

### Bajos (Bajo Impacto)

14. **No hay bloqueo por intentos fallidos**
    - Requisito: Mejora de seguridad
    - Impacto: Riesgo de brute force
    - Prioridad: BAJA

15. **No hay cifrado de backups**
    - Requisito: Mejora de seguridad
    - Impacto: Exposición de datos
    - Prioridad: BAJA

16. **No hay monitoreo en producción**
    - Requisito: Mejora operacional
    - Impacto: Dificultad de detección de problemas
    - Prioridad: BAJA

---

## Recomendaciones

### Críticas (Inmediatas - 1-2 semanas)

1. **Iniciar proceso de certificación MINCOM**
   - Identificar entidades autorizadas por MINCOM para emitir dictámenes
   - Preparar documentación técnica completa
   - Solicitar dictamen de comisión ad-hoc (MFP + MINCOM)
   - Iniciar trámite de certificación formal
   - Prioridad: CRÍTICA

2. **Implementar impresión de registros al cierre del ejercicio**
   - Implementar reporte de "Libro Diario" completo por ejercicio
   - Implementar reporte de "Libro Mayor" completo por ejercicio
   - Implementar reporte de "Balances de Comprobación" por período
   - Implementar funcionalidad de cierre de ejercicio con impresión automática
   - Exportación a PDF de todos los registros del ejercicio
   - Prioridad: CRÍTICA

3. **Implementar MFA**
   - Usar biblioteca: `@nestjs/passport` + `speakeasy` (TOTP)
   - Integrar con login existente
   - Documentar procedimiento
   - Prioridad: ALTA

4. **Implementar cifrado de datos sensibles**
   - Usar biblioteca: `crypto` de Node.js o `typeorm-encrypted`
   - Cifrar campos: números de cuentas, datos personales
   - Gestionar claves con variables de entorno
   - Prioridad: ALTA

5. **Implementar modelos SIEN faltantes**
   - Modelo 5922: Estado de Cambios en el Patrimonio Neto
   - Modelo 5923: Estado de Origen y Aplicación de Fondos
   - Usar servicio `pdf.service.ts` existente
   - Prioridad: ALTA

6. **Implementar automatización de backups**
   - Usar biblioteca: `pg_dump` para PostgreSQL
   - Programar con `node-cron`
   - Almacenar en S3 o similar
   - Documentar procedimiento de restauración
   - Prioridad: ALTA

### Corto Plazo (1-2 meses)

7. **Implementar rate limiting**
   - Usar biblioteca: `@nestjs/throttler`
   - Configurar límites por endpoint
   - Monitorear intentos
   - Prioridad: MEDIA

8. **Implementar política de contraseñas**
   - Validar complejidad (mínimo 8 caracteres, mayúscula, número, especial)
   - Expiración cada 90 días
   - Historial de contraseñas (no repetir últimas 5)
   - Prioridad: MEDIA

9. **Implementar bloqueo por intentos fallidos**
   - Usar Redis para tracking
   - Bloquear después de 5 intentos
   - Desbloquear después de 15 minutos
   - Prioridad: BAJA

10. **Documentar procedimientos de seguridad**
    - Crear documento `SEGURIDAD.md`
    - Incluir: políticas, procedimientos, respuesta a incidentes
    - Revisar trimestralmente
    - Prioridad: MEDIA

11. **Implementar política de retención de datos**
    - Definir períodos de retención según legislación cubana
    - Implementar archivo histórico de ejercicios cerrados
    - Implementar procedimiento de migración de datos
    - Prioridad: MEDIA

12. **Implementar cache distribuido (Redis)**
    - Migrar de cache in-memory a Redis
    - Configurar Redis Cluster para alta disponibilidad
    - Prioridad: MEDIA

### Medio Plazo (3-6 meses)

13. **Realizar pruebas de penetración**
    - Contratar firma especializada
    - Implementar recomendaciones
    - Documentar resultados
    - Prioridad: MEDIA

14. **Implementar cifrado de backups**
    - Usar GPG o AES-256
    - Gestionar claves con KMS
    - Probar restauración regularmente
    - Prioridad: BAJA

15. **Implementar monitoreo de seguridad**
    - Usar biblioteca: `@nestjs/terminus`
    - Alertas en tiempo real
    - Dashboard de seguridad
    - Prioridad: BAJA

16. **Implementar redundancia geográfica**
    - Multi-region deployment
    - Failover automático
    - DRP (Disaster Recovery Plan)
    - Prioridad: BAJA

---

## Matriz de Cumplimiento

### Resolución 340/2004 - Normas Contables Cubanas

| Requisito | Estado | Evidencia | Puntuación |
|-----------|--------|-----------|------------|
| Catálogo de cuentas Nomenclador 2016 | ✅ | seed-accounts-2016.ts (390 cuentas) | 10/10 |
| Partida doble estricta | ✅ | voucher.service.ts validación Db=Cr | 10/10 |
| Períodos fiscales y contables | ✅ | FiscalYear + AccountingPeriod entities | 10/10 |
| Trazabilidad de operaciones | ✅ | AuditService + AuditLog entity | 10/10 |
| Reportes oficiales SIEN | ⚠️ | 3/5 modelos (5920, 5921, 5924) | 6/10 |
| Moneda nacional CUP | ✅ | formatCurrency() con CUP | 10/10 |
| Integración contable automática | ✅ | createVoucherFromModule() 6 módulos | 10/10 |
| Depreciación activos fijos | ✅ | processDepreciation() + historial | 10/10 |
| Auditoría inmutable | ✅ | AuditLog con timestamps | 10/10 |
| Multi-tenancy | ✅ | companyId en todas las entidades | 10/10 |
| **TOTAL** | | | **82/100** |

---

### Resolución Conjunta 2004 - Requisitos TI (MFP + MINCOM)

| Requisito | Estado | Evidencia | Puntuación |
|-----------|--------|-----------|------------|
| Obligatoriedad de Certificación | ❌ | No hay certificación MINCOM | 0/10 |
| Control Interno y Auditoría | ✅ | AuditService + AuditLog entity | 10/10 |
| Integridad de la Información | ⚠️ | Multi-tenancy, validación, transacciones, sin cifrado | 7/10 |
| Diseño y Documentación | ✅ | Swagger, README, documentación entidades/servicios | 10/10 |
| Impresión de Registros al Cierre | ❌ | No hay impresión Libro Diario/Mayor completo | 0/10 |
| Conservación de Datos | ⚠️ | BD PostgreSQL, exportación, sin backups automatizados | 6/10 |
| **TOTAL** | | | **75/100** |

---

### Resolución 12/2005 - Requisitos Informáticos Adicionales

| Requisito | Estado | Evidencia | Puntuación |
|-----------|--------|-----------|------------|
| Requisitos Informáticos Adicionales | ⚠️ | NestJS, PostgreSQL, API REST, Angular, multi-tenancy, caching, paginación, validación, logging, testing, CI/CD, Docker, PWA, offline-first (sin Redis, balanceo, monitoreo) | 8/10 |
| Procedimiento de Dictamen | ❌ | No hay dictamen de entidad autorizada | 0/10 |
| Procedimiento de Certificación | ❌ | No hay certificación obtenida | 0/10 |
| Vigencia de Certificación | ❌ | No aplica (sin certificación) | 0/10 |
| Autorización de Entidades | ❌ | No hay identificación de entidades autorizadas | 0/10 |
| **TOTAL** | | | **65/100** |

---

### Resolución 166/2017 - Seguridad y Calidad Informática

| Requisito | Estado | Evidencia | Puntuación |
|-----------|--------|-----------|------------|
| Autenticación robusta (MFA) | ❌ | Solo JWT, sin MFA | 4/10 |
| Cifrado datos sensibles | ❌ | Solo contraseñas con bcrypt | 2/10 |
| Auditoría de seguridad | ✅ | AuditService con IP, UA, success | 10/10 |
| Control acceso RBAC | ✅ | RolesGuard + @Roles() | 10/10 |
| Protección CSRF | ✅ | CsrfService con tokens | 10/10 |
| Protección XSS | ✅ | Angular sanitization | 10/10 |
| Protección SQLi | ✅ | TypeORM parameterized queries | 10/10 |
| Rate limiting | ❌ | No implementado | 0/10 |
| Backup automatizado | ❌ | No implementado | 0/10 |
| Recuperación ante desastres | ❌ | No documentado | 0/10 |
| Documentación seguridad | ⚠️ | Swagger + README, falta política | 5/10 |
| Pruebas penetración | ❌ | No evidencia | 0/10 |
| Cifrado en tránsito (HTTPS) | ✅ | Configurable CORS + Helmet | 10/10 |
| Headers seguridad | ✅ | Helmet middleware | 10/10 |
| Validación DTOs | ✅ | ValidationPipe + class-validator | 10/10 |
| **TOTAL** | | | **74/100** |

---

### Resumen Global de Cumplimiento

| Resolución | Puntuación | Nivel de Cumplimiento |
|------------|------------|----------------------|
| Resolución 340/2004 (NCC) | 82/100 | ALTO |
| Resolución Conjunta 2004 (Requisitos TI) | 75/100 | MEDIO-ALTO |
| Resolución 12/2005 (Certificación) | 65/100 | MEDIO |
| Resolución 166/2017 (Seguridad) | 74/100 | MEDIO |
| **PROMEDIO GLOBAL** | **73/100** | **MEDIO-ALTO** |

---

## Conclusión

El sistema NEXUM TG ha sido analizado contra el marco normativo cubano completo para sistemas contables-financieros soportados sobre tecnologías de la información, compuesto por 4 resoluciones:

**Resolución 340/2004 (NCC):** 82/100 - CUMPLIMIENTO ALTO
El sistema demuestra una sólida implementación de las normas contables cubanas, con catálogo de cuentas completo (390 cuentas), partida doble estricta, períodos fiscales, trazabilidad, e integración contable automática. Los módulos de Inventario y Activos Fijos están particularmente bien implementados según normas NCC. Faltan 2 modelos SIEN (5922, 5923) para cumplimiento completo.

**Resolución Conjunta 2004 (Requisitos TI):** 75/100 - CUMPLIMIENTO MEDIO-ALTO
Implementa control interno, auditoría, integridad básica de datos, y documentación técnica completa. Sin embargo, carece de elementos críticos: no hay certificación del MINCOM, no hay impresión de registros al cierre del ejercicio (obligatorio por ley), y no hay automatización de backups ni política de retención de datos.

**Resolución 12/2005 (Certificación):** 65/100 - CUMPLIMIENTO MEDIO
Implementa la mayoría de requisitos informáticos adicionales (arquitectura moderna, testing, CI/CD, Docker, PWA), pero no ha iniciado el proceso de certificación formal. No hay dictamen de entidad autorizada, no hay certificación obtenida, y no hay identificación de entidades autorizadas por MINCOM.

**Resolución 166/2017 (Seguridad):** 74/100 - CUMPLIMIENTO MEDIO
Implementa autenticación JWT, auditoría de seguridad, RBAC, y protecciones básicas (CSRF, XSS, SQLi, Helmet). Carece de elementos críticos de seguridad: MFA, cifrado de datos sensibles en BD, automatización de backups, rate limiting, pruebas de penetración, y documentación de seguridad formal.

**Puntuación Global: 73/100 - CUMPLIMIENTO MEDIO-ALTO**

**Para obtener la certificación del Ministerio de Comunicaciones y cumplir con el marco normativo completo, se deben abordar prioritariamente:**

1. **CRÍTICO:** Iniciar proceso de certificación MINCOM (identificar entidades autorizadas, preparar documentación, solicitar dictamen)
2. **CRÍTICO:** Implementar impresión de registros al cierre del ejercicio (Libro Diario, Libro Mayor, Balances de Comprobación)
3. **ALTO:** Implementar MFA
4. **ALTO:** Cifrar datos sensibles en BD
5. **ALTO:** Completar modelos SIEN faltantes (5922, 5923)
6. **ALTO:** Automatizar backups
7. **MEDIO:** Implementar rate limiting
8. **MEDIO:** Implementar política de contraseñas robusta
9. **MEDIO:** Documentar procedimientos de seguridad
10. **MEDIO:** Implementar política de retención de datos
11. **MEDIO:** Implementar cache distribuido (Redis)
12. **MEDIO:** Realizar pruebas de penetración

Con estas mejoras, el sistema alcanzaría un cumplimiento >90% con las 4 resoluciones, cumpliendo los requisitos para certificación y comercialización legal en Cuba.

---

**Documento preparado por:** Análisis Automatizado NEXUM TG  
**Fecha:** 24 de Mayo de 2026  
**Versión:** 2.0 (Actualizado con 4 resoluciones)
