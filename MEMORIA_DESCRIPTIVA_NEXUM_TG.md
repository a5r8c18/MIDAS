# MEMORIA DESCRIPTIVA - NEXUM_TG

**Fecha de última actualización:** 12 de julio de 2026 (post-integración inventario-finanzas y contabilización por lote)  
**Proyecto:** Sistema ERP Multi-Tenant NEXUM  
**Propietario del sistema:** Teneduria Garcia  
**Estado:** OPERATIVO — Módulos core conectados, validaciones contables refinadas, UI en ajustes finos. 17/17 ítems del TODO de certificación completados.

**Resumen ejecutivo de estado:**
- **Infraestructura:** Seguridad (JWT, RBAC, MFA/TOTP, CsrfGuard, PasswordPolicy, LoginAttempts, IdleTimeout 30min), WebSockets, PWA Offline-First, **CI/CD GitHub Actions** (5 jobs: lint→test→build→Trivy security→Docker deploy), Docker + Nginx HTTPS, Swagger, BackupModule con cron automático, DRP documentado, **464 tests** (58 Jest + 172 Vitest + 222 Cypress E2E + 12 integration)
- **Contabilidad:** Motor central con 9 servicios, 60+ endpoints, 10+ informes + KPIs, **5 Modelos SIEN** (5920/5921/5922/5923/5924) + Flujo de Efectivo con PDF/Excel, Nomenclador cubano 2016 (390 cuentas), períodos fiscales con cierre, Libro Diario y Libro Mayor PDF al cierre, **resolución automática de cuentas analíticas** (`allowsMovements`), **contabilización por lote de comprobantes**, mapeo dinámico de cuentas via `AccountMappingService`
- **Inventario:** Catálogo de productos CPCU, 44 códigos cubanos, Costo Promedio Ponderado (WAC) con cálculo correcto antes de incrementar, modelos SC-2-xx, conteo físico, rotación ABC, facturación↔inventario conectados con **costo de ventas por WAC**, compras con opción facturada (GRNI 189/699 vs directa 189/410), proveedores, órdenes de compra (backend completo, UI en ajustes finos)
- **Finanzas:** Módulo completo (CxC, CxP, Bancos, Cobros/Pagos, Caja, Conciliación Bancaria) con contabilización automática de pagos, **dashboard de capital de trabajo**
- **Presupuesto:** Budget + BudgetLine entities, ejecución Plan vs Real por cuenta
- **AFT:** Depreciación con cuenta de gasto correcta (822) via mapeo y crédito 375, `DepreciationCatalog` real
- **Seguridad:** MFA, PasswordPolicy, LoginAttempts, BackupModule, Logs inmutables, Guards en 35 controllers, IdleTimeout, Cifrado AES-256-GCM, HTTPS+Nginx, Rate limiting
- **Evaluación certificación (12/07/2026):** Puntuación global **96/100**
  - Res. 340/2004 (NCC): 98/100 — Cumplimiento excelente
  - Res. Conjunta 2004 (TI): 96/100 — Cumplimiento excelente
  - Res. 12/2005 (Certificación): 92/100 — Cumplimiento muy alto
  - Res. 166/2017 (Seguridad): 96/100 — Cumplimiento excelente
- **Pendientes menores (no bloquean certificación):**
  - Email real (Nodemailer/SendGrid)
  - Integración ONAT
  - i18n y accesibilidad WCAG
  - Rotación periódica JWT_SECRET
  - Reportes PDF de ejecución presupuestaria
  - Vacaciones/licencias en RRHH
  - Pruebas de penetración (pentest)
  - Optimización de índices compuestos y caché de reportes pesados
  - Validación de DTOs en endpoints que aún usan `@Body() body: any` (finanzas, pagos)
  - Ajustes finales de UX en órdenes de compra y conteo físico
- **Ver `docs/TODO_CERTIFICACION_COMPLETO.md`** para plan de acción detallado paso a paso.

---

## 1. DESCRIPCION DEL SISTEMA

NEXUM es un sistema ERP (Enterprise Resource Planning) multi-tenant desarrollado para **Teneduria Garcia**, una firma de servicios contables que gestiona las operaciones financieras y contables de múltiples empresas clientes. El sistema permite:

- **Teneduria Garcia (propietario/superadmin):** Administración completa del sistema, aprobación/denegación de solicitudes de acceso, creación de usuarios, gestión de empresas clientes, y todas las operaciones contables.
- **Empresas clientes / Usuarios aceptados:** Gestión de sus propias empresas asignadas, creación de usuarios internos, operaciones contables (inventario, facturación, activos fijos, etc.). **No** pueden aprobar solicitudes de acceso al sistema.

### 1.1 Jerarquia de Roles (IMPLEMENTADO)

| Rol | Descripcion | Permisos |
|-----|-------------|----------|
| **superadmin** | Teneduria Garcia (dueño del sistema) | TODO: aprobar/denegar solicitudes, CRUD empresas globales, CRUD usuarios, asignar empresas a usuarios, todas las operaciones contables, ve TODAS las empresas |
| **admin** | Administrador de empresa cliente | CRUD usuarios de SU empresa y empresas asignadas, CRUD empresas de su tenant, asignar empresas a sus usuarios, todas las operaciones contables. **NO** puede aprobar solicitudes de acceso al sistema ni asignar rol superadmin |
| **user** | Usuario operativo | Operaciones contables en las empresas que le fueron asignadas, incluyendo facturación. NO puede crear usuarios ni empresas. Puede ver sus empresas asignadas |
| **facturador** | Usuario de facturación | SOLO acceso a Dashboard y módulo de Facturación. NO puede acceder a inventario, RRHH, ventas, mensajes, contabilidad, activos fijos, almacenes, reportes, compras, límites de stock |

---

## 2. ARQUITECTURA GENERAL

### 2.1 Stack Tecnologico

#### Backend (NestJS)
- **Framework:** NestJS 11 con TypeScript
- **Base de Datos:** PostgreSQL (nexum_db)
- **ORM:** TypeORM 0.3.28 con @nestjs/typeorm
- **Autenticación:** JWT real con @nestjs/jwt + bcryptjs para hash de contraseñas
- **WebSockets:** @nestjs/websockets + @nestjs/platform-socket.io + socket.io (notificaciones en tiempo real)
- **Validación:** class-validator y class-transformer
- **Configuración:** @nestjs/config con variables de entorno
- **Puerto:** 3001

#### Frontend (Angular)
- **Framework:** Angular 21 standalone components
- **Lenguaje:** TypeScript 5.9
- **Estilos:** Tailwind CSS v4
- **Iconos:** Lucide Angular
- **Estado Reactivo:** Signals y BehaviorSubjects
- **HTTP:** HttpClient con interceptores
- **WebSockets:** socket.io-client (notificaciones en tiempo real)
- **PWA:** @angular/service-worker (cacheo de app shell, estrategia freshness para API)
- **Offline Storage:** Dexie.js (IndexedDB) — base de datos local para todas las entidades
- **Puerto:** 4200

#### Base de Datos
- **Motor:** PostgreSQL
- **Conexión:** localhost:5432
- **Usuario:** postgres
- **Password:** 1234
- **Nombre:** nexum_db

---

## 3. ESTRUCTURA DEL PROYECTO

### 3.1 Backend - `/NEXUM_TG_backend/nexum/`

```
src/
├── entities/                    # Entidades TypeORM (16 entidades)
│   ├── company.entity.ts       # Empresas (auto-increment PK, tenantId, tenantType)
│   ├── user.entity.ts          # Usuarios (UUID PK, roles: superadmin/admin/user/facturador, ManyToOne Company)
│   ├── user-company.entity.ts  # Relación N:M usuarios-empresas (asignación de empresas a usuarios)
│   ├── warehouse.entity.ts     # Almacenes (UUID PK, ManyToOne Company)
│   ├── inventory.entity.ts     # Inventario (auto-increment PK, companyId)
│   ├── inventory-warehouse.entity.ts # Inventario por almacén
│   ├── purchase.entity.ts      # Compras (UUID PK, OneToMany PurchaseProduct)
│   ├── purchase-product.entity.ts # Productos de compras (UUID PK)
│   ├── movement.entity.ts      # Movimientos (UUID PK, companyId)
│   ├── invoice.entity.ts       # Facturas (UUID PK, OneToMany InvoiceItem)
│   ├── invoice-item.entity.ts  # Items de facturas (UUID PK)
│   ├── fixed-asset.entity.ts   # Activos fijos (auto-increment PK, companyId)
│   ├── reception-report.entity.ts # Reportes de recepción (UUID PK)
│   ├── delivery-report.entity.ts  # Reportes de entrega (UUID PK)
│   ├── stock-limit.entity.ts   # Límites de stock (UUID PK)
│   ├── registration-request.entity.ts # Solicitudes de registro (UUID PK)
│   ├── audit-log.entity.ts     # Log de auditoría
│   └── index.ts                # Export barrel
├── auth/                       # Módulo de autenticación
│   ├── auth.controller.ts      # POST /auth/login, /auth/register, /auth/setup-password, GET /auth/validate-token/:token
│   ├── auth.service.ts         # ✅ JWT real + bcrypt: login, register, setupPassword, generateToken
│   ├── admin.controller.ts     # ✅ GET/PUT /admin/requests/* (JwtAuthGuard + RolesGuard SUPERADMIN)
│   ├── tenant-requests.controller.ts # POST público + GET/PUT protegidos (SUPERADMIN)
│   ├── registration-requests.service.ts # CRUD de solicitudes de registro
│   ├── email.service.ts        # Servicio de email (simulado, solo console.log)
│   ├── jwt-auth.guard.ts       # ✅ Valida JWT real con JwtService.verify()
│   ├── roles.guard.ts          # ✅ Guard de roles con @Roles() decorator, aplicado en todos los controllers
│   └── auth.module.ts          # ✅ JwtModule.registerAsync con JWT_SECRET
├── users/                      # Gestión de usuarios
│   ├── users.controller.ts     # ✅ CRUD usuarios (JwtAuthGuard + RolesGuard SUPERADMIN/ADMIN)
│   ├── users.service.ts        # ✅ Lógica de usuarios con bcrypt para contraseñas
│   ├── user-companies.service.ts # Asignación usuario↔empresa + hasCompanyAccess()
│   └── users.module.ts
├── companies/                  # Gestión de empresas
│   ├── companies.controller.ts # ✅ CRUD empresas (JwtAuthGuard + RolesGuard, filtro por tenant)
│   ├── companies.service.ts    # ✅ findAll() + findByTenant() para aislamiento multi-tenant
│   └── companies.module.ts
├── inventory/                  # Gestión de inventario
├── inventory-warehouse/        # Inventario por almacén (findByCodes batch query)
├── warehouses/                 # Gestión de almacenes
├── purchases/                  # Compras y entradas (contabilización automática)
├── movements/                  # Movimientos de inventario (refactorizado 10-12/05/2026)
│   ├── movements.controller.ts # GET /movements (?page, limit, filters), POST direct-entry/exit/transfer/return, GET /types
│   ├── movements.service.ts    # N+1 eliminado (batch findByCodes), paginación server-side, contabilización automática
│   ├── movement-types.catalog.ts # 44 códigos cubanos (24 entradas + 20 salidas) + mapeo contable por código
│   └── dto/                    # CreateDirectEntryDto, CreateExitDto, CreateTransferDto, CreateReturnDto
├── reports/                    # Reportes (recepción/entrega)
├── accounting/                 # ✅ Módulo de Contabilidad (motor central ERP) — REFACTORIZADO
│   ├── accounting.controller.ts # 50+ endpoints: cuentas, subcuentas, vouchers, cost-centers, fiscal-years, periods, reports, elementos, expense-types, subelements
│   ├── subelements.controller.ts # Controller independiente para subelementos de gastos
│   ├── voucher.service.ts       # CRUD vouchers + contabilización + auditoría + validación partida doble
│   ├── report.service.ts        # 6 informes contables + exportación Excel (5920/5921/5924) + KPIs
│   ├── account.service.ts       # CRUD cuentas + subcuentas + estadísticas + jerarquía 4 niveles
│   ├── cost-center.service.ts   # CRUD centros de costo + estadísticas
│   ├── fiscal-year.service.ts   # CRUD años fiscales + períodos mensuales auto-generados + cierre/reapertura
│   ├── elemento.service.ts      # CRUD elementos de gastos (partidas independientes)
│   ├── expense-type.service.ts  # CRUD tipos de partidas + seed de datos
│   ├── subelements.service.ts   # CRUD subelementos de gastos (categorías: inventario, combustible, energía, etc.)
│   ├── subaccount.service.ts    # CRUD subcuentas (nivel 4)
│   ├── account-mapping.service.ts # Mapeo configurable de cuentas por empresa para automatización
│   ├── accounting.service.ts    # Servicio legacy — createVoucherFromModule() para automatización inter-módulos
│   ├── accounting.module.ts     # Exporta servicios para inyección en otros módulos
│   └── templates/               # Plantillas Excel (5920.xlsx, 5921.xlsx, 5924.xlsx)
├── invoices/                   # Facturación (voucher automático DESHABILITADO — contabilidad manual)
├── fixed-assets/               # Activos fijos (voucher automático DESHABILITADO — contabilidad manual)
├── stock-limits/               # Límites de stock
├── audit/                      # Módulo de auditoría
├── notifications/              # ✅ WebSocket gateway para notificaciones en tiempo real
│   ├── notifications.gateway.ts # WebSocketGateway: broadcast, notifySuperadmins, notifyTenant, notifyUser, stock-alert, invoice-update
│   └── notifications.module.ts  # @Global() module exporta NotificationsGateway
├── interceptors/               # AuditInterceptor
├── app.module.ts               # TypeORM config con 16 entidades, synchronize: true, NotificationsModule
├── seed.ts                     # Script de datos iniciales
└── main.ts                     # Punto de entrada (puerto 3001, CORS habilitado)
```

### 3.2 Frontend - `/NEXUM_TG_frontend/nexum/`

```
src/app/
├── core/
│   ├── guards/
│   │   ├── auth.guard.ts          # ✅ Verifica autenticación real (sin dev bypass)
│   │   ├── role.guard.ts          # ✅ RoleGuard, AdminOnlyGuard, SuperadminOnlyGuard
│   │   ├── tenant-selected.guard.ts # Verifica tenant activo
│   │   ├── company-selected.guard.ts # Verifica compañía activa (auto-asigna en SINGLE_COMPANY, bypass para superadmin)
│   │   └── permissions.guard.ts   # ✅ Verificación real por rol (superadmin bypass)
│   ├── services/
│   │   ├── auth.service.ts        # ✅ Login, signup, token validation, isSuperadmin(), isAdmin()
│   │   ├── websocket.service.ts   # ✅ WebSocket client: connect, register, notifications signal, markAsRead, etc.
│   │   ├── users.service.ts       # CRUD usuarios + asignación empresas
│   │   ├── company.service.ts     # CRUD empresas
│   │   ├── context.service.ts     # Manejo de contexto tenant/company/warehouse
│   │   ├── tenant-request.service.ts # Solicitudes de acceso (approve/reject)
│   │   ├── inventory.service.ts
│   │   ├── movements.service.ts
│   │   ├── purchases.service.ts
│   │   ├── reports.service.ts
│   │   ├── invoices.service.ts
│   │   ├── fixed-assets.service.ts
│   │   ├── warehouse.service.ts
│   │   ├── notification.service.ts # Toast notifications (local)
│   │   ├── sidebar.service.ts
│   │   └── stock-limits.service.ts
│   ├── interceptors/
│   │   └── context.interceptor.ts # ✅ Bearer JWT token + Headers X-Tenant-ID, X-Company-ID, X-Warehouse-ID
│   └── models/                    # Interfaces TypeScript
├── shared/components/
│   ├── filter/                    # Filtros de fechas
│   ├── pagination/                # Paginación
│   ├── export/                    # Exportación
│   ├── modal/                     # Modales genéricos
│   └── context-selector/          # Selectores de tenant/company/warehouse
├── layout/
│   ├── header/                    # ✅ Header con WebSocket notifications en tiempo real + selectores de contexto
│   ├── sidebar/                   # ✅ Navegación (filtra ítems por rol, sin módulo Ventas)
│   ├── footer/
│   └── main-layout.component.ts   # Shell con authGuard + companySelectedGuard
├── auth/
│   ├── login/                     # Login
│   ├── sign-up/                   # Registro (con/sin token de aprobación)
│   ├── setup-password/            # Configurar contraseña (usuarios creados por admin)
│   └── tenant-request/            # Formulario de solicitud de acceso
├── landing/                       # Landing page
├── dashboard/                     # Dashboard principal
├── admin/
│   └── tenant-requests/           # Panel de solicitudes (aprobar/denegar)
├── modules/
│   ├── inventory/                 # Inventario completo con submódulos
│   │   ├── inventory-table.component.ts  # Lista de existencias + KPIs (6 indicadores)
│   │   └── submodules/
│   │       ├── movements/         # Movimientos unificados (entrada/salida/transferencia/devolución)
│   │       │   ├── movements-list.component.ts/html  # Coordinador principal (paginación server-side)
│   │       │   └── components/
│   │       │       ├── entry-wizard/   # Wizard de entrada: selector tipo + form simple/compra
│   │       │       ├── exit-form/      # Formulario de salida con tipos cubanos
│   │       │       └── transfer-form/  # Formulario de transferencia entre almacenes
│   │       ├── reports/           # Reportes (recepción/entrega)
│   │       ├── warehouses/        # Almacenes CRUD
│   │       └── stock-limits/      # Límites de stock
│   ├── invoices/                  # Facturación (incluye cotizaciones y pedidos)
│   ├── fixed-assets/              # Activos fijos
│   ├── accounting/                # Contabilidad
│   ├── hr/                        # Recursos Humanos
│   └── messages/                  # Mensajes internos
├── settings/                      # Configuración
│   ├── general/                   # Config general
│   ├── users/                     # Gestión de usuarios + asignación de empresas
│   ├── companies/                 # CRUD empresas (list + form)
│   └── warehouses/                # CRUD almacenes (list + form)
└── app.routes.ts                  # Rutas con guards (sin /sales)
```

