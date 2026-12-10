# Deuda Técnica — NEXUM TG / MIDAS

**Última actualización:** sesión de hardening (post-commit `e484731`)
**Estado:** pendiente de trabajar cuando se retomen las validaciones de negocio

---

## Completado ✅

| Item | Detalle |
|---|---|
| `console.log` en JwtAuthGuard | Reemplazado por `LoggerService` (`src/common/logger.service`), nivel debug/warn. Bug corregido: `ForbiddenException` del tenant check ya no se traga como 401 |
| `avgQueryTime` hardcodeado | Media exponencial real del probe `SELECT 1` a DB en `monitoring.service.ts` |
| Endpoints `/monitoring/*` públicos | 5 endpoints con JWT + Roles(superadmin/admin); `/metrics/prometheus` con Bearer `METRICS_TOKEN` |
| Token de setup en logs | `users.service.ts` ya no loguea `setupToken` |
| SQLi en `sortBy` | Allowlist en `pagination.service.ts` y `voucher.service.ts` |
| Auditoría | `userName` corregido, `PASSWORD_CHANGE` dedicado, old/new values, `sessionId` vía `jti` del JWT |
| `synchronize` | Verificado: default `false`, solo activo con `DB_SYNCHRONIZE=true` |

---

## Pendiente ⬜ (en orden sugerido)

### 1. DTOs con class-validator — ~20-25 archivos, ~50 firmas

**Estado parcial:** `src/suppliers/dto/supplier.dto.ts` creado ✅ pero el controller/service
aún usan `body: any` — falta cablear las firmas.

- `ValidationPipe({ transform: true, whitelist: true })` ya es global en `main.ts:71`
- **Beneficio clave:** `whitelist: true` descarta campos extra del body → cierra
  mass-assignment (un cliente podría mandar `companyId`/`id` en el body)

**Inventario de `@Body() body: any` en controllers (33 endpoints):**

| Controller | Endpoints | DTOs estimados |
|---|---|---|
| `finance.controller.ts` | 19 | ~8 (receivable, payable, bank-account, bank-transaction, payment, cash-register, cash-movement, customer) |
| `purchases.controller.ts` | 4 | ~3 |
| `physical-count.controller.ts` | 2 | 1-2 |
| `material-requests.controller.ts` | 2 | 1-2 |
| `products.controller.ts` | 2 | 1 |
| `accounting.controller.ts` | 1 | 1 |
| `warehouse-returns.controller.ts` | 1 | 1 |
| `purchase-orders.controller.ts` | 1 | 1 |
| `messages.controller.ts` | 1 | 1 |
| `suppliers.controller.ts` | 2 | ✅ hecho (falta cablear) |

**Services con `data: any` (~37 firmas):**
- `finance.service.ts`: 26 — la mayoría se resuelven con los mismos DTOs de arriba
- `voucher.service.ts` (`updateVoucher`), `budget.service.ts` (2), `elemento.service.ts` (2), `purchase-orders.service.ts` (1)

**Baja prioridad (no son bodies):**
- `filters?: any` en services (query params) — `accounting/report.service.ts`,
  `movements.service.ts`, `suppliers.service.ts` — tipar con interfaces o dejar
- `cache.service.ts` `set(key, value: any)` — infra genérica, dejar
- Helpers privados de `finance.service.ts` — heredan el tipo del DTO padre

**Orden sugerido al retomarlo:**
1. Cablear suppliers (DTO ya existe)
2. CRUDs simples: products, purchase-orders, warehouse-returns, material-requests, physical-count
3. Finance (el más complejo: payments con allocations, cash movements por tipo)
4. `filters` y helpers internos al final

---

### 2. Métricas en memoria → `prom-client`

- `MonitoringService` guarda contadores en RAM → con N réplicas los datos se dividen
- **Solución estándar:** `prom-client` (librería de facto en Node)
  - Histogramas de latencia por ruta, contadores de errores, gauges de memoria
  - `/metrics/prometheus` ya existe → solo cambiar la generación del formato
- `RedisCacheModule` ya está importado en `app.module` → respuesta lista para
  la pregunta de entrevista "¿y si escalas?": métricas en Redis o exporter dedicado
- Alternativa más simple: `prom-client` con registro default en proceso único
  (suficiente para demo single-instance, igual que ahora pero con formato estándar)

---

### 3. Tests e2e de flujos críticos

- Hay ~464 tests pero mayormente de servicios aislados
- Faltan e2e: **login → crear invoice → verificar voucher + stock**
- Infra: NestJS `Test.createTestingModule` + supertest, o Playwright para frontend
- Prioridad: 2-3 flujos end-to-end > más tests unitarios

---

### 4. Frontend — limpieza menor

- Lógica de roles duplicada entre guards (extraer a un guard/interceptor compartido)
- Algunos componentes con template inline → viola `AGENTS.md` (template en `.html`)
- Prioridad baja, cosmético

---

### 5. Deploy demo (fuera de deuda técnica, pero en roadmap)

- `docker-compose.yml` ya existe (postgres + backend + frontend + nginx)
- Opciones: Render/Railway (gratis/barato) o VPS con compose
- Exportar dashboard Grafana como `monitoring/grafana-dashboard.json`
- Alertas Grafana (health=0, error rate alto)
- README con screenshots + credenciales demo

---

## Notas para la entrevista

- Las métricas en memoria + plan `prom-client`/Redis es una buena respuesta a
  "¿cómo escalarías esto?"
- El `whitelist: true` del ValidationPipe + DTOs es la respuesta a
  "¿cómo previenes mass-assignment?"
- Hash-chain de auditoría + `verifyIntegrity()` es diferenciador fuerte (RC 2004)