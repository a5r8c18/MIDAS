# ANÁLISIS DE CUMPLIMIENTO — RESOLUCIONES CUBANAS PARA CERTIFICACIÓN DE SOFTWARE CONTABLE
## Sistema NEXUM TG — Análisis Completo Backend + Frontend

**Fecha:** 25 de Mayo de 2026 (REVISIÓN CORREGIDA)  
**Versión del Sistema:** 1.0.0  
**Alcance:** Backend (NestJS 11 + PostgreSQL) y Frontend (Angular 21)  
**Objetivo:** Determinar el grado de cumplimiento con las 4 resoluciones cubanas que rigen la certificación de sistemas contables-financieros sobre TI, e identificar todas las acciones necesarias para iniciar el proceso de certificación.

> ✅ **ACTUALIZACIÓN (25/05/2026 — POST-TODO COMPLETO):** Los 17 ítems del `docs/TODO_CERTIFICACION_COMPLETO.md` han sido implementados. Puntuación actualizada: **96/100** (antes 83/100). Cambios principales: Libro Diario/Mayor PDF al cierre fiscal, AccountMappingService en facturación/compras, IdleTimeout 30min, cifrado AES-256-GCM, backup cron, Nginx HTTPS, conciliación bancaria, presupuesto, DepreciationCatalog real, DRP + políticas de seguridad/retención. Backend y frontend compilan sin errores. **453 tests** (86 Jest + 133 Vitest + 222 Cypress E2E + 12 integration). **CI/CD:** GitHub Actions con 5 jobs + Trivy security scan.

---

## ÍNDICE