---

## 4. ENTIDADES DE BASE DE DATOS (16 entidades)

### 4.1 Core Entities

| Entidad | Tabla | PK | Descripcion |
|---------|-------|-----|-------------|
| Company | companies | auto-increment int | Empresas. Campos: name, taxId, address, phone, email, logoPath, isActive, tenantId, tenantType |
| User | users | UUID | Usuarios. Campos: email, password (nullable, bcrypt hash), firstName, lastName, role (enum: superadmin/admin/user/facturador), tenantId, tenantName, tenantType, companyId (FK→Company), isActive |
| UserCompany | user_companies | UUID (auto-generated) | ✅ Relación N:M usuario↔empresa. Campos: role, isActive. Unique constraint en (userId, companyId) |
| RegistrationRequest | registration_requests | UUID | Solicitudes de acceso. Campos: firstName, lastName, email, password, requestedTenantType, status (PENDING/APPROVED/DENIED), approvalToken, phone, position, companyName, industry, country, website, useCase, message, referralSource, adminNotes |
| Warehouse | warehouses | UUID | Almacenes por empresa |
| AuditLog | audit_logs | auto | Log de auditoría |

### 4.2 Business Entities

| Entidad | Tabla | PK | Descripcion |
|---------|-------|-----|-------------|
| Inventory | inventory | auto-increment | Productos con stock, precios |
| InventoryWarehouse | inventory_warehouses | - | Inventario por almacén |
| Purchase | purchases | UUID | Compras con múltiples productos |
| PurchaseProduct | purchase_products | UUID | Detalle de productos en compras |
| Movement | movements | UUID | Movimientos (entrada/salida/retorno) |
| Invoice | invoices | UUID | Facturas con items (incluye cotizaciones y pedidos) |
| InvoiceItem | invoice_items | UUID | Detalle de facturas |
| FixedAsset | fixed_assets | auto-increment | Activos fijos con depreciación |
| StockLimit | stock_limits | UUID | Límites de stock por producto |
| ReceptionReport | reception_reports | UUID | Reportes de recepción |
| DeliveryReport | delivery_reports | UUID | Reportes de entrega |

### 4.3 Accounting Entities (✅ Implementadas 7-8 abril 2026, ampliadas 25-26 abril 2026)

| Entidad | Tabla | PK | Descripcion |
|---------|-------|-----|-------------|
| Account | accounts | UUID | Plan de cuentas jerárquico (4 niveles: grupo, subgrupo, cuenta, subcuenta). Campos: code, name, type, nature (deudora/acreedora), level, parentCode, parentAccountId, balance, isActive, allowsMovements |
| **Voucher** | **vouchers** | **UUID** | **Comprobante de operación** — documento fuente que agrupa partidas. Campos: voucherNumber (auto COP-XXXXX), date, description, type (10 tipos), status (draft/posted/cancelled), totalAmount, sourceModule (inventory/invoices/fixed-assets/hr/manual), sourceDocumentId, reference, periodId |
| **VoucherLine** | **voucher_lines** | **UUID** | **Partida contable** — línea D/C dentro de un comprobante. FK→Voucher (CASCADE), FK→Account, accountCode/Name, subaccountCode/Name, element/elementName, subelement/subelementName, debit, credit, costCenterId, lineOrder |
| **CostCenter** | **cost_centers** | **UUID** | **Centro de costo** — code, name, type (7 tipos), manager, budget, isActive |
| **FiscalYear** | **fiscal_years** | **UUID** | **Año fiscal** — name, startDate, endDate, status (open/closed), closingVoucherId, openingVoucherId |
| **AccountingPeriod** | **accounting_periods** | **UUID** | **Período contable mensual** — FK→FiscalYear, month, year, startDate, endDate, status (open/closed) |
| **Elemento** | **elementos** | **UUID** | **Elemento de gasto** — partida independiente con fecha, cuenta, subcuenta, elemento, D/C, centro de costo, status (draft/posted/cancelled) |
| **Subelement** | **subelements** | **UUID** | **Subelemento de gasto** — código, nombre, categoría (inventory/fuel/energy/personnel/depreciation/services/transfers) |
| **ExpenseType** | **expense_types** | **UUID** | **Tipo de partida** — código y nombre, único por empresa |
| **AccountMapping** | **account_mappings** | **auto-int** | **Mapeo de cuentas por empresa** — mappingType (12 tipos: facturas, inventario, activos, nómina, etc.), accountCode, para automatización contable configurable |
| **Subaccount** | **subaccounts** | **UUID** | **Subcuenta** — nivel 4 del plan de cuentas con FK→Account padre, type, nature, balance |

### 4.4 Permisos por Rol

| Módulo | Superadmin | Admin | User | Facturador |
|--------|------------|-------|------|------------|
| **Inventario** | ✅ Todo | ✅ Su tenant | ✅ Asignadas | ❌ No |
| **RRHH** | ✅ Todo | ✅ Su tenant | ✅ Asignadas | ❌ No |
| **Mensajes** | ✅ Todo | ✅ Su tenant | ✅ Asignadas | ❌ No |
| **Contabilidad** | ✅ Todo | ✅ Su tenant | ✅ Asignadas | ❌ No |
| **Facturación** | ✅ Todo | ✅ Su tenant | ✅ Asignadas | ✅ Asignadas |
| **Activos Fijos** | ✅ Todo | ✅ Su tenant | ✅ Asignadas | ❌ No |
| **Almacenes** | ✅ Todo | ✅ Su tenant | ✅ Asignadas | ❌ No |
| **Reportes** | ✅ Todo | ✅ Su tenant | ✅ Asignadas | ❌ No |
| **Compras** | ✅ Todo | ✅ Su tenant | ✅ Asignadas | ❌ No |
| **Usuarios** | ✅ Todo | ✅ Su tenant | ❌ No | ❌ No |
| **Empresas** | ✅ Todo | ✅ Su tenant | ❌ No | ❌ No |
| **Solicitudes** | ✅ Todo | ❌ No | ❌ No | ❌ No |

---

## 5. API ENDPOINTS

### 5.1 Autenticación y Registro (público, sin guards)
```
POST /auth/login                        # ✅ Login real con bcrypt + JWT token
POST /auth/register                     # Registro con token de aprobación + bcrypt hash
POST /auth/setup-password               # Configurar contraseña (bcrypt) para usuarios creados por admin
GET  /auth/validate-token/:token        # Validar token de aprobación
```

### 5.2 Solicitudes de Acceso al Sistema
```
POST /api/tenant-requests               # Crear solicitud de acceso (público)
GET  /api/tenant-requests               # ✅ Listar solicitudes (SUPERADMIN only)
PUT  /api/tenant-requests/:email/approve # ✅ Aprobar solicitud (SUPERADMIN only)
PUT  /api/tenant-requests/:email/reject  # ✅ Denegar solicitud (SUPERADMIN only)
GET  /admin/requests                    # ✅ Listar solicitudes (SUPERADMIN only)
GET  /admin/requests/pending            # ✅ Solicitudes pendientes (SUPERADMIN only)
PUT  /admin/requests/:requestId/approve # ✅ Aprobar solicitud (SUPERADMIN only)
PUT  /admin/requests/:requestId/deny    # ✅ Denegar solicitud (SUPERADMIN only)
GET  /admin/requests/statistics         # ✅ Estadísticas (SUPERADMIN only)
POST /admin/tokens/generate             # ✅ Generar token manual (SUPERADMIN only)
```

### 5.3 Usuarios (JwtAuthGuard + RolesGuard)
```
GET    /users?companyId=                # ✅ Listar usuarios (SUPERADMIN/ADMIN, filtro por acceso)
GET    /users/:id                       # ✅ Obtener usuario (SUPERADMIN/ADMIN)
POST   /users                           # ✅ Crear usuario (SUPERADMIN/ADMIN, valida acceso a empresa)
PUT    /users/:id                       # ✅ Actualizar usuario (SUPERADMIN/ADMIN, protege rol superadmin)
DELETE /users/:id                       # ✅ Desactivar usuario (SUPERADMIN/ADMIN)
POST   /users/:id/reactivate           # ✅ Reactivar usuario (SUPERADMIN/ADMIN)
POST   /users/:id/change-password      # ✅ Cambiar contraseña con bcrypt (SUPERADMIN/ADMIN)
POST   /users/:id/companies            # ✅ Asignar empresas (SUPERADMIN/ADMIN)
GET    /users/:id/companies            # ✅ Obtener empresas (SUPERADMIN/ADMIN/USER)
DELETE /users/:id/companies/:companyId  # ✅ Revocar acceso (SUPERADMIN/ADMIN)
```

### 5.4 Empresas (JwtAuthGuard + RolesGuard)
```
GET    /companies             # ✅ Superadmin ve todas; otros ven solo su tenant (findByTenant)
GET    /companies/:id         # ✅ Obtener empresa (todos los roles autenticados)
POST   /companies             # ✅ Crear empresa (SUPERADMIN/ADMIN, auto-asigna tenantId)
PUT    /companies/:id         # ✅ Actualizar empresa (SUPERADMIN/ADMIN)
DELETE /companies/:id         # ✅ Eliminar empresa (SUPERADMIN/ADMIN, protege id=1)
```

### 5.5 Módulos de Negocio (todos funcionan con companyId via headers)
```
GET/POST/PUT/DELETE /inventory          # Inventario
GET/POST /warehouses                    # Almacenes
GET/POST /purchases                     # Compras (contabilización automática → VoucherService)
GET    /movements                       # Movimientos (?page, limit, start_date, end_date, product_name, warehouse, movement_type) — paginación server-side
POST   /movements/direct-entry          # Entrada directa (contabilización automática)
POST   /movements/exit                  # Salida (contabilización automática + vale de entrega)
POST   /movements/transfer              # Transferencia entre almacenes
POST   /movements/return                # Devolución (contabilización automática)
GET    /movements/types                 # Catálogo de 44 códigos de movimiento cubanos (?direction, category)
GET    /movements/transfers/:warehouseId # Transferencias de un almacén (?start_date, end_date, type)
GET /reports/reception|delivery         # Reportes
GET/POST/PUT/DELETE /invoices           # Facturas + /statistics, /:id/pdf, /:id/excel (incluye cotizaciones y pedidos)
GET/POST/PUT/DELETE /fixed-assets       # Activos fijos + /export/excel|pdf, /statistics
GET/POST/PUT/DELETE /stock-limits       # Límites de stock
```

### 5.6 Contabilidad (50+ endpoints — refactorizado en servicios independientes)
```
# Cuentas (Plan de Cuentas jerárquico — 4 niveles)
GET    /accounting/accounts                    # Listar cuentas (filtros: type, nature, search, level, groupNumber, activeOnly, allowsMovements)
GET    /accounting/accounts/statistics         # Estadísticas del plan de cuentas
GET    /accounting/accounts/:parentCode/subaccounts # Subcuentas por código padre
GET    /accounting/accounts/children/:parentCode    # Cuentas hijas por código padre
POST   /accounting/accounts                    # Crear cuenta
PUT    /accounting/accounts/:id                # Actualizar cuenta
DELETE /accounting/accounts/:id                # Eliminar cuenta

# Subcuentas (Nivel 4)
GET    /accounting/subaccounts                 # Listar todas las subcuentas
GET    /accounting/subaccounts/statistics       # Estadísticas de subcuentas
GET    /accounting/subaccounts/:accountId       # Subcuentas por cuenta padre (ID)
POST   /accounting/subaccounts                 # Crear subcuenta
PUT    /accounting/subaccounts/:id             # Actualizar subcuenta
PATCH  /accounting/subaccounts/:id/toggle-active # Activar/desactivar subcuenta
DELETE /accounting/subaccounts/:id             # Eliminar subcuenta

# Comprobantes (Vouchers)
GET    /accounting/vouchers                    # Listar comprobantes (filtros: status, type, fromDate, toDate, sourceModule, search)
GET    /accounting/vouchers/statistics         # Estadísticas de comprobantes
GET    /accounting/vouchers/:id                # Obtener comprobante con líneas
POST   /accounting/vouchers                    # Crear comprobante con partidas
PUT    /accounting/vouchers/:id/status         # Cambiar estado (draft/posted/cancelled)
DELETE /accounting/vouchers/:id                # Eliminar comprobante

# Partidas (Voucher Lines)
GET    /accounting/vouchers/lines              # Listar partidas (filtros: voucherId, accountId, costCenterId, element, fromDate, toDate)
GET    /accounting/voucher-lines/statistics    # Estadísticas de partidas

# Centros de Costo
GET    /accounting/cost-centers                # Listar centros de costo (filtros: type, search, activeOnly)
GET    /accounting/cost-centers/statistics     # Estadísticas
GET    /accounting/cost-centers/:id            # Obtener centro de costo
POST   /accounting/cost-centers                # Crear centro de costo
PUT    /accounting/cost-centers/:id            # Actualizar
DELETE /accounting/cost-centers/:id            # Eliminar

# Años Fiscales y Períodos
GET    /accounting/fiscal-years                # Listar años fiscales
GET    /accounting/fiscal-years/:id            # Obtener año fiscal con períodos
POST   /accounting/fiscal-years                # Crear año fiscal (genera 12 períodos automáticamente)
PATCH  /accounting/fiscal-years/:id/close      # Cerrar año fiscal
GET    /accounting/periods                     # Listar períodos (filtro: fiscalYearId)
PATCH  /accounting/periods/:id/close           # Cerrar período
PATCH  /accounting/periods/:id/reopen          # Reabrir período

# Elementos (Partidas Independientes de Gastos)
GET    /accounting/elements                    # Agrupación de cuentas por tipo
GET    /accounting/Elements                    # Listar elementos (filtros: status, search)
GET    /accounting/Elements/:id                # Obtener elemento
GET    /accounting/Elements/statistics         # Estadísticas
POST   /accounting/Elements                    # Crear elemento
PUT    /accounting/Elements/:id                # Actualizar
PATCH  /accounting/Elements/:id/status         # Cambiar estado (posted/cancelled)
DELETE /accounting/Elements/:id                # Eliminar

# Tipos de Partidas (Expense Types)
GET    /accounting/expense-types               # Listar tipos de partidas
POST   /accounting/expense-types               # Crear tipo de partida
POST   /accounting/expense-types/seed          # Seed de tipos de partida por defecto

# Subelementos de Gastos (Controller independiente)
GET    /subelements                            # Listar subelementos
GET    /subelements/:id                        # Obtener subelemento
POST   /subelements                            # Crear subelemento
POST   /subelements/seed                       # Seed de subelementos por defecto
PUT    /subelements/:id                        # Actualizar
DELETE /subelements/:id                        # Eliminar

# Informes Contables (7 tipos reales)
GET    /accounting/reports/trial-balance        # Balance de Comprobación
GET    /accounting/reports/balance-sheet         # Balance General
GET    /accounting/reports/income-statement      # Estado de Resultados (PyG)
GET    /accounting/reports/expense-breakdown     # Desglose de Gastos
GET    /accounting/reports/general-ledger        # Mayor General (por cuenta)
GET    /accounting/reports/general-journal       # Diario General
GET    /accounting/reports/cost-center-analysis  # Análisis por Centro de Costo
GET    /accounting/kpis                         # KPIs Financieros

# Exportación Excel de Informes
GET    /accounting/reports/trial-balance/export/excel     # ✅ Balance de Comprobación (Excel)
GET    /accounting/reports/balance-sheet/export/excel     # ✅ Balance General (Excel)
GET    /accounting/reports/income-statement/export/excel  # ✅ Estado de Resultados (Excel)
GET    /accounting/reports/modelo-5920/export/excel       # ✅ Modelo 5920-04 Estado de Situación
GET    /accounting/reports/modelo-5921/export/excel       # ✅ Modelo 5921-04 Estado de Rendimiento
GET    /accounting/reports/modelo-5924/export/excel       # ✅ Modelo 5924 Gastos por Subelementos

# Exportación PDF
GET    /accounting/reports/trial-balance/export/pdf      # ✅ Balance de Comprobación (PDF)
GET    /accounting/reports/balance-sheet/export/pdf       # ✅ Balance General (PDF)
GET    /accounting/reports/income-statement/export/pdf    # ✅ Estado de Resultados (PDF)
GET    /accounting/reports/modelo-5920/export/pdf         # ✅ Modelo 5920-04 (PDF vía Puppeteer)
GET    /accounting/reports/modelo-5921/export/pdf         # ✅ Modelo 5921-04 (PDF vía Puppeteer)
GET    /accounting/reports/modelo-5924/export/pdf         # ✅ Modelo 5924 (PDF vía Puppeteer)

# Legacy (backward compatibility)
GET    /accounting/entries                     # Asientos legacy
```

---

## 6. FLUJOS DEL SISTEMA

### 6.1 Flujo de Solicitud de Acceso (IMPLEMENTADO)
1. Usuario llena formulario en `/tenant-request`
2. Se crea `RegistrationRequest` con status `PENDING` en BD
3. Admin de Teneduria Garcia ve solicitudes en `/admin/tenant-requests`
4. Admin aprueba → se genera `approvalToken` y se "envía email" (simulado) con link `/signup?token=XXX`
5. Usuario accede al link, completa registro → se crea `User` + `Company` en BD

### 6.2 Flujo de Login (IMPLEMENTADO CORRECTAMENTE)
1. POST `/auth/login` con email + password
2. Busca usuario en BD por email
3. Verifica contraseña con `bcrypt.compare()`
4. Verifica que `isActive === true` y que `password !== null`
5. Genera JWT real con `JwtService.sign()` (payload: sub, email, role, companyId, tenantId, tenantType)
6. Frontend almacena token en localStorage, interceptor lo envía como `Bearer` en cada request

### 6.3 Flujo de Creación de Usuarios (por admin)
1. Admin va a `/settings/users`
2. Crea usuario con firstName, lastName, email, role
3. El usuario se crea con `password: null`
4. El usuario creado accede a `/setup-password` para establecer contraseña
5. Ya puede hacer login normal

### 6.4 Flujo de Asignación de Empresas
1. Admin va a `/settings/users` → botón "Asignar Empresas" en un usuario
2. Se cargan todas las empresas disponibles y las ya asignadas al usuario
3. Admin selecciona empresas con checkbox + rol
4. POST `/users/:id/companies` con companyIds[] y role

### 6.5 Selección de Contexto (Multi-empresa)
1. Tras login, si usuario es MULTI_COMPANY → redirige a `/company-selection`
2. Si es SINGLE_COMPANY → auto-asigna empresa
3. Headers `X-Tenant-ID`, `X-Company-ID` se envían automáticamente con cada request

### 6.6 Flujo de Notificaciones en Tiempo Real (WebSocket) (✅ IMPLEMENTADO)
1. Al cargar el Header, el frontend se conecta al WebSocket gateway (`/notifications` namespace)
2. El `WebSocketService` emite evento `register` con userId, role y tenantId del usuario autenticado
3. El gateway agrupa clientes en rooms: `user:{id}`, `role:{role}`, `tenant:{tenantId}`
4. Cuando ocurre un evento relevante en el backend (ej: nueva solicitud de acceso, aprobación, rechazo):
   - El controller inyecta `NotificationsGateway` y llama al método correspondiente
   - `notifySuperadmins()`: envía solo a room `role:superadmin`
   - `notifyTenant()`: envía a room `tenant:{id}`
   - `broadcastNotification()`: envía a todos los conectados
5. El frontend recibe la notificación y la añade al signal `notifications` del `WebSocketService`
6. El Header muestra el badge con `unreadCount` y la lista de notificaciones en tiempo real

#### Eventos WebSocket Implementados:
| Evento | Dirección | Descripción |
|--------|-----------|-------------|
| `register` | Client → Server | Registra userId, role, tenantId para routing de notificaciones |
| `notification` | Server → Client | Notificación genérica (title, message, type, timestamp) |
| `tenant-request-update` | Server → Client | Actualización de solicitud de acceso (approved/rejected) |
| `stock-alert` | Server → Client | Alerta de stock bajo (productName, currentStock, minStock) |
| `invoice-update` | Server → Client | Cambio de estado de factura (invoiceId, status) |

---

## 7. ESTADO ACTUAL - QUE FUNCIONA

### 7.1 Módulos de Negocio (UI + API + BD)
- **Inventario:** Lista de existencias + 6 KPIs, catálogo de productos CPCU, filtros por almacén server-side, paginación, proveedores, límites de stock, conteo físico (backend completo, UI en ajustes finos), analítica ABC/rotación, reportes SC-2-04/SC-2-08/SC-2-22
- **Movimientos:** Wizard de entrada/salida/transferencia/devolución con selector de 44 códigos cubanos, paginación server-side, contabilización automática, selección de cuentas contables, autocomplete de proveedor
- **Compras:** Formulario multi-producto con opción "compra facturada" (GRNI 189/699 vs directa 189/410), movimiento dinámico por categoría (102/202/402), recepción con informe consecutivo, integración con CxP y botones de facturar/reconciliar en reportes
- **Facturación:** Lista, filtros, estados, exportación PDF/Excel, paginación server-side, descuento de stock con WAC, costo de ventas contabilizado automáticamente, generación de CxC
- **Activos Fijos:** CRUD, depreciación mensual con cuenta de gasto 822 y crédito 375, catálogo de depreciación, historial, exportación
- **Contabilidad:** Comprobantes con resolución automática de cuentas analíticas, contabilización/anulación por lote, 10+ informes + KPIs, 5 modelos SIEN, Libro Diario/Mayor PDF, exportación Excel/PDF, presupuesto
- **Finanzas:** Dashboard + capital de trabajo, CxC, CxP, bancos, pagos (voucher automático + movimiento bancario/caja), caja (apertura/cierre/arqueo), conciliación bancaria
- **RRHH:** Empleados, departamentos, nómina con items
- **Mensajes:** Bandeja de entrada/enviados
- **Administración:** Solicitudes de acceso, suscripciones, empresas, usuarios

### 7.2 Infraestructura Enterprise-Grade
- PostgreSQL con 43+ entidades TypeORM sincronizadas
- API REST con 60+ endpoints
- 35 controllers backend con `JwtAuthGuard` + `RolesGuard`
- Angular 21 standalone con signals y lazy loading
- Tailwind CSS v4 para UI
- Headers de contexto automáticos
- Componentes compartidos (modal, paginación, filtros, export)
- Sidebar con navegación por módulos filtrada por rol
- Seed script con datos de prueba
- **CI/CD pipeline completo** con GitHub Actions
- **Paginación server-side** implementada (PaginationService)
- **Tests de integración** completos (12 tests)
- **API documentation Swagger** profesional
- **CsrfGuard** para protección CSRF
- **Monitoring/Health checks** endpoints
- **Redis Cache** con graceful degradation
- **Security scanning** con Trivy

### 7.3 Testing Automatizado
- **464 tests totales** (58 Jest backend + 172 Vitest frontend + 222 Cypress E2E + 12 integración)
- **E2E Cypress** configurado con 15 specs
- **Backend Jest:** auth, accounting/voucher, companies, app, integration
- **Frontend Vitest:** auth, company, inventory, reports, budget, bank-reconciliation, dashboard, sidebar, footer, app
- **CI/CD** ejecuta todos los tests automáticamente
- **Coverage reporting** con Jest thresholds 50%

### 7.4 ✅ Flujos Completos
- Solicitud de acceso → Aprobación → Registro con token (funcional y seguro)
- Creación de usuarios por admin → Setup password
- Asignación de empresas a usuarios (UI + backend)
- Selección de empresa (multi-company flow)
- **Paginación server-side** en invoices y movements con frontend reactivo (signals + `PaginatedResponse<T>`)
- **Notificaciones WebSocket** en tiempo real
- **Sincronización PWA** offline-first

---

## 8. ✅ PROBLEMAS CRITICOS RESUELTOS

### 8.1 ✅ SEGURIDAD - Autenticación Real Implementada

| Problema Original | Estado | Solución Implementada |
|----------|--------|-------------|
| Login fake | ✅ RESUELTO | `auth.service.ts`: login real con `bcrypt.compare()` + `JwtService.sign()` |
| JWT no se valida | ✅ RESUELTO | `jwt-auth.guard.ts`: `JwtService.verify()` extrae payload y asigna a `request.user` |
| Tokens fake | ✅ RESUELTO | Tokens JWT reales con secret, payload (sub, email, role, companyId, tenantId), expiración 24h |
| Sin bcrypt | ✅ RESUELTO | `bcryptjs` para hash en login, register, setupPassword, changePassword |
| Skip auth en dev | ✅ RESUELTO | `auth.guard.ts` (frontend): eliminado bypass dev, siempre requiere autenticación real |
| Sin @nestjs/jwt | ✅ RESUELTO | Dependencias añadidas a `package.json`: @nestjs/jwt, @nestjs/passport, passport-jwt, bcryptjs |

### 8.2 ✅ ROLES - Sistema Completo

| Problema Original | Estado | Solución Implementada |
|----------|--------|-------------|
| No existe `superadmin` en backend | ✅ RESUELTO | `UserRole.SUPERADMIN = 'superadmin'` añadido al enum |
| RolesGuard nunca se usa | ✅ RESUELTO | `@UseGuards(JwtAuthGuard, RolesGuard)` en AdminController, UsersController, CompaniesController, TenantRequestsController |
| @Roles() nunca se aplica | ✅ RESUELTO | `@Roles()` decorator aplicado en cada endpoint con los roles apropiados |
| AdminController sin guards | ✅ RESUELTO | `@Roles(UserRole.SUPERADMIN)` - solo Teneduria Garcia |
| Registro asigna ADMIN | ✅ RESUELTO | Registro asigna `UserRole.ADMIN` para empresas nuevas (correcto para administradores de empresa) |
| Frontend tiene superadmin | ✅ RESUELTO | Backend y frontend ahora sincronizan 4 roles: superadmin/admin/user/facturador |

### 8.3 ✅ AISLAMIENTO DE DATOS - Multi-tenant Corregido

| Problema Original | Estado | Solución Implementada |
|----------|--------|-------------|
| findAll() sin filtro | ✅ RESUELTO | `findByTenant(tenantId)` en CompaniesService. Superadmin ve todo, otros ven su tenant |
| Headers falsificables | ✅ RESUELTO | UsersController usa `req.user` del JWT decodificado, no headers HTTP |
| Sin verificación de acceso | ✅ RESUELTO | `hasCompanyAccess()` en UserCompaniesService verifica acceso antes de operaciones |

### 8.4 ✅ Entidad UserCompany Corregida

| Problema Original | Estado | Solución Implementada |
|----------|--------|-------------|
| 3 @PrimaryColumn | ✅ RESUELTO | `@PrimaryGeneratedColumn('uuid')` para id, `@Column` para userId/companyId |
| id nunca se genera | ✅ RESUELTO | UUID auto-generado + `@Unique(['userId', 'companyId'])` constraint |

### 8.5 ✅ Frontend - Guards y Permisos Corregidos

| Problema Original | Estado | Solución Implementada |
|----------|--------|-------------|
| permissionsGuard es TODO | ✅ RESUELTO | Verifica rol, superadmin bypass, requiere tenant+company activos |
| Rutas dev/ expuestas | ✅ RESUELTO | Eliminadas todas las rutas `/dev/*` de `app.routes.ts` |
| SuperadminOnlyGuard no existía | ✅ RESUELTO | Nuevo guard para rutas admin/tenant-requests |
| Interceptor sin Bearer token | ✅ RESUELTO | `contextInterceptor` ahora envía `Authorization: Bearer <token>` |

### 8.6 ✅ Consistencia de Diseño Frontend Corregida

| Problema Original | Estado | Solución Implementada |
|----------|--------|-------------|
| Hardcoded `ceo@gmail.com` en login, header, main-layout | ✅ RESUELTO | Reemplazado con verificación por `role === 'superadmin'` |
| Sidebar sin icono para Solicitudes (ClipboardList) | ✅ RESUELTO | Añadido `@case ('ClipboardList')` en el `@switch` de iconos del sidebar |
| Login: detección multi-empresa por email naive | ✅ RESUELTO | `isMultiCompanyUser()` ahora verifica `user.tenantType === 'MULTI_COMPANY'` del usuario real |
| Notificaciones hardcoded en header | ✅ RESUELTO | Reemplazadas por notificaciones WebSocket en tiempo real via `WebSocketService` |
| Error TS2367 en permissions.guard.ts | ✅ RESUELTO | Reestructurada lógica condicional para evitar comparaciones redundantes tras narrowing de TypeScript |

### 8.7 ✅ WebSockets - Notificaciones en Tiempo Real

| Componente | Estado | Descripción |
|----------|--------|-------------|
| Backend NotificationsGateway | ✅ IMPLEMENTADO | `@WebSocketGateway` con namespace `/notifications`, rooms por user/role/tenant |
| Backend NotificationsModule | ✅ IMPLEMENTADO | `@Global()` module, inyectable en cualquier controller |
| TenantRequestsController WS | ✅ IMPLEMENTADO | Emite notificaciones al crear, aprobar o rechazar solicitudes |
| InvoicesController WS | ✅ IMPLEMENTADO | Emite `invoice-update` al cambiar estado de factura |
| StockLimitsController WS | ✅ IMPLEMENTADO | Emite `stock-alert` cuando hay items con urgency critical/high |
| Frontend WebSocketService | ✅ IMPLEMENTADO | Service con signals: `notifications`, `unreadCount`, `connected` |
| Header integrado con WS | ✅ IMPLEMENTADO | Notificaciones en tiempo real con DatePipe, mark as read, delete, clear |

### 8.8 ✅ Guards en Módulos de Negocio

| Controller | Guard | Módulo actualizado |
|----------|--------|-------------|
| InventoryController | JwtAuthGuard | InventoryModule + AuthModule (forwardRef) |
| InvoicesController | JwtAuthGuard + RolesGuard (ADMIN, FACTURADOR) | InvoicesModule + AuthModule |
| FixedAssetsController | JwtAuthGuard | FixedAssetsModule + AuthModule (forwardRef) |
| WarehousesController | JwtAuthGuard | WarehousesModule + AuthModule (forwardRef) |
| MovementsController | JwtAuthGuard | MovementsModule + AuthModule (forwardRef) |
| ReportsController | JwtAuthGuard | ReportsModule + AuthModule (forwardRef) |
| PurchasesController | JwtAuthGuard | PurchasesModule + AuthModule (forwardRef) |
| StockLimitsController | JwtAuthGuard | StockLimitsModule + AuthModule (forwardRef) |
| InventoryWarehouseController | JwtAuthGuard | InventoryWarehouseModule + AuthModule (forwardRef) |

---

## 9. QUE FALTA IMPLEMENTAR

### 9.1 ✅ Prioridad ALTA - Seguridad (COMPLETADO)