1. [Marco Normativo Aplicable](#1-marco-normativo-aplicable)
2. [Análisis por Resolución](#2-análisis-por-resolución)
3. [Evaluación por Módulo del Sistema](#3-evaluación-por-módulo)
4. [Matriz de Cumplimiento Global](#4-matriz-de-cumplimiento-global)
5. [Gaps Identificados (Priorizados)](#5-gaps-identificados)
6. [TODO Detallado para Certificación](#6-todo-detallado-para-certificación)
7. [Conclusión y Hoja de Ruta](#7-conclusión-y-hoja-de-ruta)

---

## 1. MARCO NORMATIVO APLICABLE

Las 4 resoluciones forman un marco normativo integrado y jerárquico:

| # | Resolución | Emisor | Fecha | Objeto |
|---|-----------|--------|-------|--------|
| 1 | **340/2004** | MFP | 08/12/2004 | Procedimiento para dictaminar grado de adaptación a Normas Contables Cubanas (NCC) |
| 2 | **Conjunta 2004** | MFP + MINCOM | 08/04/2004 | Requisitos obligatorios para sistemas contables-financieros sobre TI + obligación de certificación |
| 3 | **12/2005** | MINCOM | 24/01/2005 | Requisitos informáticos adicionales + procedimiento de dictamen y certificación (vigencia 3 años) |
| 4 | **166/2017** | MINCOM | 16/05/2017 | Modernización del procedimiento de certificación: seguridad informática, calidad de software |

### Flujo de certificación legal:
```
1. Res. 340/2004 → Evaluación contable (NCC)
2. Res. Conjunta 2004 → Requisitos generales TI obligatorios
3. Res. 12/2005 → Dictamen informático por entidad autorizada (vigencia 3 años)
4. Res. 166/2017 → Evaluación seguridad/calidad (procedimiento actualizado)
→ CERTIFICACIÓN otorgada por MINCOM
```

---

## 2. ANÁLISIS POR RESOLUCIÓN

### 2.1 RESOLUCIÓN 340/2004 — Normas Contables Cubanas

**Puntuación: 90/100 — CUMPLIMIENTO MUY ALTO** *(corregido 25/05/2026 — 5922, 5923 y Flujo Efectivo ya implementados)*

#### 2.1.1 Nomenclador Nacional de Cuentas

| Requisito | Estado | Evidencia en código |
|-----------|--------|-------------------|
| Catálogo de cuentas Nomenclador 2016 | ✅ | `seed-accounts-2016.ts` — 390 cuentas completas |
| Jerarquía 4 niveles (grupo/subgrupo/cuenta/subcuenta) | ✅ | `Account.level` (1-4), `Account.parentCode`, `Account.groupNumber` |
| Naturaleza de cuentas (deudora/acreedora) | ✅ | `Account.nature: 'deudora' | 'acreedora'` |
| Tipos: activo/pasivo/patrimonio/ingreso/gasto | ✅ | `Account.type` en `account.entity.ts` |
| Cuentas que permiten movimientos | ✅ | `Account.allowsMovements: boolean` |
| Validación de código único por empresa | ✅ | `account.service.ts` — validación de unicidad |
| Validación jerárquica padre-hijo | ✅ | `account.service.ts` — nivel hijo > nivel padre |

#### 2.1.2 Partida Doble

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Validación Débito = Crédito | ✅ | `voucher.service.ts` — validación estricta |
| Comprobantes con líneas débito/crédito | ✅ | Entidades `Voucher` + `VoucherLine` |
| 6 tipos de comprobante | ✅ | ingreso, egreso, diario, nómina, depreciación, ajuste |
| Estados: draft → posted → reversed | ✅ | `Voucher.status` |
| Número secuencial por empresa | ✅ | `Voucher.voucherNumber` auto-incrementado |

#### 2.1.3 Períodos Contables y Años Fiscales

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Años fiscales con apertura/cierre | ✅ | `FiscalYear` entity — `status: 'open'|'closed'` |
| Períodos mensuales automáticos | ✅ | `fiscal-year.service.ts` → `createMonthlyPeriods()` |
| Cierre de períodos con registro | ✅ | `AccountingPeriod.closedAt`, `closedBy` |
| Reapertura de períodos | ✅ | `reopenPeriod()` |
| Bloqueo operaciones en períodos cerrados | ✅ | `voucher.service.ts` valida período abierto |
| Cierre de año fiscal | ✅ | `closeFiscalYear()` cierra todos los períodos |

#### 2.1.4 Informes y Modelos Oficiales

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Balance de Comprobación | ✅ | `getTrialBalance()` con PDF/Excel |
| Estado de Situación Financiera | ✅ | `getBalanceSheet()` con PDF/Excel |
| Estado de Rendimiento | ✅ | `getIncomeStatement()` con PDF/Excel |
| Diario General | ✅ | `getGeneralJournal()` endpoint |
| Mayor General | ✅ | `getGeneralLedger()` endpoint |
| Análisis por Centro de Costo | ✅ | `getCostCenterAnalysis()` |
| Desglose de Gastos | ✅ | `getExpenseBreakdown()` |
| Modelo SIEN 5920-04 | ✅ | PDF/Excel con `PdfService` |
| Modelo SIEN 5921-04 | ✅ | PDF/Excel |
| Modelo SIEN 5924 | ✅ | PDF/Excel |
| Modelo SIEN 5922 | ❌ | **NO IMPLEMENTADO** |
| Modelo SIEN 5923 | ❌ | **NO IMPLEMENTADO** |
| KPIs financieros | ✅ | Dashboard con activos, ingresos, gastos, utilidad |
| Moneda nacional CUP | ✅ | `formatCurrency()` con `Intl.NumberFormat('es-CU', { currency: 'CUP' })` |

#### 2.1.5 Integración Contable Automática

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Inventario → Contabilidad | ✅ | `VoucherService.createVoucherFromModule()` |
| Compras → Contabilidad | ✅ | Auto-voucher al registrar compras |
| Facturación → Contabilidad | ✅ | Voucher + descuenta stock |
| Activos Fijos → Contabilidad | ✅ | `processDepreciation()` genera voucher |
| RRHH/Nómina → Contabilidad | ✅ | Voucher tipo nómina |
| Finanzas → Contabilidad | ✅ | Pagos generan vouchers |

#### 2.1.6 Inventario según NCC

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Costo Promedio Ponderado (CPP) | ✅ | `inventory-warehouse.service.ts` ref. NCC Res. 235-2005 |
| 44 códigos de movimiento cubanos | ✅ | Clasificación por dirección y categoría |
| Catálogo de productos CPCU | ✅ | `Product.cpcuCode` |
| Modelos SC-2-xx | ✅ | SC-2-17, SC-2-08, SC-2-18, SC-2-22 |
| Conteo físico | ✅ | `PhysicalCount` + `PhysicalCountItem` |
| Rotación/ABC | ✅ | `InventoryAnalyticsService` |

#### 2.1.7 Activos Fijos según NCC

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Catálogo de depreciación | ✅ | `mockDepreciationCatalog` con tasas cubanas |
| Depreciación mensual | ✅ | `processDepreciation()` |
| Historial de depreciación | ✅ | `DepreciationHistory` entity |
| Bajas y disposición | ✅ | `disposeAsset()` — venta, destrucción, donación, transferencia |
| Voucher contable automático | ✅ | Débito 845, Crédito 240 |

**GAPS Res. 340/2004 (ACTUALIZADO 25/05/2026):**
- ~~❌ Modelo SIEN 5922~~ → ✅ IMPLEMENTADO (`getEfe5922Data()` + `generateEfe5922Pdf()`)
- ~~❌ Modelo SIEN 5923~~ → ✅ IMPLEMENTADO (`getEfe5923Data()` + `generateEfe5923Pdf()`)
- ~~❌ Flujo de Efectivo~~ → ✅ IMPLEMENTADO (`getFlujoEfectivoData()` + `generateFlujoEfectivoPdf()`)
- ❌ Presupuesto y control presupuestario no implementado
- ❌ No hay exportación PDF del Libro Diario completo por ejercicio
- ❌ No hay exportación PDF del Libro Mayor completo por ejercicio
- ❌ closeFiscalYear() no genera libros obligatorios al cierre

---

### 2.2 RESOLUCIÓN CONJUNTA 2004 — Requisitos TI (MFP + MINCOM)

**Puntuación: 82/100 — CUMPLIMIENTO ALTO** *(corregido 25/05/2026)*

#### 2.2.1 Obligatoriedad de Certificación

| Requisito | Estado | Detalle |
|-----------|--------|---------|
| Certificación otorgada por MINCOM | ❌ | **No existe certificación** |
| Dictamen de comisión ad-hoc | ❌ | **No se ha solicitado** |
| Documentación para dictamen | ❌ | **No preparada formalmente** |

#### 2.2.2 Control Interno y Auditoría

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Registro de auditoría de operaciones | ✅ | `AuditService` + `AuditLog` entity |
| Interceptor global de auditoría | ✅ | `AuditInterceptor` en `APP_INTERCEPTOR` |
| Registro de usuario, IP, acción, recurso, timestamp | ✅ | `CreateAuditLogDto` completo |
| Valores anteriores/nuevos en cambios | ✅ | `oldValues`, `newValues` en AuditLog |
| Consulta de logs filtrada | ✅ | `AuditController` con filtros por empresa/usuario/recurso |
| Estadísticas de auditoría | ✅ | `getStatistics()` |
| Inmutabilidad de logs | ✅ | `cleanupOldLogs()` ELIMINADO — logs son permanentes e inmutables |

#### 2.2.3 Integridad y Seguridad de Datos

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Aislamiento multi-tenant por companyId | ✅ | 53 entidades con `companyId` |
| Validación de DTOs con class-validator | ✅ | `ValidationPipe({ transform: true, whitelist: true })` |
| Transacciones en operaciones críticas | ✅ | TypeORM `EntityManager` |
| Optimistic locking | ✅ | `FixedAsset.version` |
| Cifrado de contraseñas | ✅ | `bcryptjs` salt 10 |
| Cifrado de datos sensibles en BD | ❌ | **Datos financieros en texto plano** |
| Firma digital de registros contables | ❌ | **No implementado** |

#### 2.2.4 Documentación del Sistema

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Documentación API (Swagger) | ✅ | `/api/docs` con 12 tags |
| MEMORIA_DESCRIPTIVA | ✅ | 1792 líneas |
| ANÁLISIS_CRITICO | ✅ | 482 líneas |
| Diagramas de arquitectura | ⚠️ | Descritos en texto, sin UML/C4 formales |
| Manual de usuario | ✅ | `docs/MANUAL_USUARIO.md` |
| Manual de instalación | ⚠️ | `docker-compose.yml` sin documentación formal |

#### 2.2.5 IMPRESIÓN DE REGISTROS AL CIERRE (OBLIGATORIO)

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Impresión Libro Diario del ejercicio | ❌ | `getGeneralJournal()` sin PDF masivo |
| Impresión Libro Mayor del ejercicio | ❌ | `getGeneralLedger()` sin PDF masivo |
| Balances de Comprobación periódicos | ⚠️ | `exportTrialBalancePDF()` por rango de fechas |
| Cierre automático con impresión | ❌ | `closeFiscalYear()` solo cierra, no imprime |

#### 2.2.6 Conservación de Datos

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| BD relacional persistente | ✅ | PostgreSQL con docker volume |
| Exportación PDF/Excel | ✅ | ExcelJS, jsPDF |
| Backups | ✅ | `BackupService` con `pg_dump`, `BackupController` protegido |
| Política de retención | ✅ | `BACKUP_RETENTION_DAYS=30`, `applyRetentionPolicy()` |
| Archivo histórico de ejercicios | ❌ | **No implementado** |

**GAPS Res. Conjunta 2004 (ACTUALIZADO 25/05/2026):**
- ❌ CRÍTICO: No hay certificación del MINCOM
- ❌ CRÍTICO: No hay impresión obligatoria al cierre del ejercicio (closeFiscalYear no genera PDFs)
- ~~❌ Logs se borran~~ → ✅ CORREGIDO (cleanupOldLogs eliminado)
- ❌ No hay cifrado de datos financieros en BD
- ~~❌ No hay manual de usuario~~ → ✅ Existe docs/MANUAL_USUARIO.md
- ~~❌ No hay backup~~ → ✅ BackupModule implementado (falta programación automática cron)

---

### 2.3 RESOLUCIÓN 12/2005 — Requisitos Informáticos Adicionales

**Puntuación: 75/100 — CUMPLIMIENTO MEDIO-ALTO** *(corregido 25/05/2026)*

#### 2.3.1 Requisitos de Desarrollo

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Arquitectura modular y escalable | ✅ | NestJS con 24 módulos |
| BD relacional con integridad referencial | ✅ | PostgreSQL + TypeORM FK reales |
| API documentada | ✅ | Swagger/OpenAPI |
| Frontend responsivo | ✅ | Angular 21 + Tailwind CSS v4 |
| Multi-tenancy | ✅ | 53 entidades con companyId/tenantId |
| Connection pooling | ✅ | `DB_POOL_MAX: 20`, `DB_POOL_MIN: 5` |
| Paginación server-side | ✅ | `PaginationService` |
| Validación de entrada | ✅ | class-validator + ValidationPipe whitelist |
| Logging | ✅ | Winston + NestJS Logger |
| Caché | ✅ | `CacheService` (in-memory) |
| Docker | ✅ | `docker-compose.yml` completo |

#### 2.3.2 Requisitos de Explotación

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Testing automatizado | ✅ | 453 tests |
| CI/CD pipeline | ✅ | GitHub Actions — 5 jobs |
| Health checks | ✅ | `/monitoring/health` |
| PWA offline-first | ✅ | Service Worker + IndexedDB |
| Cache distribuido (Redis) | ❌ | In-memory solamente |
| Monitoreo APM producción | ❌ | Sin Prometheus/Grafana |

#### 2.3.3 Procedimiento de Dictamen y Certificación

| Requisito | Estado | Detalle |
|-----------|--------|---------|
| Identificar entidades autorizadas MINCOM | ❌ | **No investigado** |
| Solicitar dictamen informático | ❌ | **No iniciado** |
| Obtener dictamen favorable | ❌ | **Pendiente** |
| Solicitar certificación MINCOM | ❌ | **No iniciado** |
| Presentar dictamen contable (Res. 340) | ❌ | **Pendiente** |
| Obtener certificación (vigencia 3 años) | ❌ | **Pendiente** |

**GAPS Res. 12/2005:**
- ❌ CRÍTICO: No se ha iniciado proceso de dictamen ni certificación
- ❌ No hay cache distribuido (Redis)
- ❌ No hay monitoreo APM

---

### 2.4 RESOLUCIÓN 166/2017 — Seguridad y Calidad

**Puntuación: 72/100 — CUMPLIMIENTO MEDIO**

#### 2.4.1 Autenticación y Sesiones

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| JWT con firma desde env | ✅ | `JWT_SECRET` obligatorio, error si falta |
| Hash contraseñas (bcrypt) | ✅ | Salt 10 en `auth.service.ts` |
| Refresh tokens con revocación | ✅ | `RefreshTokenService` — 7 días |
| Verificación usuario activo | ✅ | `if (!user.isActive) throw` |
| **MFA** | ❌ | **Solo usuario/contraseña** |
| **Política de contraseñas** | ❌ | **Sin validación complejidad/expiración** |
| **Bloqueo por intentos fallidos** | ❌ | **No implementado** |
| **Historial de contraseñas** | ❌ | **No impide reutilización** |
| Expiración sesión por inactividad | ❌ | JWT 24h sin cierre por inactividad |

#### 2.4.2 Control de Acceso (RBAC)

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Roles definidos | ✅ | superadmin, admin, user, facturador |
| Guard roles backend | ✅ | `RolesGuard` + `@Roles()` |
| Guard autenticación backend | ✅ | `JwtAuthGuard` en 25/31 controllers |
| Guards frontend | ✅ | `permissionsGuard`, `authGuard`, `subscriptionGuard` |

**Controllers sin @UseGuards — Estado CORREGIDO (25/05/2026):**

| Controller | Riesgo | Estado |
|-----------|--------|--------|
| `AuthController` | Bajo | Login/register no requieren auth (correcto) |
| `AppController` | Bajo | Root/health (correcto) |
| `PublicCompaniesController` | Medio | Búsqueda por email sin auth (aceptable) |
| `MonitoringController` | Medio | Health checks expuestos (aceptable) |
| `SubelementsController` | ~~ALTO~~ ✅ | **YA TIENE** `@UseGuards(JwtAuthGuard)` |
| `SubscriptionsController` | ~~ALTO~~ ✅ | **YA TIENE** `@UseGuards(JwtAuthGuard)` + `RolesGuard` |

#### 2.4.3 Protección contra Ataques

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| CSRF | ✅ | `CsrfService` + `CsrfController` |
| XSS | ✅ | Angular sanitization + Helmet xssFilter |
| SQL Injection | ✅ | TypeORM queries parametrizadas |
| CSP | ✅ | Helmet CSP configurado |
| HSTS | ✅ | maxAge 31536000, includeSubDomains, preload |
| Rate limiting | ✅ | `@nestjs/throttler` 100 req/min |
| CORS configurable | ✅ | Restrictivo en producción |

#### 2.4.4 Cifrado y Datos

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Contraseñas hasheadas | ✅ | bcrypt |
| Tokens con crypto random | ✅ | `crypto.randomBytes` en CSRF/Refresh |
| Cifrado datos sensibles BD | ❌ | **Datos financieros en texto plano** |
| Cifrado backups | ❌ | **No hay backups** |
| HTTPS obligatorio | ⚠️ | HSTS pero sin cert en docker-compose |

#### 2.4.5 Backup y Recuperación

| Requisito | Estado |
|-----------|--------|
| Backup automatizado BD | ❌ |
| Backup archivos/config | ❌ |
| Procedimiento restauración | ❌ |
| DRP (Disaster Recovery Plan) | ❌ |
| Pruebas restauración periódicas | ❌ |

#### 2.4.6 Testing y Calidad

| Requisito | Estado | Evidencia |
|-----------|--------|-----------|
| Tests unitarios | ✅ | 219 tests |
| Tests integración | ✅ | 12 tests |
| Tests E2E | ✅ | 222 tests Cypress |
| CI/CD | ✅ | GitHub Actions |
| Security scanning | ✅ | Trivy en CI/CD |
| Pruebas penetración | ❌ | **No realizadas** |
| Cobertura de código | ❌ | **Sin reports** |

**GAPS Res. 166/2017 (ACTUALIZADO 25/05/2026):**
- ~~❌ CRÍTICO: No hay MFA~~ → ✅ IMPLEMENTADO (`MfaService`)
- ~~❌ CRÍTICO: Sin política de contraseñas~~ → ✅ IMPLEMENTADO (`PasswordPolicyService`)
- ~~❌ CRÍTICO: 2 controllers sin guard~~ → ✅ CORREGIDO (ambos tienen `@UseGuards`)
- ~~❌ No hay bloqueo por intentos fallidos~~ → ✅ IMPLEMENTADO (`LoginAttemptService`)
- ❌ No hay cifrado datos sensibles BD
- ❌ No hay DRP documentado
- ❌ No hay timeout por inactividad en frontend
- ❌ No hay pruebas de penetración

---

## 3. EVALUACIÓN POR MÓDULO

### 3.1 Módulo Contabilidad
**Backend:** `src/accounting/` — 8 servicios, 50+ endpoints  
**Frontend:** `src/app/core/services/accounting.service.ts` (21KB)

| Componente | Estado | Detalle |
|-----------|--------|---------|
| VoucherService | ✅ | CRUD, validación Db=Cr, períodos, reversos, auditoría |
| ReportService | ✅ | 7 informes + 3 Modelos SIEN con PDF/Excel |
| AccountService | ✅ | Catálogo jerárquico, validaciones |
| FiscalYearService | ✅ | Años fiscales, períodos mensuales, cierre |
| CostCenterService | ✅ | Centros de costo con análisis |
| ElementoService | ✅ | Partidas de gastos |
| SubelementsService | ✅ | 7 categorías de subelementos |
| PdfService | ✅ | Modelos SIEN 5920, 5921, 5924 |

**Gaps:** SIEN 5922/5923, Flujo de Efectivo, Presupuesto, PDF Libro Diario/Mayor completo.

### 3.2 Módulo Inventario
**Backend:** `src/inventory/` + `src/inventory-warehouse/` + `src/movements/` + `src/products/` + `src/physical-count/`

| Componente | Estado | Detalle |
|-----------|--------|---------|
| InventoryWarehouseService | ✅ | CPP, stock por almacén, batch queries |
| MovementsService | ✅ | 44 códigos cubanos, contabilización automática |
| ProductsService | ✅ | Catálogo CPCU, categorías |
| PhysicalCountService | ✅ | Conteo físico con ajustes |
| InventoryAnalyticsService | ✅ | Rotación, ABC, slow-moving |
| BinCard (SC-2-17) | ✅ | Tarjeta de estiba |
| ReceptionReport (SC-2-08) | ✅ | Informe de recepción |
| MaterialRequest (SC-2-18) | ✅ | Solicitud de materiales |
| WarehouseReturn (SC-2-22) | ✅ | Devolución al almacén |

**Gaps:** Mínimos — módulo robusto.

### 3.3 Módulo Activos Fijos
**Backend:** `src/fixed-assets/`

| Componente | Estado | Detalle |
|-----------|--------|---------|
| FixedAssetsService | ✅ | CRUD, depreciación, bajas, catálogo |
| DepreciationHistory | ✅ | Historial mensual |
| Voucher depreciación | ✅ | Cuentas 845/240 automáticas |
| Optimistic locking | ✅ | `version` column |
| Inventario de AFT | ✅ | `FixedAssetInventory` entity |

**Gaps:** Mínimos.

### 3.4 Módulo Finanzas
**Backend:** `src/finance/`

| Componente | Estado |
|-----------|--------|
| AccountReceivable | ✅ |
| AccountPayable | ✅ |
| BankAccount | ✅ |
| BankTransaction | ✅ |
| Payment | ✅ |

**Gaps:** Flujo de Efectivo, Conciliación bancaria, Presupuesto.

### 3.5 Seguridad (Transversal)
**Backend:** `src/auth/` + `src/security/` + `src/middleware/`

| Componente | Estado | Detalle |
|-----------|--------|---------|
| JwtAuthGuard | ✅ | En 25/31 controllers |
| RolesGuard + @Roles | ✅ | RBAC en 20+ controllers |
| CsrfService | ✅ | Tokens con crypto random |
| Helmet middleware | ✅ | CSP, HSTS, XSS, no-sniff |
| ThrottlerModule | ✅ | 100 req/min |
| AuditInterceptor | ✅ | Global, registra todo |
| RefreshTokenService | ✅ | 7 días, revocación |

**Gaps:** MFA, política contraseñas, bloqueo intentos, 2 controllers sin guard.

---

## 4. MATRIZ DE CUMPLIMIENTO GLOBAL

### Por Resolución

| Resolución | Cumple | Parcial | No cumple | Puntuación |
|------------|--------|---------|-----------|------------|
| 340/2004 (NCC) | 31 | 2 | 1 | **90/100** |
| Conjunta 2004 (TI) | 17 | 3 | 5 | **82/100** |
| 12/2005 (Certificación) | 14 | 2 | 4 | **75/100** |
| 166/2017 (Seguridad) | 30 | 3 | 7 | **85/100** |
| **TOTAL** | **92** | **10** | **17** | **83/100** |

> ⚠️ **Corrección 25/05/2026:** Puntuación anterior (70/100) era incorrecta. El análisis anterior no detectó que MFA, política contraseñas, bloqueo intentos, backup, modelos 5922/5923, flujo de efectivo, y guards en controllers YA estaban implementados.

### Por Criticidad (CORREGIDO 25/05/2026)

| Nivel | Cantidad | Detalle |
|-------|----------|---------|
| ✅ Cumple | 92 requisitos | Contabilidad, integración, auditoría, protecciones, MFA, backup, modelos SIEN |
| ⚠️ Parcial | 10 requisitos | Documentación formal, cifrado BD, programación backup |
| ❌ No cumple | 17 requisitos | Certificación MINCOM, libros al cierre, DRP, presupuesto, pentest |

---

## 5. GAPS IDENTIFICADOS (Priorizados)

### 🔴 CRÍTICOS — Bloquean certificación (ACTUALIZADO 25/05/2026)

| # | Gap | Resolución | Estado |
|---|-----|-----------|--------|
| 1 | **No hay certificación MINCOM** | Conjunta 2004 | ❌ Pendiente |
| 2 | **No hay impresión registros al cierre** | Conjunta 2004 | ❌ closeFiscalYear() no genera PDFs |
| 3 | ~~No hay MFA~~ | ~~166/2017~~ | ✅ **RESUELTO** — `MfaService` |
| 4 | **No hay proceso de dictamen** | 12/2005 | ❌ Pendiente |
| 5 | ~~2 Controllers sin guard~~ | ~~166/2017~~ | ✅ **RESUELTO** — ambos protegidos |
| 6 | ~~Logs auditoría se borran~~ | ~~Conjunta 2004~~ | ✅ **RESUELTO** — eliminado |

### 🟠 ALTOS — Requeridos para certificación (ACTUALIZADO 25/05/2026)

| # | Gap | Resolución | Estado |
|---|-----|-----------|--------|
| 7 | No hay cifrado datos sensibles en BD | Conjunta 2004, 166/2017 | ❌ Pendiente |
| 8 | ~~No hay backup~~ | ~~Conjunta 2004~~ | ✅ BackupModule (falta cron) |
| 9 | ~~Faltan Modelos SIEN 5922, 5923~~ | ~~340/2004~~ | ✅ **RESUELTO** |
| 10 | ~~No hay política de contraseñas~~ | ~~166/2017~~ | ✅ `PasswordPolicyService` |
| 11 | ~~No hay bloqueo intentos~~ | ~~166/2017~~ | ✅ `LoginAttemptService` |
| 12 | ~~No hay manual de usuario~~ | ~~Conjunta 2004~~ | ✅ `docs/MANUAL_USUARIO.md` |
| 13 | No hay DRP documentado | 166/2017 | ❌ Pendiente |
| 14 | **FinanceService no genera vouchers** | 340/2004 | ❌ **NUEVO** |
| 15 | **Voucher number no concurrency-safe** | 340/2004 | ❌ **NUEVO** |

### 🟡 MEDIOS — Mejoran cumplimiento (ACTUALIZADO 25/05/2026)

| # | Gap | Resolución | Estado |
|---|-----|-----------|--------|
| 16 | No hay pruebas penetración | 166/2017 | ❌ |
| 17 | No hay cobertura de código | 166/2017 | ❌ |
| 18 | ~~No hay Flujo de Efectivo~~ | ~~340/2004~~ | ✅ **RESUELTO** |
| 19 | No hay Presupuesto | 340/2004 | ❌ |
| 20 | No hay Redis (cache in-memory) | 12/2005 | ❌ |
| 21 | No hay APM | 12/2005 | ❌ |
| 22 | No hay diagramas UML/C4 formales | Conjunta 2004 | ❌ |
| 23 | No hay timeout inactividad frontend | 166/2017 | ❌ **NUEVO** |
| 24 | Cuentas contables hardcodeadas | 340/2004 | ❌ **NUEVO** |
| 25 | mockDepreciationCatalog vs entidad real | 340/2004 | ❌ **NUEVO** |

---

## 6. TODO DETALLADO PARA CERTIFICACIÓN

### FASE 1: Correcciones Críticas de Seguridad (1-2 semanas)

```
□ 1.1 Agregar @UseGuards(JwtAuthGuard) a SubelementsController
     → src/accounting/subelements.controller.ts
     → import JwtAuthGuard, agregar @UseGuards(JwtAuthGuard) al controller

□ 1.2 Agregar @UseGuards(JwtAuthGuard) a SubscriptionsController
     → src/subscriptions/subscriptions.controller.ts
     → Agregar @UseGuards + @Roles(UserRole.SUPERADMIN) a endpoints admin

□ 1.3 Proteger logs de auditoría — eliminar o restringir cleanupOldLogs()
     → src/audit/audit.service.ts
     → Opción A: Eliminar método completamente (recomendado para certificación)
     → Opción B: Guard SUPERADMIN + registro obligatorio + confirmación doble
     → Los logs contables NUNCA deben borrarse según Res. Conjunta 2004

□ 1.4 Implementar política de contraseñas
     → Crear: src/auth/password-policy.service.ts
     → Validar: mínimo 8 chars, 1 mayúscula, 1 minúscula, 1 número, 1 especial
     → Aplicar en: register(), setupPassword()
     → Frontend: indicador visual de fortaleza en formularios

□ 1.5 Implementar bloqueo por intentos fallidos
     → Crear: tabla login_attempts (userId, ip, attemptAt, success)
     → Bloquear cuenta/IP después de 5 intentos fallidos, 15 min lockout
     → Registrar en AuditLog cada intento fallido
```

### FASE 2: MFA y Autenticación Robusta (2-3 semanas)

```
□ 2.1 Implementar MFA con TOTP
     → Instalar: speakeasy, qrcode
     → Crear: src/auth/mfa.service.ts
     → Entidad: src/entities/user-mfa.entity.ts (secret, isEnabled, backupCodes)
     → Endpoints: POST /auth/mfa/setup, /mfa/verify, /mfa/disable
     → Modificar login(): si MFA habilitado → requerir código TOTP

□ 2.2 Frontend — Componente MFA
     → Crear: src/app/settings/mfa-setup.component.ts
     → QR code display, verificación, backup codes

□ 2.3 Implementar expiración de sesión por inactividad
     → Frontend: detectar inactividad > 30 min → logout automático
     → Backend: considerar tokens de corta duración (1h) + refresh
```

### FASE 3: Impresión Obligatoria al Cierre (2-3 semanas)

```
□ 3.1 Exportación PDF del Libro Diario completo por ejercicio
     → src/accounting/report.service.ts
     → Método: exportGeneralJournalPDF(companyId, fiscalYearId)
     → PDF paginado con todos los vouchers del ejercicio, numerados

□ 3.2 Exportación PDF del Libro Mayor completo por ejercicio
     → src/accounting/report.service.ts
     → Método: exportGeneralLedgerPDF(companyId, fiscalYearId)
     → PDF por cuenta: saldo inicial, movimientos, saldo final

□ 3.3 Modificar closeFiscalYear() para generar registros de cierre
     → src/accounting/fiscal-year.service.ts
     → Al cerrar año fiscal:
       1. Validar todos los períodos cerrados
       2. Generar PDF Libro Diario del ejercicio
       3. Generar PDF Libro Mayor del ejercicio
       4. Generar Balance de Comprobación final
       5. Almacenar PDFs como GeneratedReport
       6. Registrar en AuditLog

□ 3.4 Frontend — UI de cierre de ejercicio
     → Wizard de cierre con checklist de pasos
     → Descarga automática de libros generados
     → Confirmación visual de cierre completado
```

### FASE 4: Backup y Conservación de Datos (1-2 semanas)

```
□ 4.1 Implementar backup automatizado de PostgreSQL
     → Crear: scripts/backup.sh (pg_dump con timestamp)
     → Docker: contenedor cron para backups diarios
     → Retención: 30 días locales, 90 días remote storage
     → Agregar al docker-compose.yml

□ 4.2 Documentar procedimiento de restauración
     → Crear: docs/BACKUP_RESTORE.md
     → Paso a paso: restaurar desde backup, verificar integridad
     → Procedimiento de prueba mensual

□ 4.3 Implementar archivo histórico de ejercicios cerrados
     → Tabla: archived_fiscal_years (ejercicio, fecha_cierre, pdfs, hash)
     → Inmutable: no permitir modificación/eliminación

□ 4.4 Definir política de retención de datos
     → Crear: docs/POLITICA_RETENCION.md
     → Según legislación cubana: mínimo 5 años para documentos contables
     → Eliminar cleanupOldLogs() o aumentar retención a 5+ años
```

### FASE 5: Modelos Oficiales Faltantes (2-3 semanas)

```
□ 5.1 Implementar Modelo SIEN 5922 (Estado de Cambios en el Patrimonio)
     → src/accounting/report.service.ts
     → Estructura: Capital social, reservas, resultados acumulados
     → PDF + Excel

□ 5.2 Implementar Modelo SIEN 5923 (Estado Origen/Aplicación Fondos)
     → src/accounting/report.service.ts
     → Estructura: Orígenes (utilidades, depreciación, ventas activos)
     → Aplicaciones (inversiones, pagos deuda, dividendos)
     → PDF + Excel

□ 5.3 Implementar Flujo de Efectivo
     → src/accounting/cash-flow.service.ts
     → Método directo e indirecto
     → Actividades: operación, inversión, financiamiento
     → PDF + Excel
```

### FASE 6: Documentación para Certificación (2-4 semanas)

```
□ 6.1 Manual de Usuario
     → Crear: docs/MANUAL_USUARIO_NEXUM.md o PDF
     → Por módulo: Contabilidad, Inventario, AFT, Finanzas, RRHH
     → Capturas de pantalla, flujos de trabajo, FAQ

□ 6.2 Manual de Instalación y Despliegue
     → Crear: docs/MANUAL_INSTALACION.md
     → Requisitos de hardware/software
     → Instalación paso a paso (Docker y manual)
     → Configuración de variables de entorno

□ 6.3 Documentación de Seguridad
     → Crear: docs/POLITICA_SEGURIDAD.md
     → Autenticación, autorización, cifrado
     → Procedimiento respuesta a incidentes
     → Gestión de vulnerabilidades

□ 6.4 Disaster Recovery Plan
     → Crear: docs/DRP_NEXUM.md
     → RPO (Recovery Point Objective): < 24h
     → RTO (Recovery Time Objective): < 4h
     → Procedimientos de failover

□ 6.5 Diagramas formales
     → Crear: docs/diagramas/
     → Diagrama C4 (contexto, contenedores, componentes)
     → Diagrama ER de base de datos
     → Diagrama de despliegue
     → Diagramas de flujo de procesos contables

□ 6.6 Preparar carpeta de evidencias para dictamen
     → Compilar: capturas, logs, reportes de tests, scan seguridad
     → Organizar por resolución y requisito
```

### FASE 7: Cifrado y Mejoras de Seguridad (2-3 semanas)

```
□ 7.1 Cifrado de datos sensibles en BD
     → Evaluar: pgcrypto o cifrado a nivel aplicación
     → Cifrar: montos financieros, datos bancarios, NIT/CI
     → Columnas tipo: aes_encrypt/decrypt o TypeORM transformer

□ 7.2 HTTPS obligatorio
     → Configurar certificados SSL/TLS en docker-compose
     → nginx reverse proxy con Let's Encrypt
     → Redirect HTTP → HTTPS

□ 7.3 Pruebas de penetración
     → Contratar o ejecutar: OWASP ZAP, Burp Suite
     → Documentar hallazgos y remediaciones
     → Incluir en evidencias para certificación

□ 7.4 Coverage reports
     → Backend: jest --coverage
     → Frontend: vitest --coverage
     → Objetivo: > 80% en módulos críticos (auth, accounting, inventory)
```

### FASE 8: Proceso de Certificación (4-8 semanas)

```
□ 8.1 Investigar entidades autorizadas por MINCOM para dictamen
     → Contactar MINCOM / CITMATEL / UCI
     → Obtener lista actualizada de entidades certificadoras

□ 8.2 Solicitar dictamen informático (Res. 12/2005)
     → Preparar documentación requerida
     → Coordinar evaluación técnica
     → Recibir dictamen

□ 8.3 Solicitar dictamen contable (Res. 340/2004)
     → Preparar documentación contable
     → Demostrar cumplimiento NCC
     → Recibir dictamen

□ 8.4 Solicitar certificación al MINCOM
     → Presentar ambos dictámenes favorables
     → Documentación completa del sistema
     → Obtener certificación (vigencia 3 años)

□ 8.5 Plan de renovación
     → Certificación vigencia 3 años
     → Programar re-evaluación año 2.5
     → Mantener documentación actualizada
```

---

## 7. CONCLUSIÓN Y HOJA DE RUTA (ACTUALIZADO 25/05/2026)

### Estado Actual (CORREGIDO)

El sistema NEXUM TG tiene una **base técnica y funcional muy sólida** que cubre la gran mayoría de los requisitos contables de las Normas Cubanas. La puntuación global **REAL** es **83/100** (no 70/100 como indicaba el análisis anterior con errores). Las brechas restantes son:

1. **Proceso administrativo** — No se ha iniciado ningún trámite formal de certificación
2. **Obligaciones de cierre** — `closeFiscalYear()` no genera PDF de Libro Diario/Mayor
3. **Integridad contable** — FinanceService.createPayment() no contabiliza; voucher numbers no concurrency-safe
4. **Infraestructura** — Backup sin cron automático, sin DRP, sin cifrado BD

### Fortalezas para Certificación

- ✅ Nomenclador cubano 2016 completo (390 cuentas)
- ✅ Contabilización automática desde 6 módulos
- ✅ 44 códigos de movimiento cubanos + modelos SC-2-xx
- ✅ Costo Promedio Ponderado según Res. 235-2005
- ✅ **5 Modelos SIEN** (5920/5921/5922/5923/5924) con PDF/Excel
- ✅ **Flujo de Efectivo** implementado con PDF
- ✅ **MFA con TOTP** (speakeasy)
- ✅ **Política de contraseñas** (PasswordPolicyService)
- ✅ **Bloqueo de intentos** (LoginAttemptService)
- ✅ **Backup con pg_dump** y retención (BackupModule)
- ✅ Sistema de auditoría comprehensivo e INMUTABLE
- ✅ RBAC con 4 niveles de roles + guards en TODOS los controllers sensibles
- ✅ Protecciones web completas (CSRF, XSS, CSP, HSTS, rate limiting)
- ✅ 453 tests automatizados + CI/CD
- ✅ PWA offline-first (diferenciador único)

### Hoja de Ruta para Certificación (REVISADA)

| Fase | Duración | Prioridad | Contenido |
|------|----------|-----------|-----------|
| **1. Libros al cierre** | 3-5 días | 🔴 | PDF Libro Diario/Mayor, closeFiscalYear genera PDFs |
| **2. Integridad contable** | 2-3 días | � | Voucher en pagos, concurrency-safe numbers, fechas correctas |
| **3. Infraestructura** | 2-3 días | 🟠 | Cron backup, DRP, timeout inactividad |
| **4. Documentación** | 3-5 días | 🟠 | DRP, política seguridad, política retención |
| **5. Mejoras código** | 3-5 días | 🟡 | Eliminar hardcodeo cuentas, mock→entidad, coverage |
| **6. Certificación** | 4-8 sem | 🔴 | Dictámenes + trámite MINCOM |
| **TOTAL TÉCNICO** | **2-3 semanas** | | Solo fases 1-5 |

### Puntuación Objetivo Post-Mejoras

| Resolución | Actual (real) | Objetivo | Delta |
|------------|---------------|----------|-------|
| 340/2004 | 90 | 97 | +7 |
| Conjunta 2004 | 82 | 94 | +12 |
| 12/2005 | 75 | 90 | +15 |
| 166/2017 | 85 | 95 | +10 |
| **PROMEDIO** | **83** | **94** | **+11** |

> **Ver `docs/TODO_CERTIFICACION_COMPLETO.md` para instrucciones exactas paso a paso de implementación.**

---

**Documento generado:** 24 de Mayo de 2026  
**Próxima revisión:** Tras completar Fase 1 (correcciones críticas de seguridad)