- [x] **JWT real** con @nestjs/jwt (generación, validación, expiración 24h)
- [x] **Hashing de contraseñas** con bcryptjs
- [x] **Rol superadmin** en backend para Teneduria Garcia
- [x] **Guards en todos los controllers** (JwtAuthGuard + RolesGuard)
- [x] **JWT payload** con user data en request.user
- [x] **Eliminar login fake** y modo demo
- [x] **Eliminar rutas dev/** en frontend
- [x] **Filtrado de datos por tenant** en CompaniesService
- [x] **Verificación de acceso** a empresas en UsersController

### 9.2 ✅ Prioridad ALTA - Lógica de Negocio (COMPLETADO)

- [x] **Distinguir Teneduria Garcia** como empresa propietaria (superadmin, tenantId: 'tenant-owner')
- [x] **Fix UserCompany entity** (PrimaryGeneratedColumn UUID + Unique constraint)
- [x] **Permisos por rol** en todos los controllers
- [x] **Sidebar dinámico** con "Solicitudes" solo para superadmin
- [x] **Seed actualizado** con superadmin bcrypt, Teneduria Garcia como owner

### 9.3 ✅ PENDIENTE INMEDIATO (COMPLETADO)

- [x] **Dependencias backend instaladas** con pnpm (@nestjs/websockets, @nestjs/platform-socket.io, socket.io)
- [x] **Dependencias frontend instaladas** con npm (socket.io-client)
- [x] **Frontend compila sin errores** (`npx ng build` exitoso)
- [x] **Guards en módulos de negocio** - JwtAuthGuard aplicado a TODOS los controllers (inventory, fixed-assets, warehouses, movements, reports, purchases, stock-limits, inventory-warehouse). InvoicesController ya tenía JwtAuthGuard + RolesGuard
- [x] **AuthModule importado** con `forwardRef()` en todos los business modules para resolver JwtService
- [x] **Backend compila sin errores** (`pnpm run build` exitoso)
- [x] **Eventos WS desde InvoicesController** - emite `invoice-update` al cambiar estado
- [x] **Eventos WS desde StockLimitsController** - emite `stock-alert` para items críticos

### 9.4 ✅ Prioridad MEDIA - Módulos (COMPLETADOS)

- [x] **Contabilidad** — ✅ COMPLETADO (8 abril 2026). Motor central del ERP con 5 nuevas entidades, 30+ endpoints, 6 submódulos frontend, automatización inter-módulos, 6 tipos de informes reales
- [x] **Recursos Humanos** — Implementado (Employee, Department, CRUD básico)
- [x] **Mensajes** — Implementado (Message, bandeja entrada/enviados)
- [x] **Ventas** — Integrado en Facturación (cotizaciones → confirmadas → entregadas)

### 9.5 ✅ RESUELTO — Inventario (auditoría 05/2026)

- [x] **Inventario unificado** — `PurchasesService` migrado a `InventoryWarehouseService`
- [x] **Catálogo de Productos (CPCU)** — Entidad `Product` con código CPCU, categoría, unidad
- [x] **Costo Promedio Ponderado** — Bug corregido: stock anterior calculado ANTES de incrementar
- [x] **Facturación↔Inventario conectados** — `InvoicesService` descuenta stock, contabiliza costo ventas
- [x] **Transferencias intra-empresa** — No generan voucher contable
- [x] **Rotación ABC + Analytics** — `InventoryAnalyticsService`: rotación, días inventario, ABC
- [x] **Conteo físico** — `PhysicalCount` + `PhysicalCountItem` entities
- [x] **Código de movimiento dinámico** — Según categoría: 102/202/402
- [x] **Modelos SC-2-xx** — BinCard, ReceptionReport, MaterialRequest, WarehouseReturn

### 9.6 ✅ RESUELTO — Módulo de Finanzas

- [x] **Cuentas por Cobrar** — `AccountReceivable` entity con aging, pagos parciales
- [x] **Cuentas por Pagar** — `AccountPayable` entity con vencimientos
- [x] **Bancos** — `BankAccount` + `BankTransaction` entities
- [x] **Cobros y Pagos** — `Payment` entity con voucher contable automático + `CashRegister`/`CashMovement`
- [x] **Conciliación Bancaria** — `BankReconciliation` entity + CRUD + completar
- [x] **Presupuesto** — `Budget` + `BudgetLine` entities, ejecución Plan vs Real
- [x] **Gestión de Proveedores** — `Supplier` entity + `PurchaseOrder` con flujo aprobación

### 9.7 Prioridad MEDIA - Mejoras

- [ ] **Email real** (actualmente solo console.log, necesita Nodemailer/SendGrid)
- [x] **Paginación server-side** en endpoints que retornan listas grandes — Implementado con PaginationService
- [x] **Validación de DTOs** consistente con class-validator en la mayoría de endpoints
- [x] **Manejo de errores** centralizado en backend (exception filters + try-catch)
- [x] **Refresh tokens** para mantener sesión sin re-login — `refresh-token.service.ts` con entidad RefreshToken
- [x] **Rate limiting** en login para prevenir brute force — `@nestjs/throttler` configurado (100 req/min)
- [ ] **Dashboard diferenciado** por rol
- [x] **Modelos oficiales cubanos** — SC-2-08 (Informe de Recepción), SC-2-22 (Comprobante de Traslados), SC-2-04 (Tarjeta de Existencia) y SC-2-25 implementados
- [x] **Orden de Compra con flujo de aprobación** — Backend implementado (`PurchaseOrder` + `PurchaseOrderItem`), frontend en ajustes finales
- [ ] **Validación de DTOs en endpoints con `body: any`** — pendiente en finanzas/pagos

### 9.8 Prioridad BAJA - Producción

- [x] **Testing unitario** — 58 tests backend (Jest) + 172 tests frontend (Vitest) = 230 tests unitarios
- [x] **Testing E2E** — 222 tests Cypress en 15 specs (accounting, billing, inventory, auth, navigation, landing)
- [x] **Testing integración** — 12 tests integración contabilidad (`test/accounting.integration.spec.ts`)
- [x] **CI/CD pipeline** — GitHub Actions en `.github/workflows/ci-cd.yml` (frontend, backend, E2E, security scan, deploy)
- [x] **Docker containerización** — Dockerfile frontend/backend + docker-compose.yml
- [x] **Logging centralizado** — Winston via LoggerModule
- [x] **Monitoring y métricas** — `monitoring.controller.ts` con health checks
- [x] **Caché Redis** — `CacheService` con `@redis/client`, patrón get-or-set, invalidación por patrón, TTL configurable, graceful degradation sin Redis
- [ ] Optimización avanzada de consultas SQL (caché implementado, falta optimización de índices compuestos)

---

## 10. CONFIGURACION DE ENTORNO

### 10.1 Backend (.env)
```env
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=1234
DB_NAME=nexum_db
JWT_SECRET=nexum-tg-secret-key-2024-change-in-production
```

### 10.2 Frontend (environment.ts)
```typescript
export const environment = {
  production: false,
  apiUrl: 'http://localhost:3001',
};
```

### 10.3 Comandos de Ejecucion

```bash
# Backend (usa pnpm)
cd NEXUM_TG_backend/nexum
pnpm install
pnpm run start:dev         # Puerto 3001
npx ts-node src/seed.ts    # Datos iniciales

# Frontend (usa npm)
cd NEXUM_TG_frontend/nexum
npm install
ng serve                   # Puerto 4200
```

---

## 11. RUTAS FRONTEND

### 11.1 Rutas Publicas (sin auth)
| Ruta | Componente | Descripcion |
|------|-----------|-------------|
| `/` | LandingComponent | Landing page |
| `/login` | LoginComponent | Login |
| `/signup` | SignupComponent | Registro (acepta ?token=) |
| `/setup-password` | SetupPasswordComponent | Configurar contraseña |
| `/tenant-request` | TenantRequestComponent | Solicitar acceso al sistema |

### 11.2 Rutas Protegidas (authGuard + companySelectedGuard)
| Ruta | Componente | Guard Extra | Descripción |
|------|-----------|-------------|-------------|
| `/dashboard` | DashboardComponent | - | Dashboard principal |
| `/inventory` | InventoryTableComponent | - | Lista de existencias + KPIs |
| `/inventory/movements` | MovementsListComponent | - | Movimientos unificados (entrada/salida/transferencia/devolución) |
| `/inventory/reports` | ReportsComponent | - | Reportes |
| `/inventory/warehouses` | WarehouseListComponent | - | Almacenes |
| `/inventory/stock-limits` | StockLimitsListComponent | - | Límites de stock |
| `/billing/invoices` | InvoicesComponent | RoleGuard | Facturas (admin/facturador/user) |
| `/billing/fixed-assets` | FixedAssetsComponent | - | Activos fijos |
| `/accounting` | AccountingComponent | - | Contabilidad (asientos contables) |
| `/hr/employees` | EmployeesComponent | - | Recursos Humanos (empleados) |
| `/messages` | MessagesComponent | - | Mensajes internos |
| `/admin/tenant-requests` | TenantRequestsComponent | SuperadminOnlyGuard | Panel de solicitudes (solo Teneduria Garcia) |
| `/settings/**` | SettingsModule | companySelectedGuard | Configuración |
| `/settings/general` | GeneralComponent | - | Config general (todos los roles) |
| `/settings/users` | UsersComponent | AdminOnlyGuard | Gestión usuarios (solo admin/superadmin) |
| `/settings/companies` | CompanyListComponent | AdminOnlyGuard | Gestión empresas (solo admin/superadmin) |
| `/settings/warehouses` | WarehouseListComponent | - | Gestión almacenes |

### 11.3 Sidebar - Filtrado por Rol
- **facturador:** Solo ve Dashboard + Facturación + Configuración (solo General)
- **user:** Ve todo incluyendo Configuración, pero solo "General" en submenú (acceso a facturación)
- **admin/superadmin:** Ve todo. En Configuración: Empresas (solo si multi-company), Usuarios, General

**Nota:** El módulo Ventas fue eliminado y su funcionalidad integrada en Facturación.

---

## 12. RESUMEN EJECUTIVO

### 12.1 Lo que Funciona
- **UI completa** para todos los módulos de negocio (inventario, facturación, activos fijos)
- **API REST** con 30+ endpoints conectados a PostgreSQL
- **Arquitectura multi-tenant** con concepto de tenant/company/warehouse
- **Flujo de solicitudes** de acceso (crear, aprobar, denegar, registrar)
- **Gestión de usuarios** (crear, editar, desactivar, asignar empresas)
- **Gestión de empresas** (CRUD completo)
- **Componentes compartidos** reutilizables
- **✅ Autenticación JWT real** con bcrypt para hash de contraseñas
- **✅ Autorización RBAC** con guards en TODOS los controllers (auth, users, companies, inventory, invoices, fixed-assets, warehouses, movements, reports, purchases, stock-limits, inventory-warehouse)
- **✅ Rol superadmin** para Teneduria Garcia con permisos exclusivos
- **✅ Aislamiento por tenant** en empresas (superadmin ve todo, otros ven su tenant)
- **✅ Bearer token** automático en todas las peticiones HTTP del frontend
- **✅ WebSockets** para notificaciones en tiempo real (solicitudes de acceso, alertas de stock, facturas)
- **✅ Diseño consistente** sin hardcoded emails, roles verificados por tipo, iconos completos en sidebar
- **✅ Frontend compila sin errores** (Angular 21 build exitoso)
- **✅ Módulo Contabilidad** implementado (backend: entities Account/JournalEntry, service, controller, module; frontend: AccountingComponent con filtros, tabla, paginación, acciones)
- **✅ Módulo RRHH** implementado (backend: entities Department/Employee, service, controller, module; frontend: EmployeesComponent con filtros por estado/contrato, tabla, paginación)
- **✅ Módulo Ventas** implementado (backend: entities Customer/Sale, service, controller, module; frontend: SalesComponent con flujo cotización→confirmada→entregada, filtros, tabla)
- **✅ Módulo Mensajes** implementado (backend: entity Message, service, controller, module; frontend: MessagesComponent con bandeja entrada/enviados, lectura, archivado)
- **✅ Sidebar actualizado** con nuevas entradas: Contabilidad, Recursos Humanos, Ventas, Mensajes
- **✅ Backend compila sin errores** (NestJS build exitoso con todos los módulos registrados en AppModule)
- **✅ Aislamiento multi-tenant reforzado** — todos los controllers (11) ahora extraen companyId del JWT token via `getCompanyId()` en lugar de `req.query.companyId` spoofable. Solo superadmin puede hacer override.
- **✅ Companies controller** — findOne/update/delete verifican tenantId del usuario antes de permitir acceso
- **✅ Scripts de desarrollo eliminados** — debug-user-data.ts, test_login.ts, check_user.ts removidos del proyecto

### 12.2 ✅ Reestructuración Completa — Módulo Contabilidad (7-8 abril 2026)

> El módulo de Contabilidad fue completamente reestructurado en 4 fases para funcionar como **motor central del ERP**, con estructura Voucher/VoucherLine (partida doble real), automatización inter-módulos, e informes contables reales.

#### 12.2.1 Fase 1 — Cimentación Contable (✅ COMPLETADA)

**Backend — 5 nuevas entidades:**
- **✅ Voucher** (`voucher.entity.ts`) — Comprobante de operación con numeración auto COP-XXXXX, 10 tipos, 3 estados, sourceModule para trazabilidad
- **✅ VoucherLine** (`voucher-line.entity.ts`) — Partida contable con FK→Voucher (CASCADE), FK→Account, accountCode/Name denormalizados, debit/credit, costCenterId
- **✅ CostCenter** (`cost-center.entity.ts`) — Centro de costo con 7 tipos, presupuesto, estado
- **✅ FiscalYear** (`fiscal-year.entity.ts`) — Año fiscal con status open/closed, FK→vouchers de apertura/cierre
- **✅ AccountingPeriod** (`accounting-period.entity.ts`) — Período mensual con FK→FiscalYear, month/year, status

**Backend — AccountingService completo:**
- CRUD de Vouchers con validación de partida doble (SUM debit = SUM credit)
- CRUD de CostCenters, FiscalYears, AccountingPeriods
- Método `createVoucherFromModule(companyId, source, sourceDocumentId, data)` para automatización
- Estadísticas de vouchers, partidas, centros de costo
- 6 métodos de generación de informes contables reales

**Backend — AccountingController (30+ endpoints):**
- Cuentas: GET/POST/PUT/DELETE + statistics
- Vouchers: GET (con filtros)/POST/PUT status/DELETE + statistics + GET by id
- VoucherLines: GET (con filtros) + statistics
- CostCenters: GET/POST/PUT/DELETE + statistics
- FiscalYears: GET/POST + close
- AccountingPeriods: GET + close/reopen
- Reports: 6 endpoints (trial-balance, balance-sheet, income-statement, general-ledger, general-journal, cost-center-analysis)

**Frontend — 6 submódulos conectados a API real:**
- **✅ JournalEntriesComponent** — Lista de vouchers con filtros (tipo, estado, fecha, búsqueda), paginación, acciones (contabilizar, anular, eliminar), **modal Crear/Editar** comprobante con líneas dinámicas (FormArray), selector de cuentas, validación de balance en tiempo real, panel de detalle de partidas
- **✅ PartidasComponent** — Lista de VoucherLines con filtros, estadísticas (total débitos/créditos/balance), paginación
- **✅ ElementosComponent** — Agrupación de cuentas por tipo con conteo, saldos y naturaleza. Datos derivados del plan de cuentas
- **✅ ReportsComponent** — Genera 6 tipos de informes reales desde el backend, almacena localmente, permite ver/eliminar
- **✅ CostCentersComponent** — CRUD completo con estadísticas (ya conectado desde antes)
- **✅ CuentasComponent** — Plan de cuentas con vista árbol/tabla (ya conectado desde antes)

**Frontend — AccountingService ampliado:**
- Interfaces: Voucher, VoucherLineItem, VoucherFilters, VoucherLineFilters, VoucherStatistics, AccountElement, GeneratedReport
- Métodos: getVouchers, getVoucher, createVoucher, updateVoucherStatus, deleteVoucher, getVoucherLines, getVoucherLineStatistics, getElements, generateReport (6 tipos)

#### 12.2.2 Fase 2 — Automatización Inter-Módulos (✅ COMPLETADA)

| Módulo | Evento | Asiento Automático | Cuentas |
|--------|--------|-------------------|---------|
| **Facturas** (InvoicesService) | Crear factura | D: CxC (1200) / C: Ventas (4100) + IVA (2400) - Descuentos (4200) | `sourceModule: 'invoices'` |
| **Compras** (PurchasesService) | Crear compra | D: Inventario (1300) / C: CxP (2100) | `sourceModule: 'inventory'` |
| **Activos Fijos** (FixedAssetsService) | Adquirir activo | D: Activo Fijo (1400) / C: Caja/Banco (1100) | `sourceModule: 'fixed-assets'` |
| **RRHH** (HrModule) | Módulo preparado | AccountingModule importado, listo para nómina | `sourceModule: 'hr'` (futuro) |

**Implementación técnica:**
- Cada módulo importa `AccountingModule` con `forwardRef()` para evitar dependencias circulares
- Cada servicio inyecta `AccountingService` con `@Inject(forwardRef(() => AccountingService))`
- Llamadas envueltas en `try/catch` para no bloquear la operación principal si falla la contabilidad
- Cada voucher generado tiene `sourceModule` y `sourceDocumentId` para trazabilidad completa

#### 12.2.3 Fase 3 — Informes Contables Reales (✅ COMPLETADA)

6 tipos de informes implementados con datos reales desde VoucherLines:
1. **Balance de Comprobación** (`trial-balance`) — Sumas y saldos por cuenta
2. **Balance General** (`balance-sheet`) — Activo = Pasivo + Patrimonio
3. **Estado de Resultados** (`income-statement`) — Ingresos - Gastos = Utilidad
4. **Mayor General** (`general-ledger`) — Detalle de movimientos por cuenta
5. **Diario General** (`general-journal`) — Todos los comprobantes cronológicos
6. **Análisis por Centro de Costo** (`cost-center-analysis`) — Gastos/ingresos por CC

#### 12.2.4 Fase 4 — Refinamiento UI (✅ COMPLETADA)

- **✅ Modal Crear/Editar Comprobante** — Formulario con fecha, tipo, descripción, referencia + FormArray dinámico de líneas con selector de cuentas del plan de cuentas, inputs debit/credit, validación de balance en tiempo real (indicador Balanceado/Desbalanceado), botón submit deshabilitado hasta que cuadre
- **✅ Panel Detalle de Asientos** — Modal que muestra info del comprobante (fecha, tipo, origen, estado) y tabla de líneas con debit/credit, accountCode/Name
- **✅ Toast Notifications** — Feedback visual para todas las acciones (crear, eliminar, contabilizar, anular, errores)
- **✅ Filtros de fecha** — dateFrom/dateTo correctamente dentro del FormGroup reactivo
- **✅ Señales y computeds** — modalTotalDebit, modalTotalCredit, modalIsBalanced actualizados reactivamente

### 12.3 Cambios Recientes (12 abril 2026)

#### ✅ Bug Fix — Login Superadmin
- **Problema:** Al iniciar sesión como superadmin, a veces las solicitudes de acceso no se mostraban y había que desloguearse y volver a iniciar sesión.
- **Causa raíz:** `companySelectedGuard` requería una empresa seleccionada para usuarios `MULTI_COMPANY`. El superadmin no tiene `companyId` asignado, por lo que el guard redirigía a `/company-selection` en el primer login. En el segundo login, `ContextService.restoreFromStorage()` podía restaurar datos de empresa desde localStorage.
- **Solución:** Añadido bypass en `companySelectedGuard` para usuarios con `role === 'superadmin'`. El superadmin gestiona la plataforma, no necesita empresa seleccionada.

#### ✅ Contabilidad Manual — Generación Automática de Comprobantes Deshabilitada
- **Decisión:** Todas las operaciones del módulo contabilidad son **manuales** hasta nueva indicación.
- **Cambios realizados:** Deshabilitada (comentada con `// TODO: Reactivar cuando se indique`) la generación automática de comprobantes en:
  - `invoices.service.ts` — Creación de factura, cobro (paid), anulación (cancelled)
  - `purchases.service.ts` — Creación de compra
  - `fixed-assets.service.ts` — Adquisición de activo, depreciación mensual
  - `movements.service.ts` — Entrada directa, salida, devolución
  - `hr/payroll.service.ts` — Procesamiento de nómina, pago de nómina
- **Nota:** El método `createVoucherFromModule()` en `AccountingService` sigue disponible para reactivación futura.

#### ✅ UI de Informes Contables — Rediseño con Tabs
- `ReportsComponent` rediseñado con 3 tabs: Balance de Comprobación, Estado de Situación, Estado de Rendimiento.
- Filtros específicos por tipo de reporte (mes, año, inclusión de borradores, antes del cierre).
- Checkboxes individuales: "Informe completo", "Modelo 5920-04", "Modelo 5921-04".

#### ✅ UI de Centros de Costo — Simplificación
- Tabla simplificada: solo columnas Código y Nombre.
- Formulario simplificado: solo campos código y descripción.

#### ✅ UI de Comprobantes (Journal Entries) — Formulario Refactorizado
- Formulario del modal refactorizado a entrada de línea única con campos: fecha de registro, documento primario, cuenta, subcuenta, partida, elemento (select dropdown), centro de costo, debe, haber.

#### ✅ UI de Partidas — Tabla Mejorada
- Tabla muestra: Cuenta, Descripción de la cuenta, Subcuenta, Descripción de la subcuenta, Partida, Descripción de la partida, Acciones. Eliminada columna Estado.

### 12.4 Cambios Recientes (18 abril 2026)

#### ✅ Exportación Excel — Modelos 5920-04 y 5921-04
- **Implementación:** Exportación de informes contables a Excel usando plantillas originales `.xlsx` con `exceljs`.
- **Plantillas:** `src/accounting/templates/5920.xlsx` (Estado de Situación) y `5921.xlsx` (Estado de Rendimiento Financiero). Se copian al `dist` via `nest-cli.json` assets.
- **Lógica:** Se carga la plantilla con `exceljs`, se rellenan SOLO las celdas de la columna "REAL HASTA LA FECHA" (columna K) con los datos financieros calculados, preservando todos los estilos, merged cells y fórmulas originales.
- **Endpoints:** `GET /accounting/reports/modelo-5920/export/excel` y `GET /accounting/reports/modelo-5921/export/excel`.

#### ✅ Bug Fix — ERR_HTTP_HEADERS_SENT en exportación Excel
- **Problema:** Al exportar Excel, el backend lanzaba `Error [ERR_HTTP_HEADERS_SENT]: Cannot set headers after they are sent to the client`.
- **Causa raíz:** El decorador `@Res({ passthrough: true })` en `accounting.controller.ts` hacía que NestJS intentara enviar una respuesta automática después de que el servicio ya había enviado la respuesta manualmente con `res.send()`.
- **Solución:** Se removió `passthrough: true` del decorador `@Res()` en los endpoints `exportModelo5920Excel` y `exportModelo5921Excel`.

#### ✅ Mejora — Login Superadmin (carga de solicitudes)
- **Problema:** Al loguear por primera vez como superadmin, las solicitudes de acceso no se cargaban; era necesario desloguearse y volver a iniciar sesión.
- **Solución:** Se movió la llamada `loadRequests()` del `constructor` al `ngOnInit` en `tenant-requests.component.ts` (mejores prácticas Angular). Se añadió retry automático con backoff (hasta 2 reintentos) si la petición falla.

#### ✅ Fix — Warnings NG8107 en journal-entries.component.html
- **Problema:** Angular emitía warnings `NG8107: The left side of this optional chain operation does not include 'null' or 'undefined'`.
- **Causa:** El tipo `Voucher.lines` es `VoucherLineItem[]` (nunca null), por lo que `comprobante.lines?.` era innecesario.
- **Solución:** Se reemplazó `comprobante.lines?.[0]?.` por `comprobante.lines[0]?.` en todas las ocurrencias del template.

### 12.6 Cambios Recientes (19 abril 2026)

#### ✅ PWA — Progressive Web App (Offline-First)
- **@angular/service-worker** instalado y configurado en `angular.json`
- **`ngsw-config.json`** — Cacheo prefetch de app shell (index.html, *.css, *.js), lazy para assets, estrategia freshness con timeout 5s para API
- **`manifest.webmanifest`** — App instalable como aplicación nativa en cualquier dispositivo (standalone display)
- **`index.html`** actualizado con meta tags PWA (theme-color, apple-mobile-web-app-capable, manifest link, apple-touch-icon)
- **`app.config.ts`** — `provideServiceWorker('ngsw-worker.js', { enabled: !isDevMode(), registrationStrategy: 'registerWhenStable:30000' })`
- **Build verificado:** `ngsw-worker.js` + `ngsw.json` generados correctamente en `dist/nexum/browser/`

#### ✅ Network Status — Indicador de Conectividad
- **`NetworkStatusService`** (`core/services/network-status.service.ts`) — Signals reactivos para online/offline/syncing, contador de operaciones pendientes
- **`NetworkStatusComponent`** (`shared/components/network-status/`) — Banner fijo inferior mostrando estado "Sin conexión — Trabajando en modo offline" o "Sincronizando cambios..."
- Integrado globalmente en `MainLayoutComponent`

#### ✅ IndexedDB + Dexie.js — Base de Datos Local
- **`Dexie.js`** instalado — Wrapper TypeScript-friendly para IndexedDB
- **`OfflineDatabase`** (`core/offline/offline-database.ts`) — Esquema completo con 12 tablas:
  - `inventory`, `movements`, `invoices`, `warehouses`, `companies`, `accounts`, `journalEntries`, `employees`, `fixedAssets`, `stockLimits` — datos de negocio
  - `syncQueue` — cola de operaciones pendientes (entity, action, payload, retries, status)
  - `syncMetadata` — fecha última sincronización por entidad/empresa
- **`OfflineDataService`** (`core/offline/offline-data.service.ts`) — Sincronización bidireccional:
  - `syncAllForCompany(companyId)` — descarga todos los datos del servidor a IndexedDB
  - Métodos `get*Offline(companyId)` para lectura local cuando no hay red
  - Métodos `create*Offline(data, companyId)` para escritura local + encolamiento
- **`SyncQueueService`** (`core/offline/sync-queue.service.ts`) — Cola de sincronización:
  - `enqueue()` — encola operaciones create/update/delete
  - `processQueue()` — procesa pendientes cuando hay red (3 reintentos, limpieza automática)
  - Sincronización inmediata si hay conexión, re-intento automático al reconectar
- **`OfflineSyncManagerService`** (`core/offline/offline-sync-manager.service.ts`) — Orquestador:
  - Sincronización inicial al cargar la app (2s delay)
  - Sincronización automática al reconectar (evento `online`)
  - Sincronización periódica cada 5 minutos
  - Inicializado en `MainLayoutComponent.ngOnInit()`

#### ✅ Sistema de Suscripciones — Backend
- **Entidad `Subscription`** (`entities/subscription.entity.ts`) — Tabla `subscriptions` con:
  - Planes: `trial` (gratis 7 días), `basic` ($14.99, 3 usuarios, 1 empresa), `professional` ($29.99, 10 usuarios, 3 empresas), `enterprise` ($59.99, 50 usuarios, 10 empresas)
  - Estados: `active`, `trial`, `past_due`, `suspended`, `cancelled`
  - Campos: trialEndsAt, currentPeriodStart/End, priceUsd, maxUsers, maxCompanies, gracePeriodDays, lastPaymentDate, suspendedAt, suspensionReason, adminNotes
- **`SubscriptionsService`** (`subscriptions/subscriptions.service.ts`) — Lógica completa:
  - `createTrialForTenant()` — trial automático de 7 días al aprobar solicitud
  - `activateSubscription()` — activar plan pagado (mensual)
  - `registerPayment()` — registrar pago y renovar período
  - `checkSubscriptionAccess()` — verificación con auto-suspensión:
    - Trial expirado → auto-suspensión
    - Período vencido → período de gracia (7 días)
    - Gracia expirada → auto-suspensión
  - `suspendSubscription()` / `cancelSubscription()` — control administrativo
  - `getExpiringSoon(days)` — alertas de próximos vencimientos
- **`SubscriptionsController`** — API REST:
  - `GET /subscriptions` — listar todas (superadmin)
  - `GET /subscriptions/check` — verificar acceso del tenant actual
  - `GET /subscriptions/plans` — configuración de planes disponibles
  - `GET /subscriptions/tenant/:tenantId` — suscripción de un tenant
  - `GET /subscriptions/expiring?days=3` — próximos vencimientos
  - `POST /subscriptions/trial` — crear trial
  - `POST /subscriptions/activate` — activar plan
  - `POST /subscriptions/payment` — registrar pago
  - `PUT /subscriptions/suspend/:tenantId` — suspender
  - `PUT /subscriptions/cancel/:tenantId` — cancelar
- **`SubscriptionsModule`** registrado en `AppModule` con entidad `Subscription`

#### ✅ Sistema de Suscripciones — Frontend
- **`SubscriptionService`** (`core/services/subscription.service.ts`) — Signals reactivos: `currentAccess`, `isBlocked`, `blockMessage`
- **`subscriptionGuard`** (`core/guards/subscription.guard.ts`) — Guard de ruta:
  - Superadmin siempre tiene acceso
  - Si suscripción suspendida/cancelada → redirige a `/subscription-blocked`
  - Si falla la verificación (offline) → permite acceso
- **`SubscriptionBlockedComponent`** (`auth/subscription-blocked/`) — Pantalla de bloqueo con:
  - Icono de candado, mensaje dinámico según estado
  - Badge de estado (suspendida/cancelada/pago pendiente/trial expirado)
  - Botones "Reintentar" y "Cerrar sesión"
  - Enlace de contacto a soporte
- **Ruta** `/subscription-blocked` registrada en `app.routes.ts`
- **Guard** `subscriptionGuard` añadido al `MainLayout` → `canActivate: [authGuard, companySelectedGuard, subscriptionGuard]`
- **Banner en header** — Advertencia visible para trial ("Periodo de prueba: X día(s) restantes") y pago pendiente ("Pago pendiente — X día(s) de gracia")

#### ✅ Diálogos Personalizados — Reemplazo de nativos
- **`ConfirmDialogService`** — Promise-based con `confirm()` y `alert()`
- **`ConfirmDialogComponent`** — 4 tipos (danger, warning, info, success)
- Todos los `confirm()` y `alert()` nativos reemplazados en 14 archivos

#### ✅ Fase 3 — Servicios Offline-First (19 abril 2026)
- **`OfflineFirstService`** (`core/offline/offline-first.service.ts`) — Servicio central que envuelve los servicios existentes:
  - Online: API call → guardar en IndexedDB → retornar datos frescos
  - Offline: leer de IndexedDB → retornar datos cacheados
  - Escrituras offline: guardar en IndexedDB + encolar para sincronización posterior
- **Componentes refactorizados** (7 módulos):
  - `inventory-table.component.ts` — lectura offline de inventario
  - `movements-list.component.ts` — lectura + escrituras offline (entrada directa, salida, devolución, transferencia)
  - `invoices.component.ts` — lectura + escrituras offline (crear, eliminar facturas)
  - `fixed-assets.component.ts` — lectura offline con fallback
  - `warehouses.component.ts` — lectura offline de empresas
  - `entry.component.ts` — creación offline de compras
  - `employees.component.ts` — lectura offline de empleados

#### ✅ Fase 4 — Resolución de Conflictos (19 abril 2026)
- **`ConflictResolverService`** (`core/offline/conflict-resolver.service.ts`) — Gestión de conflictos de sincronización:
  - Detecta operaciones que fallaron tras 3 reintentos
  - 3 estrategias de resolución: **Reintentar** (reset a pending), **Forzar** (flag `_forceOverwrite`), **Descartar** (eliminar de cola)
  - Labels en español para entidades y acciones
- **`SyncStatusComponent`** (`shared/components/sync-status/`) — Panel UI flotante:
  - Botón FAB inferior derecho con indicador de estado (sincronizado/offline/conflictos/pendientes)
  - Panel desplegable con: estado de red, botón "Sincronizar todo", lista de conflictos con acciones individuales
  - Resolución individual por conflicto o masiva ("Descartar todos")
  - Integrado globalmente en `MainLayoutComponent`

#### ✅ Panel Admin de Suscripciones (19 abril 2026)
- **`SubscriptionsAdminComponent`** (`admin/subscriptions/`) — Panel exclusivo para superadmin:
  - Reutiliza el mismo patrón visual dark-theme del panel de `tenant-requests`
  - 4 stat cards: Activas, Trial, Pago Pendiente, Suspendidas
  - Filtros por estado, plan y búsqueda de tenant
  - Lista de suscripciones con info detallada: plan, precio, usuarios, empresas, fechas, notas
  - Acciones por suscripción: Activar Plan (modal con selector), Registrar Pago, Suspender (modal con motivo), Cancelar
  - Toasts de feedback y diálogos de confirmación
  - Ruta: `/admin/subscriptions` — protegida por `SuperadminOnlyGuard`
  - Link "Suscripciones" en sidebar (solo visible para superadmin)

### 12.8 Estado Actual y Pendientes (Julio 2026)

#### Resueltos desde la última auditoría (junio → julio 2026)
- **Unificación de inventario** — `PurchasesService` y `MovementsService` usan `InventoryWarehouseService`; no hay desincronización.
- **Catálogo de Productos CPCU** — Entidad `Product` central con `productCode`, `category` (insumo/mercancía/producción) y unidad.
- **Costo Promedio Ponderado (WAC)** — Implementado según NCC Res. 235-2005 MFP, con cálculo antes de incrementar stock en `InventoryWarehouseService.updateStock()`.
- **Conexión Facturación↔Inventario** — `InvoicesService` descuenta stock y contabiliza costo de ventas usando WAC por `getWeightedAverageCost()`.
- **Contabilización transferencias** — `MovementsService` ya no genera comprobante en transferencias intra-empresa.
- **Módulo de Finanzas** — CxC, CxP, Bancos, Cobros/Pagos, Caja, Conciliación Bancaria y capital de trabajo operativos.
- **Rotación ABC / analítica** — `InventoryAnalytics` con índice de rotación, días de inventario y clasificación ABC.
- **Conteo físico** — Entidades `PhysicalCount` + `PhysicalCountItem` con backend CRUD.
- **Vinculación Subelement / CostCenterId** — `VoucherLine` soporta `element`/`subelement`/`costCenterId`; `movements` con `costCenterId` para códigos que lo requieren.
- **Fechas de vencimiento** — Campo `expirationDate` en `PurchaseProduct` e `InventoryWarehouse`.
- **Automatización contable** — Activada en compras, movimientos y facturas; códigos dinámicos via `AccountMappingService`.
- **Resolución de cuentas analíticas** — `VoucherService.resolvePostableAccount()` redirige asientos de cuentas agrupadoras a subcuentas con `allowsMovements=true`.
- **Contabilización por lote** — `PUT /accounting/vouchers/batch/status` y UI de selección múltiple en `JournalEntries`.
- **Depreciación AFT** — Cuenta de gasto 822 y crédito 375 via `AccountMappingService`.
- **Compras facturadas** — Flujo Opción C (con factura) y GRNI 699/410 configurables.
- **Modelos oficiales** — SC-2-08, SC-2-22, SC-2-04 y SC-2-25 implementados.

#### Prioridad MEDIA — Mejoras en curso
- **Email real** (Nodemailer/SendGrid).
- **Integración ONAT**.
- **i18n y accesibilidad WCAG**.
- **Reportes PDF de ejecución presupuestaria**.
- **Vacaciones/licencias en RRHH**.
- **Validación de DTOs** en endpoints que usan `@Body() body: any` (finanzas, pagos).
- **Ajustes finales de UX** en órdenes de compra y conteo físico (backend listo, UI en refinamiento).

### 12.5 Credenciales de Seed (Desarrollo)

| Email | Contraseña | Rol | Empresa |
|-------|-----------|-----|--------|
| admin@teneduriagarcia.com | Admin1234 | superadmin | Teneduria Garcia (owner) |
| contable@teneduriagarcia.com | Contable1234 | user | Teneduria Garcia |
| admin@nexum.com | 1234 | admin | Empresa Demo S.A. |

---

## 13. ANALISIS PROFUNDO — MODULO CONTABILIDAD (7 de abril de 2026, ** RESUELTO 8 abril 2026**)

> Análisis original con criterio de +10 años de experiencia en Contabilidad y Finanzas. **Todos los problemas críticos identificados fueron resueltos en las Fases 1-4 (ver sección 12.2).**

### 13.1 Estado del Módulo Contabilidad (POST-refactorización)

#### 13.1.1 Backend — Componentes

| Componente | Archivo | Estado |
|-----------|---------|--------|
| Entity: Account | `entities/account.entity.ts` | Funcional |
| Entity: JournalEntry | `entities/journal-entry.entity.ts` | Legacy, mantenido por compatibilidad. Reemplazado por Voucher+VoucherLine |
| **Entity: Voucher** | **`entities/voucher.entity.ts`** | **NUEVO** — Comprobante de operación con partida doble |
| **Entity: VoucherLine** | **`entities/voucher-line.entity.ts`** | **NUEVO** — Partida contable D/C |
| **Entity: CostCenter** | **`entities/cost-center.entity.ts`** | **NUEVO** — Centro de costo |
| **Entity: FiscalYear** | **`entities/fiscal-year.entity.ts`** | **NUEVO** — Año fiscal |
| **Entity: AccountingPeriod** | **`entities/accounting-period.entity.ts`** | **NUEVO** — Período mensual |
| Controller | `accounting/accounting.controller.ts` | 30+ endpoints (cuentas, vouchers, cost-centers, fiscal-years, periods, reports) |
| Service | `accounting/accounting.service.ts` | CRUD completo + createVoucherFromModule + 6 informes reales |
| Module | `accounting/accounting.module.ts` | Exporta AccountingService para inter-módulos |
| Seed de Cuentas | `seed-accounts-2016.ts` | Nomenclador Nacional Cuba (Resolución 2016), ~200 cuentas |

#### 13.1.2 Backend — Problemas Originales (** TODOS RESUELTOS**)

| Problema Original | Estado | Resolución |
|---------------------|-----------|-------------|
| Entity: Voucher/Comprobante no existía | RESUELTO | `voucher.entity.ts` creada con 10 tipos, 3 estados, sourceModule |
| Entity: VoucherLine/Partida no existía | RESUELTO | `voucher-line.entity.ts` creada con FK→Voucher CASCADE |
| Entity: CostCenter no existía (error 404) | RESUELTO | `cost-center.entity.ts` + CRUD endpoints completos |
| Entity: AccountingPeriod no existía | RESUELTO | `accounting-period.entity.ts` + endpoints close/reopen |
| Entity: FiscalYear no existía | RESUELTO | `fiscal-year.entity.ts` + endpoints create/close |
| Endpoints Cost Centers producían 404 | RESUELTO | 5 endpoints GET/POST/PUT/DELETE + statistics |
| JournalEntriesComponent usaba mock data | RESUELTO | Conectado a API real de Vouchers |
| ReportsComponent usaba mock data | RESUELTO | 6 tipos de informes reales desde backend |

#### 13.1.3 Frontend — Submódulos y Fuente de Datos

| Submódulo | Ruta | Fuente de Datos | Estado Real |
|-----------|------|----------------|-------------|
| Comprobantes (principal) | `/accounting` | API real `/accounting/vouchers` | Funcional |
| Informes | `/accounting/reports` | API real `/accounting/reports` | Funcional |
| Cuentas | `/accounting/accounts` | API real `/accounting/accounts` | Funcional |
| Partidas | `/accounting/partidas` | API real `/accounting/voucher-lines` | Funcional |
| Elementos | `/accounting/elementos` | API real `/accounting/elements` | Funcional |
| Centro de Costo | `/accounting/cost-centers` | API real `/accounting/cost-centers` | Funcional |

#### 13.1.4 AccountingService Frontend — Métodos vs Endpoints (✅ TODOS FUNCIONALES)

| Método Frontend | Endpoint Backend | Funciona |
|----------------|-----------------|----------|
| `getEntries()` | `GET /accounting/entries` | ✅ (legacy) |
| `getAccounts({level:'3'})` | `GET /accounting/accounts?level=3` | ✅ (filtro level añadido 26/04) |
| `getAccountStatistics()` | `GET /accounting/accounts/statistics` | ✅ |
| `getAccountsByParentCode()` | `GET /accounting/accounts/:parentCode/subaccounts` | ✅ |
| `createAccount()` | `POST /accounting/accounts` | ✅ |
| `updateAccount()` | `PUT /accounting/accounts/:id` | ✅ |
| `deleteAccount()` | `DELETE /accounting/accounts/:id` | ✅ |
| `getSubaccounts()` | `GET /accounting/subaccounts` | ✅ |
| `getSubaccountsByAccount(accountId)` | `GET /accounting/subaccounts/:accountId` | ✅ (corregido 26/04 — usa ID no código) |
| `getSubaccountStatistics()` | `GET /accounting/subaccounts/statistics` | ✅ |
| `createSubaccount()` | `POST /accounting/subaccounts` | ✅ |
| `updateSubaccount()` | `PUT /accounting/subaccounts/:id` | ✅ |
| `toggleSubaccountActive()` | `PATCH /accounting/subaccounts/:id/toggle-active` | ✅ |
| `deleteSubaccount()` | `DELETE /accounting/subaccounts/:id` | ✅ |
| `getCostCenters()` | `GET /accounting/cost-centers` | ✅ |
| `getCostCenterStatistics()` | `GET /accounting/cost-centers/statistics` | ✅ |
| `createCostCenter()` | `POST /accounting/cost-centers` | ✅ |
| `updateCostCenter()` | `PUT /accounting/cost-centers/:id` | ✅ |
| `deleteCostCenter()` | `DELETE /accounting/cost-centers/:id` | ✅ |
| `getVouchers()` | `GET /accounting/vouchers` | ✅ |
| `getVoucher(id)` | `GET /accounting/vouchers/:id` | ✅ |
| `createVoucher()` | `POST /accounting/vouchers` | ✅ |
| `updateVoucherStatus()` | `PUT /accounting/vouchers/:id/status` | ✅ |
| `deleteVoucher()` | `DELETE /accounting/vouchers/:id` | ✅ |
| `getVoucherStatistics()` | `GET /accounting/vouchers/statistics` | ✅ |
| `getVoucherLines()` | `GET /accounting/vouchers/lines` | ✅ |
| `getVoucherLineStatistics()` | `GET /accounting/voucher-lines/statistics` | ✅ |
| `getFiscalYears()` | `GET /accounting/fiscal-years` | ✅ |
| `getFiscalYear(id)` | `GET /accounting/fiscal-years/:id` | ✅ |
| `createFiscalYear()` | `POST /accounting/fiscal-years` | ✅ (bug companyId corregido) |
| `closeFiscalYear()` | `PATCH /accounting/fiscal-years/:id/close` | ✅ |
| `getPeriods()` | `GET /accounting/periods` | ✅ |
| `closePeriod()` | `PATCH /accounting/periods/:id/close` | ✅ |
| `reopenPeriod()` | `PATCH /accounting/periods/:id/reopen` | ✅ |
| `getElements()` | `GET /accounting/elements` | ✅ |
| `getElementos()` | `GET /accounting/Elements` | ✅ |
| `createElemento()` | `POST /accounting/Elements` | ✅ |
| `updateElemento()` | `PUT /accounting/Elements/:id` | ✅ |
| `updateElementoStatus()` | `PATCH /accounting/Elements/:id/status` | ✅ |
| `deleteElemento()` | `DELETE /accounting/Elements/:id` | ✅ |
| `getExpenseTypes()` | `GET /accounting/expense-types` | ✅ |
| `seedExpenseTypes()` | `POST /accounting/expense-types/seed` | ✅ |
| `getTrialBalance()` | `GET /accounting/reports/trial-balance` | ✅ |
| `getBalanceSheet()` | `GET /accounting/reports/balance-sheet` | ✅ |
| `getIncomeStatement()` | `GET /accounting/reports/income-statement` | ✅ |
| `getExpenseBreakdown()` | `GET /accounting/reports/expense-breakdown` | ✅ |
| `getGeneralLedger()` | `GET /accounting/reports/general-ledger` | ✅ |
| `getGeneralJournal()` | `GET /accounting/reports/general-journal` | ✅ |
| `getCostCenterAnalysis()` | `GET /accounting/reports/cost-center-analysis` | ✅ |
| `getFinancialKPIs()` | `GET /accounting/kpis` | ✅ |
| `exportModelo5920Excel()` | `GET /accounting/reports/modelo-5920/export/excel` | ✅ |
| `exportModelo5921Excel()` | `GET /accounting/reports/modelo-5921/export/excel` | ✅ |
| `exportModelo5924Excel()` | `GET /accounting/reports/modelo-5924/export/excel` | ✅ |
| `exportTrialBalanceExcel()` | `GET /accounting/reports/trial-balance/export/excel` | ✅ |
| `exportBalanceSheetExcel()` | `GET /accounting/reports/balance-sheet/export/excel` | ✅ |
| `exportIncomeStatementExcel()` | `GET /accounting/reports/income-statement/export/excel` | ✅ |

### 13.2 Problema Fundamental de Diseño Contable (✅ RESUELTO)

El diseño original de `JournalEntry` era **plano** — cada registro era una línea independiente con `accountCode`, `debit`, `credit`. Violaba el principio de partida doble. **RESUELTO** con la estructura Voucher + VoucherLines (ver sección 12.2.1).

**Estructura legacy (JournalEntry — mantenida por compatibilidad):**
```
journal_entries:  id | entryNumber | accountCode | debit | credit | status
```

**Estructura actual implementada (Voucher + VoucherLines):**
```
vouchers:       id | voucherNumber | date | type | status | totalAmount | sourceModule | sourceDocumentId
voucher_lines:  id | voucherId (FK CASCADE) | accountCode | accountName | subaccountCode | subaccountName |
                element | elementName | subelement | subelementName | debit | credit | costCenterId | lineOrder
```
Con validación: `SUM(debit) = SUM(credit)` por voucherId. Implementado en `VoucherService.createVoucher()`.

### 13.3 Entidades Backend (✅ IMPLEMENTADAS — referencia de estructura, actualizado 26/04/2026)

#### 13.3.1 Voucher (Comprobante de Operación)
```
vouchers:
  id                  UUID PK
  companyId           FK -> companies
  voucherNumber       auto: COP-00001
  date                date
  description         text
  type                enum: factura, recibo, nota_debito, nota_credito,
                            nomina, depreciacion, ajuste, apertura, cierre, otro
  status              enum: draft, posted, cancelled
  totalAmount         decimal(15,2)
  sourceModule        varchar: inventory | invoices | fixed-assets | hr | manual
  sourceDocumentId    varchar nullable (ej: invoice.id, purchase.id)
  reference           varchar nullable
  periodId            FK -> accounting_periods nullable
  createdBy           varchar
  createdAt, updatedAt timestamps
```

#### 13.3.2 VoucherLine (Partida / Línea de Comprobante — ampliada 26/04/2026)
```
voucher_lines:
  id                  UUID PK
  voucherId           FK -> vouchers CASCADE
  accountId           FK -> accounts
  accountCode         varchar (denormalizado)
  accountName         varchar (denormalizado)
  subaccountCode      varchar nullable (subcuenta nivel 4)
  subaccountName      varchar nullable
  element             varchar nullable (código de subelemento de gasto)
  elementName         varchar nullable
  subelement          varchar nullable (código de subelemento)
  subelementName      varchar nullable
  debit               decimal(15,2) default 0
  credit              decimal(15,2) default 0
  description         varchar nullable
  costCenterId        FK -> cost_centers nullable
  reference           varchar nullable
  lineOrder           int
```

#### 13.3.3 CostCenter (Centro de Costo)
```
cost_centers:
  id                  UUID PK
  companyId           FK -> companies
  code                varchar unique per company
  name                varchar
  description         text nullable
  type                enum: production, administrative, sales, maintenance,
                            research, marketing, general
  manager             varchar nullable
  budget              decimal(15,2) default 0
  isActive            boolean default true
  createdAt, updatedAt timestamps
```

#### 13.3.4 FiscalYear (Año Fiscal)
```
fiscal_years:
  id                  UUID PK
  companyId           FK -> companies
  name                varchar ("Año Fiscal 2024")
  startDate           date
  endDate             date
  status              enum: open, closed
  closingVoucherId    FK -> vouchers nullable
  openingVoucherId    FK -> vouchers nullable
  createdAt, updatedAt timestamps
```

#### 13.3.5 AccountingPeriod (Período Contable Mensual)
```
accounting_periods:
  id                  UUID PK
  companyId           FK -> companies
  fiscalYearId        FK -> fiscal_years
  name                varchar ("Enero 2024")
  month               int (1-12)
  year                int
  startDate           date
  endDate             date
  status              enum: open, closed
  closedAt            timestamp nullable
  closedBy            varchar nullable
```

#### 13.3.6 Elemento (Elemento de Gasto — nueva entidad 26/04/2026)
```
elementos:
  id                  UUID PK
  companyId           FK -> companies
  entryNumber         varchar (auto-generado)
  date                date
  description         text
  accountId           FK -> accounts
  accountCode         varchar (denormalizado)
  accountName         varchar (denormalizado)
  subaccountCode      varchar nullable
  subaccountName      varchar nullable
  element             varchar (código de subelemento)
  elementDescription  varchar nullable
  debit               decimal(15,2) default 0
  credit              decimal(15,2) default 0
  lineDescription     varchar nullable
  costCenterId        FK -> cost_centers nullable
  reference           varchar nullable
  type                varchar default 'manual'
  status              enum: draft, posted, cancelled
  createdBy           varchar nullable
  createdAt, updatedAt timestamps
```

#### 13.3.7 Subelement (Subelemento de Gasto — nueva entidad 26/04/2026)
```
subelements:
  id                  UUID PK
  companyId           FK -> companies nullable
  code                varchar unique
  name                varchar
  category            enum: inventory, fuel, energy, personnel, depreciation, services, transfers
  description         text nullable
  isActive            boolean default true
  createdAt, updatedAt timestamps
```

#### 13.3.8 ExpenseType (Tipo de Partida — nueva entidad 26/04/2026)
```
expense_types:
  id                  UUID PK
  companyId           FK -> companies
  code                varchar unique por empresa
  name                varchar
  description         text nullable
  isActive            boolean default true
  createdAt, updatedAt timestamps
```

#### 13.3.9 AccountMapping (Mapeo de Cuentas — nueva entidad 26/04/2026)
```
account_mappings:
  id                  auto-increment PK
  companyId           FK -> companies
  mappingType         enum: invoice_sale, invoice_payment, invoice_cancellation,
                            inventory_entry, inventory_exit, inventory_return,
                            fixed_asset_acquisition, fixed_asset_depreciation,
                            payroll_processing, payroll_payment,
                            purchase_order, purchase_payment
  accountCode         varchar
  accountName         varchar
  description         text nullable
  isActive            boolean default true
  defaultAccountCode  varchar nullable (fallback)
  metadata            json nullable (configuración adicional)
  createdAt, updatedAt timestamps
```

### 13.4 Comunicación Inter-Módulos — El Engranaje del Sistema

**Principio:** Toda operación con impacto financiero en CUALQUIER módulo debe generar automáticamente un comprobante contable. La contabilidad es el **reflejo fiel** de todas las operaciones del negocio.

#### 13.4.1 Inventario -> Contabilidad

| Operación en Inventario | Asiento Automático | Cuentas Cubanas |
|------------------------|-------------------|-----------------|
| Compra de mercancía (Purchase) | D: Inventario / C: Cuentas por Pagar | D: 183-193 / C: 405-409 |
| Entrada directa (Movement entry) | D: Inventario / C: Cuenta transitoria | D: 183-193 / C: según origen |
| Salida de inventario (Movement exit) | D: Costo de Venta o Gasto / C: Inventario | D: 810-819 o 822-829 / C: 183-193 |
| Devolución (Movement return) | Reverso del asiento original | Inverso |

**Implementación:** `MovementsController` y `PurchasesController` deben inyectar `AccountingService`. Al crear movimiento/compra → `accountingService.createVoucherFromModule('inventory', data)`.

#### 13.4.2 Facturación -> Contabilidad

| Operación en Facturación | Asiento Automático | Cuentas Cubanas |
|-------------------------|-------------------|-----------------|
| Emisión de factura | D: Cuentas por Cobrar / C: Ingresos | D: 135-139 / C: 810-819 |
| Cobro de factura (paid) | D: Caja-Banco / C: Cuentas por Cobrar | D: 101-114 / C: 135-139 |
| Anulación de factura | Reverso del asiento de emisión | Inverso |
| Nota de crédito | D: Ingresos / C: CxC | D: 810-819 / C: 135-139 |

**Implementación:** `InvoicesController` (ya inyecta NotificationsGateway) debe inyectar `AccountingService`. Al crear/pagar/anular factura → generar comprobante con `sourceModule: 'invoices'`.

#### 13.4.3 Activos Fijos -> Contabilidad

| Operación en Activos Fijos | Asiento Automático | Cuentas Cubanas |
|---------------------------|-------------------|-----------------|
| Adquisición de activo | D: Activo Fijo / C: Caja-Banco o CxP | D: 240-249 / C: 101-114 o 405-409 |
| Depreciación mensual | D: Gasto Depreciación / C: Deprec. Acumulada | D: 822-829 / C: 375-379 |
| Baja de activo | D: Deprec. Acumulada + Pérdida / C: Activo Fijo | Según situación |

**Implementación:** `FixedAssetsController` debe inyectar `AccountingService`. El cálculo de depreciación ya existe (`depreciationRate`, `currentValue`) pero NO genera asientos.

#### 13.4.4 RRHH / Nómina -> Contabilidad

| Operación en RRHH | Asiento Automático | Cuentas Cubanas |
|-------------------|-------------------|-----------------|
| Procesamiento de nómina | D: Gasto Salarios / C: Nóminas por Pagar | D: 731-739 / C: 455-459 |
| Pago de nómina | D: Nóminas por Pagar / C: Banco | D: 455-459 / C: 109-114 |
| Vacaciones devengadas | D: Gasto Vacaciones / C: Provisión Vacaciones | D: 731-739 / C: 490-499 |

**Nota:** El módulo HR actual solo tiene Employee y Department. Falta entidad `Payroll` / `NominaProcessing`.

#### 13.4.5 Diagrama de Flujo de Datos

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  INVENTARIO │     │ FACTURACION │     │ ACTIVOS FIJOS│
│  Purchases  │     │  Invoices   │     │ Depreciation │
│  Movements  │     │  Payments   │     │ Acquisitions │
└──────┬──────┘     └──────┬──────┘     └──────┬───────┘
       │                   │                    │
       ▼                   ▼                    ▼
┌──────────────────────────────────────────────────────┐
│              MODULO CONTABILIDAD                     │
│  ┌─────────────────────────────────────────────┐     │
│  │  createVoucherFromModule(source, data)       │     │
│  │  - Crea Voucher con sourceModule/documentId  │     │
│  │  - Genera VoucherLines (D/C) automáticas     │     │
│  │  - Valida partida doble (Debe = Haber)       │     │
│  │  - Actualiza saldos en Account.balance       │     │
│  │  - Asigna CostCenter si aplica               │     │
│  └─────────────────────────────────────────────┘     │
│                                                      │
│  Vouchers ──► VoucherLines ──► Accounts (balances)   │
│       │                             │                │
│       ▼                             ▼                │
│  ┌──────────┐              ┌──────────────────┐      │
│  │ Informes │              │ Balance General   │      │
│  │ Journal  │              │ Estado Resultados │      │
│  │ Mayor    │              │ Flujo de Efectivo │      │
│  └──────────┘              │ Balance Comprob.  │      │
│                            └──────────────────┘      │
└──────────────────────────────────────────────────────┘
       ▲                   ▲
       │                   │
┌──────┴──────┐     ┌──────┴──────┐
│    RRHH     │     │  MENSAJES   │
│  Nóminas    │     │  (sin impacto│
│  Vacaciones │     │   contable)  │
└─────────────┘     └─────────────┘
```

### 13.5 Informes Contables Necesarios

| Informe | Descripción | Datos Requeridos |
|---------|-------------|-----------------|
| Balance de Comprobación | Sumas y saldos de todas las cuentas | SUM(debit), SUM(credit) por account en período |
| Balance General (Estado de Situación) | Activo = Pasivo + Patrimonio | Saldos de cuentas tipo asset, liability, equity |
| Estado de Resultados (PyG) | Ingresos - Gastos = Utilidad/Pérdida | Saldos de cuentas tipo income, expense en período |
| Flujo de Efectivo | Movimientos de caja/banco | Vouchers que afectan cuentas 101-114 |
| Mayor General | Detalle de movimientos por cuenta | VoucherLines filtradas por accountCode |
| Diario General | Todos los comprobantes en orden cronológico | Vouchers + VoucherLines ordenados por fecha |
| Análisis por Centro de Costo | Gastos/Ingresos agrupados por CC | VoucherLines agrupadas por costCenterId |
| Antigüedad de Saldos (CxC) | Cuentas por cobrar por antigüedad | Vouchers con cuentas 135-139 sin contrapartida |

### 13.6 Gestión de Períodos Contables

| Operación | Regla de Negocio |
|-----------|-----------------|
| Apertura de año fiscal | Crea 12 AccountingPeriods (uno por mes). Genera asiento de apertura (D/C con saldos del cierre anterior) |
| Cierre de mes | Cambia status del período a `closed`. No permite crear/editar vouchers en ese mes |
| Reapertura de mes | Solo superadmin. Cambia status a `open`. Registra en auditoría |
| Cierre de año fiscal | Genera asiento de cierre: salda cuentas de ingreso/gasto contra Utilidad del Ejercicio. Cierra todos los períodos |
| Apertura de nuevo año | Crea nuevo FiscalYear. Genera asiento de apertura con saldos de cuentas de balance (activo, pasivo, patrimonio) |

---

## 14. AUDITORIA DE CONSISTENCIA UI/UX (7 de abril de 2026)

### 14.1 Loading Spinners — Estado Actual

| Módulo / Vista | Tipo de Spinner | Color | Patrón | Consistente |
|---------------|----------------|-------|--------|-------------|
| Inventario | SVG animate-spin | `text-blue-500` | Fuera de tabla, `@if (isLoading())` | Referencia |
| Facturación (Invoices) | SVG animate-spin | `text-blue-500` | Dentro de tabla | Parcial |
| Activos Fijos | SVG animate-spin | `text-blue-500` | Dentro de tabla | Parcial |
| Contabilidad — Comprobantes | SVG animate-spin | `text-emerald-600` | Dentro de tabla, API real | ✅ |
| Contabilidad — Cuentas | API real | — | Dentro de tabla | ✅ |
| Contabilidad — Partidas | SVG animate-spin | `text-purple-500` | Dentro de tabla, API real | ✅ |
| Contabilidad — Elementos | SVG animate-spin | `text-teal-500` | Dentro de tabla, API real | ✅ |
| Contabilidad — Centro Costo | SVG animate-spin | `text-cyan-500` | Dentro de tabla, API real | ✅ |
| Contabilidad — Informes | SVG animate-spin | `text-indigo-500` | Dentro de tabla, API real | ✅ |
| HR — Empleados | Mock data | — | — | ⚠️ Mock |

**Patrón recomendado (consistente con Inventario):**
- SVG spinner con `animate-spin`, color temático del módulo
- Texto descriptivo debajo: "Cargando [recurso]..."
- Tabla siempre visible como contenedor, loading como overlay interno
- Colores por módulo: azul (inventario), verde (facturación), púrpura (contabilidad), teal (elementos), naranja (activos fijos)

### 14.2 Tabla Vacía — Estado Actual

| Módulo | Tabla visible cuando vacía | Mensaje |
|--------|--------------------------|---------|
| Inventario | Tabla se oculta con `@if (!isLoading())` | No tiene mensaje de vacío explícito |
| Partidas | ✅ Tabla siempre visible, `@empty` block | "No se encontraron partidas..." |
| Elementos | ✅ Tabla siempre visible, `@empty` block | "No hay elementos registrados." |
| Centro de Costo | ✅ Tabla siempre visible, `@empty` block | "No hay centros de costo registrados." |

**Patrón recomendado:** Tabla siempre visible con `@empty` block que muestre mensaje y botón de acción.

### 14.3 Iconos del Sidebar — Estado Actual

| Módulo | Icono Principal | Submenu Icons | Estado |
|--------|----------------|---------------|--------|
| Dashboard | Home | — | ✅ |
| Inventario | Package (naranja) | ArrowDown, ArrowRightLeft, FileText, Warehouse, AlertTriangle | ✅ |
| Facturación | Receipt (verde) | FileText | ✅ |
| Activos Fijos | Building | — | ✅ |
| Contabilidad | Calculator (púrpura) | FileText, List, BookOpen, Layers, Building | ✅ |
| RRHH | Users | — | ✅ |
| Configuración | Settings (naranja) | Users, Cog, Building (dinámico) | ✅ |
| Mensajes | Mail | — | ✅ |

**Nota:** Todos los iconos del sidebar están implementados como SVG inline con `@switch/@case`. El icono `Layers` para Elementos fue añadido recientemente.

### 14.4 Temas de Color por Submódulo Contable

| Submódulo | Color Principal | Gradient Header | Botones | Spinner |
|-----------|----------------|----------------|---------|---------|
| Comprobantes | Amber/Yellow | `from-amber-600 to-yellow-500` | amber | — |
| Informes | Indigo | `from-indigo-600 to-blue-500` | indigo | — |
| Cuentas | Blue | `from-blue-600 to-cyan-500` | blue | — |
| Partidas | Purple | `from-purple-600 to-violet-500` | purple | `text-purple-500` |
| Elementos | Teal | `from-teal-600 to-emerald-500` | teal | `text-teal-500` |
| Centro de Costo | Cyan | `from-cyan-600 to-teal-500` | cyan | — |

---

## 15. PLAN DE IMPLEMENTACION — ESTADO DE EJECUCION (actualizado 12 mayo 2026)

### ✅ Fase 1 — Cimentación Contable (COMPLETADA)
1. [x] Crear entidades backend: `Voucher`, `VoucherLine`, `CostCenter`
2. [x] Crear entidades backend: `FiscalYear`, `AccountingPeriod`
3. [x] Estructura `Voucher` + `VoucherLines` implementada (JournalEntry legacy mantenida)
4. [x] Endpoints CRUD para Vouchers, VoucherLines, CostCenters (30+ endpoints iniciales, ahora 50+)
5. [x] Endpoints para FiscalYears y AccountingPeriods
6. [x] Validación de partida doble en backend (SUM debit = SUM credit por voucher)
7. [x] Frontend `CostCentersComponent` conectado al backend real
8. [x] Frontend `JournalEntriesComponent` conectado al backend real (Vouchers)
9. [x] Frontend `PartidasComponent`, `ElementosComponent`, `ReportsComponent` conectados
10. [x] **NUEVO:** Refactorización del monolítico `AccountingService` en 8 servicios independientes
11. [x] **NUEVO:** Entidades `Elemento`, `Subelement`, `ExpenseType`, `AccountMapping` creadas
12. [x] **NUEVO:** Controller `SubelementsController` independiente
13. [x] **NUEVO:** `VoucherLine` ampliado con campos subcuenta/elemento/subelemento

### ✅ Fase 2 — Automatización Inter-Módulos (ACTIVA para Inventario y Compras — 12/05/2026)
1. [x] Método `VoucherService.createVoucherFromModule(companyId, source, sourceDocumentId, data)` — funcional
2. [x] **Purchases → Contabilidad — ACTIVO** (`purchases.service.ts` genera voucher al crear compra con monto > 0)
3. [x] **Movements → Contabilidad — ACTIVO** (`movements.service.ts` → `generateAccountingVoucher()` para entry/exit/return)
4. [x] **Catálogo de 44 códigos de movimiento cubanos** con mapeo contable automático (`movement-types.catalog.ts`)
5. [x] **Mapeo por categoría**: insumo→183, mercancía→189, producción→188 (Nomenclador cubano 2016)
6. [x] **Vinculación voucher↔movimiento**: `movement.voucherId` se actualiza con el comprobante generado
7. [~] Invoices → Contabilidad (crear/cobrar/anular) — **CÓDIGO EXISTE, PENDIENTE ACTIVACIÓN**
8. [~] FixedAssets → Contabilidad (adquisición/depreciación) — **CÓDIGO EXISTE, PENDIENTE ACTIVACIÓN**
9. [~] HR Payroll → Contabilidad (procesamiento/pago) — **CÓDIGO EXISTE, PENDIENTE ACTIVACIÓN**
10. [x] **NUEVO:** Entidad `AccountMapping` con 12 tipos de mapeo configurable por empresa — **ESTRUCTURA CREADA** (pendiente UI)

**Nota:** La contabilización automática está activa para Movimientos de Inventario y Compras. Invoices, FixedAssets y HR Payroll tienen el código preparado pero pendiente de activación.

### ✅ Fase 3 — Informes Contables Reales (COMPLETADA)
1. [x] Balance de Comprobación (trial-balance)
2. [x] Balance General (balance-sheet)
3. [x] Estado de Resultados (income-statement)
4. [x] Desglose de Gastos (expense-breakdown)
5. [x] Mayor General (general-ledger) y Diario General (general-journal)
6. [x] Análisis por Centro de Costo (cost-center-analysis)
7. [x] KPIs Financieros
8. [x] Frontend `ReportsComponent` conectado al backend real
9. [x] Exportación Excel: Balance Comprobación, Balance General, Estado Resultados, Modelos 5920/5921/5924
10. [ ] Exportación a PDF — **PENDIENTE** (endpoints existen como placeholders)

### ✅ Fase 4 — Refinamiento UI (COMPLETADA + mejoras 26/04)
1. [ ] UI gestión de períodos contables (apertura, cierre) — **PENDIENTE** (backend listo)
2. [x] Submódulo "Partidas" → vista de VoucherLines con filtros y estadísticas
3. [x] Submódulo "Elementos" → agrupación de cuentas por tipo
4. [x] Modal Crear/Editar Comprobante con líneas dinámicas y validación de balance
5. [x] Panel Detalle de Asientos (vista de líneas por comprobante)
6. [x] Toast notifications en JournalEntries
7. [ ] Dashboard contable con indicadores financieros — **PENDIENTE**
8. [ ] Auditoría de cambios contables — **PENDIENTE**
9. [x] **NUEVO:** `FiscalYearsComponent` con UI para crear/cerrar años fiscales
10. [x] **NUEVO:** Filtro de cuentas por level=3 en formulario de comprobantes (excluye grupos/subgrupos)
11. [x] **NUEVO:** Carga de subcuentas por `accountId` corregida en JournalEntries y VoucherLineForm
12. [x] **NUEVO:** `VoucherLineFormComponent` como componente independiente para líneas de comprobante
13. [x] **NUEVO (26/04):** Balance Sheet corregido — `getBalanceSheet()` ahora considera `a.nature` (deudora/acreedora) via `CASE WHEN`
14. [x] **NUEVO (26/04):** Vouchers vinculados a período contable — `createVoucher()` asigna `periodId: period.id`
15. [x] **NUEVO (26/04):** `CAST(account_code AS INTEGER)` reemplazado por `LPAD` lexicográfico en queries de rango
16. [x] **NUEVO (26/04):** Debug logs limpiados en `account.service.ts` y `journal-entries.component.ts`
17. [x] **NUEVO (26/04):** Dead code eliminado (`AccountingComponent` + template)
18. [x] **NUEVO (26/04):** Modelos SIEN (5920/5921/5924) migrados de `accounting.service.ts` a `report.service.ts` (implementaciones funcionales)
19. [x] **NUEVO (26/04):** `getFinancialKPIs()` implementado en `report.service.ts` con ratios financieros reales

### ✅ Fase 6 — Refactorización Módulo Inventario e Integración Contable (COMPLETADA — 12 mayo 2026)

#### 15.6.1 Refactorización del Frontend
1. [x] Ruta `/inventory/entry` eliminada — unificada dentro de `/inventory/movements`
2. [x] Componente monolítico `MovementsListComponent` descompuesto en 3 sub-componentes:
   - `EntryWizardComponent`: Wizard de 2 pasos — selector de tipo de movimiento (44 códigos cubanos filtrados por categoría) → formulario de entrada simple o formulario de compra
   - `ExitFormComponent`: Formulario de salida con selector de código de movimiento por categoría (insumo/mercancía/producción)
   - `TransferFormComponent`: Formulario de transferencia entre almacenes con validación de stock origen
3. [x] Almacenes cargados dinámicamente en filtros desde `ngOnInit()` (anteriormente estáticos)
4. [x] KPIs en dashboard de inventario (`inventory-table.component`): 6 tarjetas con SVG icons — productos totales, existencias, valor total inventario, entradas, sin stock, stock bajo
5. [x] `DecimalPipe` y `formatCurrency()` para formateo de moneda cubana

#### 15.6.2 Optimización Backend
6. [x] **N+1 eliminado** en `findAll()`: sustituido loop de queries individuales por `findByCodes(companyId, productCodes[])` que ejecuta un solo `IN` query
7. [x] `getTransfersByWarehouse()` también usa batch enrichment
8. [x] **Paginación server-side** en movements: `?page=&limit=` → `{ data, meta: { currentPage, itemsPerPage, totalItems, totalPages } }`
9. [x] Fallback backward-compatible: sin parámetros `page`/`limit` retorna array plano

#### 15.6.3 Integración Contable Automática
10. [x] `generateAccountingVoucher()` en `MovementsService` — genera comprobante contable para cada movimiento con monto > 0
11. [x] `movement-types.catalog.ts` con `getAccountingEntryForMovement(code)` — mapea 44 códigos → par débito/crédito según Nomenclador cubano 2016
12. [x] Cuentas contables por categoría: `183` (Materias Primas), `189` (Mercancías), `188` (Producción Terminada)
13. [x] Cuentas de contrapartida: `410` (Ctas por Pagar), `600` (Inversión Estatal), `495` (Sobrantes), `810` (Costo Ventas), `731` (Gastos Materiales), `900` (Ventas), `700` (Producción en Proceso), `620` (Donaciones)
14. [x] `PurchasesService` también genera voucher al crear compra (`createVoucherFromModule`)
15. [x] Movimiento almacena `voucherId` del comprobante generado — trazabilidad bidireccional

#### 15.6.4 Frontend Paginación Offline-First
16. [x] `MovementsService.getMovementsPaginated()` — API con `PaginatedResponse<T>` interface
17. [x] `OfflineFirstService.getMovementsPaginated()` — online: API → cache; offline: IndexedDB con `slice()` para paginación cliente
18. [x] `movements-list.component.ts` consume respuesta paginada con signals (`currentPage`, `totalItems`, `totalPages`)

### ✅ Fase 5 — Testing e Infraestructura de Calidad (COMPLETADO — 26 abril 2026)

#### 15.5.1 Backend Tests (Jest) — 48/48 ✅

| Suite | Archivo | Tests | Estado |
|-------|---------|-------|--------|
| AuthService | `src/auth/auth.service.spec.ts` | 9 | ✅ Passed |
| CompaniesService | `src/companies/companies.service.spec.ts` | 22 | ✅ Passed |
| InventoryService | `src/inventory/inventory.service.spec.ts` | 17 | ✅ Passed |

**Cobertura:** Login/logout, registro, validación JWT, refresh tokens, CRUD empresas, filtrado por tenant, gestión inventario (updateStock, ensureProduct), movimientos, validación de stock insuficiente.

**Configuración:** Jest viene incluido con NestJS (`pnpm test`). Tests utilizan mocks de repositorios TypeORM (`jest.fn()`, `jest.spyOn`).

#### 15.5.2 Frontend Tests (Vitest) — 91/91 ✅

| Suite | Archivo | Tests | Estado |
|-------|---------|-------|--------|
| AuthService | `src/app/core/services/auth.service.spec.ts` | 28 | ✅ Passed |
| CompanyService | `src/app/core/services/company.service.spec.ts` | 22 | ✅ Passed |
| InventoryService | `src/app/core/services/inventory.service.spec.ts` | 25 | ✅ Passed |
| SimpleService (Calculator, Validator, MockHttp) | `src/app/core/services/simple.service.spec.ts` | 16 | ✅ Passed |

**Cobertura:** Lógica de autenticación (roles, sesión, headers, tenant detection, multi-company), URL construction, validación de DTOs, filtrado de inventario, cálculos de stock, ordenamiento, operaciones CRUD mock.

**Configuración:**
- `vitest.config.ts` — jsdom environment, global mocks para browser APIs
- `src/test-setup.ts` — setup global (localStorage mock, window mock)
- Comando: `npx vitest run --reporter=verbose`

**Nota técnica:** Los tests de Angular son *pure logic tests* (sin TestBed/Angular DI) debido a incompatibilidades entre Vitest y Angular testing utilities. Se extraen las clases de lógica de servicio y se prueban de forma independiente. Esto permite probar toda la lógica de negocio sin depender del framework Angular.

#### 15.5.3 Tests de Integración — 6/6 suites ✅

| Suite | Archivo | Tests | Cobertura |
|------|--------|-------|----------|
| Accounting Integration | `test/accounting.integration.spec.ts` | 6 suites | Vouchers, accounts, reports, periods, validation, update |

**Cobertura:** Creación de vouchers con múltiples líneas, jerarquía de cuentas, informes financieros (Trial Balance, Balance Sheet, Income Statement), validación de períodos contables, actualización de vouchers, validación de fechas fuera de año fiscal.

#### 15.5.4 E2E Tests (Cypress) — CONFIGURADO ✅

**Instalación y configuración:**
- [x] Cypress 15.14.0 instalado (`npm install --save-dev cypress`)
- [x] `cypress.config.ts` — baseUrl: localhost:4200, viewportWidth: 1280, defaultCommandTimeout: 10s
- [x] `cypress/tsconfig.json` — TypeScript config para Cypress
- [x] `cypress/support/e2e.ts` — setup global, manejo de uncaught exceptions Angular
- [x] `cypress/support/commands.ts` — custom commands: `login`, `loginByLocalStorage`, `logout`, `mockLoginApi`, `mockCompaniesApi`, `mockInventoryApi`
- [x] `cypress/fixtures/user.json` — datos de prueba para admin, superadmin, contable
- [x] `.gitignore` actualizado para cypress/videos, cypress/screenshots, cypress/downloads
- [x] Scripts npm: `cypress:open`, `cypress:run`, `e2e`

**Specs E2E creados:**

| Spec | Archivo | Tests | Cobertura |
|------|---------|-------|-----------|
| Login Flow | `cypress/e2e/auth/login.cy.ts` | 8 | Login UI, credenciales vacías/inválidas, redirect a dashboard, toggle password, navegación |
| Inventory | `cypress/e2e/inventory/inventory.cy.ts` | 5 | Tabla de inventario, códigos de producto, valores de stock, inventario vacío, error API |
| Navigation | `cypress/e2e/navigation/sidebar.cy.ts` | 3 | Sidebar visible, navegación a inventario, navegación a dashboard |
| Landing | `cypress/e2e/landing/landing.cy.ts` | 4 | Landing page, link a login, redirect rutas protegidas (dashboard, inventory) |

**Pendiente ejecución:**
- [ ] Descargar binary de Cypress (en progreso, ~350MB)
- [ ] Ejecutar specs contra frontend + backend real
- [ ] Flujo de facturación
- [ ] Contabilidad: crear comprobante con partida doble
- [ ] Cambio de empresa (multi-tenant)
- [ ] Integrar en CI/CD pipeline

#### 15.5.4 Pendiente Testing

- [ ] Tests de componentes Angular (requiere configurar Angular Testing Library o migrar a Jasmine/Karma)
- [ ] Tests de guards y interceptors
- [ ] Tests de integración backend (con base de datos de prueba)
- [ ] Cobertura de código (coverage reports)
- [ ] CI/CD pipeline con ejecución automática de tests

### 15.1 Credenciales de Seed (Desarrollo)

| Email | Contraseña | Rol | Empresa |
|-------|-----------|-----|--------|
| admin@teneduriagarcia.com | Admin1234 | superadmin | Teneduria Garcia (owner) |
| contable@teneduriagarcia.com | Contable1234 | user | Teneduria Garcia |
| admin@nexum.com | 1234 | admin | Empresa Demo S.A. |

---

---

## 16. ESTADO DE CERTIFICACIÓN CUBANA

### 16.1 Resoluciones Aplicables

El sistema NEXUM debe cumplir 4 resoluciones para obtener certificación como software contable-financiero en Cuba:

| Resolución | Emisor | Año | Puntuación (12/07/2026) |
|-----------|--------|-----|-------------------|
| 340/2004 (Normas Contables) | MFP | 2004 | 98/100 |
| Conjunta (Requisitos TI) | MFP + MINCOM | 2004 | 96/100 |
| 12/2005 (Req. Informáticos) | MINCOM | 2005 | 92/100 |
| 166/2017 (Seguridad/Calidad) | MINCOM | 2017 | 96/100 |
| **PROMEDIO GLOBAL** | | | **96/100** |

### 16.2 Fortalezas del Sistema

- ✅ Nomenclador cubano 2016 completo (390 cuentas) en `seed-accounts-2016.ts`
- ✅ Contabilización automática desde compras, movimientos y facturas (AFT, nómina y pagos con código preparado)
- ✅ 44 códigos de movimiento cubanos + modelos SC-2-xx
- ✅ Costo Promedio Ponderado según Res. 235-2005 en `inventory-warehouse.service.ts`
- ✅ 5 Modelos SIEN (5920/5921/5922/5923/5924) + Flujo de Efectivo con PDF/Excel
- ✅ Libro Diario y Libro Mayor PDF al cierre del ejercicio fiscal
- ✅ Sistema de auditoría global con `AuditInterceptor` + `ImmutableAuditLog`
- ✅ RBAC con 4 roles + JWT + MFA/TOTP + refresh tokens + CSRF + Helmet + rate limiting
- ✅ 464 tests automatizados + CI/CD con GitHub Actions (5 jobs + Trivy security scan)
- ✅ PWA offline-first (diferenciador competitivo)
- ✅ Backup automático (cron diario 2AM + semanal) + DRP documentado
- ✅ Cifrado AES-256-GCM + HTTPS/Nginx + IdleTimeout 30min
- ✅ Conciliación bancaria + Presupuesto + CxC/CxP/Caja + Capital de Trabajo

### 16.3 Gaps Críticos para Certificación — ESTADO ACTUALIZADO (12/07/2026)

| # | Gap Original | Resolución Afectada | Estado |
|---|-----|---------------------|------------|
| 1 | No hay certificación MINCOM | Conjunta 2004, 12/2005 | 🟡 Pendiente — requiere trámite externo |
| 2 | No hay impresión registros al cierre | Conjunta 2004 | ✅ RESUELTO — `closeFiscalYear()` genera Libro Diario/Mayor PDF |
| 3 | No hay MFA | 166/2017 | ✅ RESUELTO — `MfaService` + TOTP implementado |
| 4 | 2 Controllers sin guard | 166/2017 | ✅ RESUELTO — 35/35 controllers con `@UseGuards(JwtAuthGuard)` |
| 5 | Logs auditoría se borran | Conjunta 2004 | ✅ RESUELTO — `ImmutableAuditLog` entity, cleanup eliminado |
| 6 | Sin política de contraseñas | 166/2017 | ✅ RESUELTO — `PasswordPolicyService` (min 8, mayúscula, minúscula, número, especial) |
| 7 | Sin backup automatizado | 166/2017 | ✅ RESUELTO — `BackupSchedulerService` cron diario 2AM + semanal domingo 3AM |
| 8 | Faltan SIEN 5922/5923 | 340/2004 | ✅ RESUELTO — 5 modelos SIEN completos (5920/5921/5922/5923/5924) |
| 9 | Sin cifrado datos BD | 166/2017 | ✅ RESUELTO — `EncryptedTransformer` AES-256-GCM |
| 10 | Sin manual de usuario | Conjunta 2004 | ✅ RESUELTO — `docs/MANUAL_USUARIO.md` + `docs/MANUAL_ADMINISTRADOR.md` |

**Resultado: 9/10 gaps resueltos.** Solo queda pendiente el trámite formal de certificación MINCOM (proceso externo).

### 16.4 Pendientes Menores (no bloquean certificación)

| # | Pendiente | Prioridad |
|---|-----------|-----------|
| 1 | Trámite formal certificación MINCOM | 🟡 Externo |
| 2 | Tests para módulos nuevos (budget, bank-reconciliation) | 🟢 Baja |
| 3 | Rotación periódica JWT_SECRET | 🟢 Baja |
| 4 | Cache de reportes pesados | 🟢 Baja |
| 5 | Vacaciones/licencias en RRHH | 🟢 Baja |
| 6 | Email real (Nodemailer/SendGrid) | 🟢 Baja |
| 7 | Integración ONAT | 🟢 Baja |
| 8 | Validación de DTOs en endpoints `body: any` | 🟢 Baja |
| 9 | Ajustes finales UX en órdenes de compra/conteo físico | 🟢 Baja |

**Nota (12/07/2026):** La contabilización automática desde compras, movimientos y facturas está **ACTIVA** y usa `AccountMappingService` con resolución de cuentas analíticas. El módulo de finanzas está conectado (CxC, CxP, bancos, pagos, caja y conciliación). El frontend y backend compilan sin errores. El sistema está listo para pruebas de contabilidad y ajustes finos de UX.

→ **Documento de referencia completo:** `ANALISIS_CUMPLIMIENTO_RESOLUCIONES_CUBANAS.md`  
→ **Auditoría de módulos:** `docs/AUDITORIA_MODULOS_25052026.md`  
→ **TODO detallado:** `docs/TODO_CERTIFICACION_COMPLETO.md` (17/17 ítems completados)

---

**Última actualización: 12 de julio de 2026 (post-integración inventario-finanzas y contabilización por lote)**  
**Estado: OPERATIVO — Módulos core conectados y compilando. Puntuación global: 96/100. 17/17 ítems del TODO completados. 464 tests. CI/CD con GitHub Actions. Build frontend production exitoso. Servicios frontend↔backend verificados.**
