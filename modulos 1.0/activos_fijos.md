# Auditoría del Módulo de Activos Fijos (AFT) — NEXUM_TG

**Fecha:** 18/08/2026 (revisión y corrección de la auditoría del 13/08/2026)  
**Auditor:** Cascade (IA de desarrollo)  
**Carpeta revisada:** `NEXUM_TG_backend/nexum/src/fixed-assets`  
**Frontend relacionado:** `NEXUM_TG_frontend/nexum/src/app/modules/fixed-assets`  
**Norma de referencia:** NCC Cuba — Res. 235-2005 MFP, Res. 340/2019 MFP, Nomenclador de Cuentas 2016

---

## 1. Resumen ejecutivo

El módulo de Activos Fijos Tangibles (AFT) implementa el ciclo de vida del activo con más alcance del que reflejaba la auditoría anterior: **alta (compra, donación, sobrante), depreciación mensual por centro de costo, mejora capitalizable, avalúo/revalorización, traspaso entre dependencias, baja por 7 conceptos, resolución de faltantes/sobrantes en investigación, actas oficiales en PDF y áreas de responsabilidad**. Está conectado con **Contabilidad** (comprobantes automáticos vía `VoucherService`), **Finanzas** (CxP, CxC, transacciones bancarias) y **RRHH** (responsable material).

Desde la versión auditada se añadió además la **selección manual de cuentas del Nomenclador** en los modales de alta, baja y traspaso, de modo que el usuario decide la cuenta en lugar de depender del mapeo por defecto.

**Puntuación real:** 8.0 / 10 (la nota anterior de 8.5 no contemplaba los defectos detectados en depreciación acumulada, estado `fully_depreciated`, paginación del frontend y borrado sin reversión contable).

---

## 2. Alcance

Se auditó código realmente existente:

Backend:

- `src/fixed-assets/fixed-assets.service.ts` (2 279 líneas)
- `src/fixed-assets/fixed-assets.controller.ts`
- `src/fixed-assets/fixed-assets.module.ts`
- `src/fixed-assets/dto/fixed-asset.dto.ts`, `dto/fixed-asset-validator.ts`
- `src/fixed-assets/README.md`
- `src/entities/fixed-asset.entity.ts`, `fixed-asset-area.entity.ts`, `fixed-asset-inventory.entity.ts`, `depreciation-catalog.entity.ts`, `depreciation-history.entity.ts`
- `src/seeds/depreciation-catalog-cuba.seed.ts`, `src/shared/mock-data.ts`
- `src/accounting/account-mapping.service.ts`, `src/accounting/voucher.service.ts`, `src/seed-accounts-2016.ts`

Frontend:

- `src/app/modules/fixed-assets/fixed-assets.component.ts` (951 líneas) y `.html` (1 037 líneas)
- `src/app/core/services/fixed-assets.service.ts`, `core/services/accounting.service.ts`
- `src/app/models/fixed-assets.models.ts`

> **Nota:** la carpeta `modules/fixed-assets/submodules/` existe pero está **vacía**; todo el módulo vive en un único componente.

---

## 3. Funcionamiento observado

### 3.1 Catálogo de depreciación

- Entidad `DepreciationCatalog` almacena grupos, subgrupos y tasas por compañía.
- `getDepreciationRateFromCatalog` obtiene la tasa al crear el activo y `create()` **rechaza el alta** si la tasa no existe o es `≤ 0`.
- **Corrección respecto a la auditoría anterior:** el auto-seed de `getDepreciationCatalog()` **no** usa `src/seeds/depreciation-catalog-cuba.seed.ts`. Ese archivo existe pero **no está importado en ningún punto del proyecto (código muerto)**. El catálogo que realmente se siembra proviene de `mockDepreciationCatalog` en `src/shared/mock-data.ts`, que sí contiene el desglose cubano detallado (Grupo 1 Edificaciones 3–6 %, Grupo 2 Muebles/oficina 10–25 %, Grupo 3 Equipos no tecnológicos 6–20 %, etc.).
- El seed no usado define tasas más gruesas (edificaciones 3 %, maquinaria 10 %, transporte 15 %, informática 25 %) y **contradice** los grupos del catálogo activo.

### 3.2 Alta de activo fijo

- Concepto de alta parametrizado: `compra`, `donacion`, `sobrante`.
- Crea el activo con `status = active`, `currentValue = acquisitionValue`, `accumulatedDepreciation = 0`.
- Toda el alta corre dentro de `dataSource.transaction(...)`: si falla el comprobante, **no queda activo registrado**.
- Genera registro en `FixedAssetInventory` (dentro de la misma transacción).
- **Comprobante contable** según concepto:

| Concepto | Débito | Crédito |
|---|---|---|
| Compra | `240` AFT | `410` Cuentas por Pagar |
| Donación | `240` AFT | `620` Donaciones Recibidas-Nacionales |
| Sobrante | `240` AFT | `555` Sobrantes en Investigación |

- Si el usuario elige cuentas en el modal (`assetAccountCode` / `counterpartAccountCode`), **esas cuentas tienen prioridad** sobre `AccountMappingService`.
- Genera **Cuenta por Pagar** solo cuando el alta es por **compra** (vencimiento a 30 días).
- Si se envía `supplierId`, vincula al proveedor real (`businessName`, `nit`); si no existe, devuelve `accountingWarning` y usa proveedor genérico.
- El alta por **sobrante** deja el activo con `investigationType = 'surplus'` y `investigationStatus = 'pending'` (no reconoce ingreso automáticamente).

### 3.3 Depreciación

- `calculateMonthlyDepreciation` aplica línea recta sobre el valor bruto: `acquisitionValue × rate / 100 / 12`, topando el acumulado en `acquisitionValue`.
- **Idempotente**: consulta `DepreciationHistory` por `(companyId, year, month)` y omite activos ya procesados; `calculateAnnualDepreciation` reutiliza esa lógica mes a mes.
- Comprobante con el gasto enrutado por **tipo de centro de costo**:
  - `production` → `700-0020` (Gastos del Período — Producción en Proceso)
  - `associated` → `731` (Gastos Asociados a la Producción)
  - resto/sin centro → `822` (Gastos Generales y de Administración)
  - Crédito único: `375` (Depreciación Acumulada de AFT)
- Las líneas de gasto llevan `costCenterId` y `subelement: '70100'` (subelemento **fijo, no parametrizable**).
- Fecha del comprobante: **día 28 fijo** del mes procesado (`${year}-${month}-28`).
- Actualiza `accumulatedDepreciation`, `currentValue`, persiste `DepreciationHistory` y resincroniza el inventario AFT.
- En la baja se usa el `accumulatedDepreciation` real del activo para el asiento.

### 3.4 Mejora capitalizable (no documentada antes)

- `addImprovement()` incrementa `acquisitionValue` y `currentValue` del activo.
- Comprobante: Débito `240` / Crédito `110` (si se paga por banco) o `410` (si queda obligación).
- Genera `BankTransaction` o `AccountPayable` según el caso.
- Rollback del valor del activo si falla el comprobante.
- **Solo backend usable:** el botón del menú fue eliminado del frontend, por lo que el modal `showImprovementModal` y `openImprovementModal()` existen pero **son inalcanzables desde la UI**.

### 3.5 Baja de activo

- Soporta **7 conceptos**: `faltante`, `deterioro`, `venta`, `devolucion_compra`, `obsolescencia`, `rotura`, `donacion`.
- El frontend expone actualmente solo 5 (se retiraron `obsolescencia` y `rotura` del menú por decisión funcional); el backend y el DTO siguen aceptándolos.
- Estructura del asiento: Débito `375` por lo depreciado + débito de la contrapartida por el valor neto + Crédito `240` por el valor bruto.

| Concepto | Contrapartida del valor neto |
|---|---|
| Venta | `135-0020`/tesorería por el importe + `950` ganancia o `845` pérdida |
| Faltante | `332` Faltantes de Bienes en Investigación |
| Devolución de compra | `410` por la parte no pagada + `335` por la parte ya pagada |
| Donación entregada | `626` Donaciones Entregadas-Nacionales |
| Deterioro / obsolescencia / rotura | `845` Gastos por Pérdidas |

- **Venta:** genera `BankTransaction` si hay `bankAccountId`, o `AccountReceivable` a 30 días si es a crédito.
- **Devolución de compra:** localiza la CxP por `purchaseNumber = assetCode`, la reduce o cancela, y si la compra ya estaba pagada crea una CxC contra el proveedor.
- **Faltante:** deja `investigationStatus = 'pending'` con el importe en `332`.
- Devuelve `pendingActions[]` con las acciones que la norma deja al contador (factura de venta, resolución del faltante, CxC por devolución). El frontend **sí** muestra el primer aviso.
- Rollback completo del activo si falla el comprobante.

### 3.6 Resolución de faltantes y sobrantes (no documentada antes)

- `findPendingInvestigations()` lista las investigaciones abiertas; el frontend muestra un contador en el botón “Investigaciones”.
- `resolveInvestigation()` permite resolución **parcial** (valida que el importe no exceda el saldo):
  - Faltante → responsable: Débito `335` / Crédito `332` + genera CxC.
  - Faltante → pérdida: Débito `845` / Crédito `332`.
  - Sobrante → ingreso: Débito `555` / Crédito `950`.
- Valida coherencia: un faltante no puede resolverse como ingreso y un sobrante solo como ingreso.

### 3.7 Avalúo / Revalorización

- **Corrección respecto a la auditoría anterior:** ya **no** se usan `846`/`845`. El código usa la cuenta patrimonial **`613` Revalorización de Activos Fijos Tangibles** (naturaleza mixta del Nomenclador 2016):
  - Superávit: Débito `240` / Crédito `613`.
  - Déficit: Débito `613` / Crédito `240`.
- Ajusta `acquisitionValue` por la diferencia y **recalibra** `accumulatedDepreciation` para mantener `currentValue = acquisitionValue - accumulatedDepreciation`.
- Rollback **parcial** si falla el comprobante: restaura `currentValue` pero **no** `acquisitionValue` ni `accumulatedDepreciation` (defecto real, ver hallazgos).

### 3.8 Traspaso entre dependencias

- **Corrección respecto a la auditoría anterior:** la cuenta puente por defecto es **`696` Operaciones entre Dependencias**, no `699`.
- Comprobante de **salida** (origen): Débito `696` por el valor neto + Débito `375` por lo depreciado + Crédito `240` por el valor bruto.
- Comprobante de **entrada** (destino): Débito `240` + Crédito `375` + Crédito `696`.
- El usuario puede seleccionar `assetAccountCode` y `transferAccountCode` desde el modal.
- **Cambia el `companyId` del mismo registro** en lugar de dar de baja en origen y crear el activo en destino.
- Rollback de `companyId`, ubicación y responsable si falla el comprobante de entrada.
- Sincroniza `FixedAssetInventory` en ambas entidades (origen con estado `transferred`).

### 3.9 Actas oficiales (no documentadas antes)

- `generateActa(companyId, id, type)` con `type ∈ {baja, recepcion}` produce PDF con `pdf-lib`:
  - **Acta de Baja de AFT** (exige `status = 'disposed'`).
  - **Acta de Entrega/Recepción de AFT**.
- Incluye entidad, código, grupo/subgrupo, área, centro de costo, valores, tasa, concepto, texto legal con referencia a la Res. 235/2005 y tres bloques de firma (entrega, aprueba/recibe, contabilidad).
- Endpoint: `GET /fixed-assets/:id/acta/:type`; el frontend lo descarga desde la tabla.

### 3.10 Áreas de AFT (no documentadas antes)

- Entidad `FixedAssetArea` con CRUD completo (`GET/POST/PUT/DELETE /fixed-assets/areas`).
- Vista dedicada en el frontend (`view = 'areas'`), enlazada al activo vía `areaId`.

### 3.11 Inventario AFT

- `FixedAssetInventory` guarda copia desnormalizada: valor de adquisición, depreciación acumulada, valor contable, vida útil total y restante, responsable, ubicación, estado.
- Se sincroniza en create, update, dispose, improvement, transfer y proceso de depreciación.
- La vida útil restante se deriva del valor contable actual y la tasa, por lo que **sí** absorbe mejoras y revalorizaciones.
- Los errores de sincronización se registran en log pero **no interrumpen** la operación (decisión consciente, no bloqueante).

### 3.12 Reportes y exportación

- `GET /fixed-assets/statistics`: totales de activos, activos/bajas, valor de adquisición, valor actual y depreciación.
- `GET /fixed-assets/accumulated-depreciation?year=&month=`: detalle por activo + resumen por grupo + totales.
- `GET /fixed-assets/export/excel` (ExcelJS) y `/export/pdf` (pdf-lib).

### 3.13 Frontend

- Componente único con signals y `computed`, formularios reactivos y modales compartidos (`ModalComponent`).
- Menús desplegables por concepto: **Altas** (3), **Bajas** (5 visibles), **Movimientos internos** (Avalúo, Traspasos) e **Investigaciones** con badge.
- Selectores de cuentas del Nomenclador filtrados: AFT por prefijo `24`, traspaso por `696`, contrapartidas con todas las cuentas de nivel 3.
- Soporte **offline-first** (`OfflineFirstService`) con fallback local y avisos por toast.
- Descarga de actas, exportación y proceso de depreciación desde la UI.

---

## 4. Relaciones con otros módulos

### 4.1 Contabilidad

**Conexión:** fuerte.

- Las 7 operaciones contables (alta, depreciación, mejora, avalúo, traspaso salida, traspaso entrada, baja, resolución de investigación) generan comprobante vía `VoucherService.createVoucherFromModule`.
- Usa `AccountMappingService` con **13 tipos de mapeo específicos de AFT** y valores por defecto del Nomenclador 2016.
- El usuario puede **sobrescribir** las cuentas desde los modales de alta, baja y traspaso.
- Depreciación contabilizada por centro de costo con `costCenterId` en la línea.

### 4.2 Finanzas

**Conexión:** fuerte.

- **Adquisición:** crea `AccountPayable`.
- **Baja por venta a crédito:** crea `AccountReceivable`.
- **Baja por venta con pago bancario:** crea `BankTransaction`.
- **Depreciación:** no genera movimiento financiero (es solo contable), lo cual es correcto.

### 4.3 Recursos Humanos

**Conexión:** media.

- El activo tiene `employeeId` como responsable material y `costCenterId` como centro de costo.
- Se resuelve el nombre del empleado en `create`, `update` y en el traspaso (valida que el empleado pertenezca a la entidad destino).
- El **Acta de Entrega/Recepción** formaliza el traspaso de responsabilidad material.
- No existe todavía un submayor de custodia por trabajador ni control de firmas digitales.

### 4.4 Inventario

**Conexión:** indirecta.

- `FixedAssetInventory` es una tabla propia del módulo AFT, no relacionada con `inventory_warehouses`.
- La compra del AFT no pasa por el almacén (correcto: el AFT no es inventario), pero tampoco existe el flujo “290 Adquisición de AFT Nuevos → 240” por etapas.

### 4.5 Auditoría y seguridad

**Conexión:** fuerte.

- `AuditService.log()` en create, update, delete, dispose, improvement, revalue, transfer y resolveInvestigation, con `oldValues`/`newValues`.
- Todos los endpoints protegidos por `JwtAuthGuard` + `RolesGuard` (`SUPERADMIN`, `ADMIN`, `USER`).
- Aislamiento multi-tenant: todas las consultas filtran por `companyId` obtenido de `getCompanyId(req)`.

---

## 5. Fortalezas

1. **Ciclo de vida más completo de lo documentado:** alta por 3 conceptos, depreciación, mejora capitalizable, avalúo, traspaso, baja por 7 conceptos, investigaciones y actas.
2. **Contabilización automática** en cada etapa con cuentas parametrizables y ahora **seleccionables por el usuario**.
3. **Idempotencia real** en depreciación mensual y anual, respaldada en `DepreciationHistory`.
4. **Transacción de base de datos** en el alta y **rollback explícito** en baja, mejora y traspaso.
5. **Auditoría completa** en las 8 operaciones mutantes.
6. **Actas oficiales en PDF** con texto legal y bloques de firma.
7. **Faltantes y sobrantes no se resuelven automáticamente** (respeta que es decisión administrativa) y admiten resolución parcial.
8. **`pendingActions[]`** informa al contador lo que la norma no permite automatizar.
9. **Centro de costo** en depreciación, con enrutamiento a 700-0020 / 731 / 822.
10. **Modo offline** en el frontend.

---

## 6. Hallazgos / Riesgos

### CRÍTICO

1. **`getAccumulatedDepreciationReport()` no usa la depreciación real registrada**

   El reporte de depreciación acumulada **recalcula teóricamente** `monthlyDepreciation × mesesTranscurridos` en lugar de leer `DepreciationHistory` o el `accumulatedDepreciation` del activo. Consecuencias: si un mes no se procesó, el reporte lo muestra como si sí; y si hubo mejoras o revalorizaciones, el reporte **no cuadra con el mayor de la cuenta 375**. Es el defecto de cumplimiento más grave del módulo, porque este es el modelo que se presenta ante auditoría.

2. **El estado `fully_depreciated` nunca se asigna**

   `processMonthlyDepreciation()` deja el activo en `active` aunque `currentValue` llegue a 0. El enum existe en ambas entidades y el frontend lo filtra, pero **ningún código lo establece**. Los activos totalmente depreciados quedan indistinguibles de los depreciables.

3. **`remove()` borra el activo sin reversión contable**

   `DELETE /fixed-assets/:id` hace `softRemove` y registra auditoría, pero **no valida si el activo tiene comprobantes ni reversa el asiento de alta**. Un activo contabilizado puede desaparecer del registro dejando el saldo en `240`. Debería bloquearse (obligando a usar la baja) o generar el asiento de reversión.

### ALTO

4. **El frontend solo ve los primeros 50 activos**

   El backend pagina por defecto con `limit = 50`, pero `FixedAssetsService.getFixedAssets()` **no envía `page` ni `limit`** y descarta el objeto `pagination`. Con más de 50 AFT el listado, los totales de las tarjetas y las exportaciones desde la UI quedan **incompletos sin ningún aviso**.

5. **Rollback incompleto en el avalúo**

   Si falla el comprobante, `revalueAsset()` restaura `currentValue` pero deja `acquisitionValue` y `accumulatedDepreciation` ya modificados, dejando el activo descuadrado. Además no está envuelto en una transacción de BD como sí lo está el alta.

6. **El déficit de revalorización siempre va a patrimonio (`613`)**

   La NCC cubana admite debitar `613` hasta agotar el superávit previamente acreditado del mismo activo; el exceso debe ir a gasto (`845`). El código **no controla ese límite**, por lo que puede generar un saldo deudor indebido en la cuenta patrimonial.

7. **El traspaso muta el `companyId` del mismo registro**

   No queda un registro histórico del activo en la entidad de origen (solo el `FixedAssetInventory` con estado `transferred`). Para el submayor de AFT por entidad, lo correcto es dar de baja en origen y crear el activo en destino conservando la trazabilidad.

### MEDIO

8. **Seed de catálogo cubano no utilizado (código muerto y contradictorio)**

   `src/seeds/depreciation-catalog-cuba.seed.ts` no se importa en ningún módulo. El catálogo real proviene de `mockDepreciationCatalog`. Mantener dos catálogos con grupos y tasas distintos es un riesgo de configuración.

9. **La depreciación se aplica desde el propio mes del alta**

   `calculateMonthlyDepreciation()` solo excluye meses anteriores a la fecha de adquisición, por lo que deprecia el mes del alta completo, sin prorrateo. La práctica cubana habitual es comenzar el mes siguiente a la incorporación.

10. **Parámetros contables fijos en la depreciación**

    Fecha del comprobante fijada al día 28 y `subelement: '70100'` hardcodeado. En febrero el día 28 puede no ser el último día del mes y el subelemento debería depender del tipo de gasto.

11. **Mejora capitalizable inaccesible desde la UI**

    El backend, el DTO, el endpoint y el modal existen, pero se retiró el botón que lo abría. Funcionalidad muerta en el frontend.

12. **`UpdateFixedAssetDto` declara campos que el servicio ignora**

    El DTO acepta `assetCode`, `groupNumber`, `subgroup`, `acquisitionValue`, `acquisitionDate`, pero `update()` no los aplica. El usuario puede enviarlos y recibir un 200 sin que nada cambie (falso positivo). Positivo: impide alterar el valor de adquisición, lo cual es correcto contablemente, pero debería rechazarse explícitamente.

13. **`accountingWarning` del alta no se muestra**

    `create()` devuelve `accountingWarning` (p. ej. proveedor inexistente), pero `onSubmit()` del frontend lo ignora. En la baja sí se muestran los `pendingActions`.

### BAJO

14. **Solo moneda CUP.** Todas las CxP/CxC y comprobantes se fijan en `'CUP'`; no hay tratamiento de divisa ni de MLC.
15. **Actas sin número consecutivo ni comisión de peritaje.** La Res. 235/2005 exige comisión de baja; el acta trae solo tres firmas genéricas y no lleva folio.
16. **`getStatistics()` no cuenta `fully_depreciated`** ni distingue traspasados (derivado del hallazgo 2).
17. **`FixedAssetInventory` acumula un registro por activo, no un histórico por período**, pese a tener campo `reportDate`.
18. **`src/fixed-assets/README.md` está desactualizado y documenta cuentas incorrectas:** indica adquisición contra `460/104` (real: `410`), depreciación con débito `842` y crédito `241` (real: `700-0020`/`731`/`822` contra `375`), y revalorización con `846`/`845` (real: `613`). También omite mejora capitalizable, investigaciones, actas y áreas, y afirma que se usa `synchronize: true`. Debe alinearse con este informe.

---

## 7. Recomendaciones

| # | Recomendación | Prioridad | Estado |
|---|---------------|-----------|--------|
| 1 | Sembrar `DepreciationCatalog` con tasas cubanas por grupo. | Alta | ✅ Hecho (vía `mockDepreciationCatalog`) |
| 2 | Validar `depreciationRate > 0` antes de guardar un activo. | Alta | ✅ Hecho |
| 3 | Almacenar `accumulatedDepreciation` y depreciar línea recta sobre `acquisitionValue`. | Crítica | ✅ Hecho |
| 4 | Vincular proveedor real en la adquisición. | Media | ✅ Hecho |
| 5 | Parametrizar la cuenta de traspaso entre dependencias. | Media | ✅ Hecho (mapeo `696` + selección manual) |
| 6 | Evitar duplicados en `calculateAnnualDepreciation`. | Media | ✅ Hecho |
| 7 | Vida útil restante considerando revalorizaciones. | Baja | ✅ Hecho |
| 8 | Permitir selección manual de cuentas en alta, baja y traspaso. | Alta | ✅ Hecho |
| 9 | Actas oficiales de baja y de entrega/recepción en PDF. | Alta | ✅ Hecho |
| 10 | Flujo de faltantes/sobrantes en investigación (332/555). | Alta | ✅ Hecho |
| 11 | **Basar el reporte de depreciación acumulada en `DepreciationHistory`/`accumulatedDepreciation`.** | Crítica | 🕐 Pendiente |
| 12 | **Asignar `fully_depreciated` cuando `currentValue` llegue a 0.** | Crítica | 🕐 Pendiente |
| 13 | **Bloquear `DELETE` de activos contabilizados o generar reversión.** | Crítica | 🕐 Pendiente |
| 14 | **Enviar `page`/`limit` desde el frontend y paginar el listado.** | Alta | 🕐 Pendiente |
| 15 | Envolver el avalúo en transacción y completar el rollback. | Alta | 🕐 Pendiente |
| 16 | Limitar el débito a `613` al superávit previo y enviar el exceso a `845`. | Alta | 🕐 Pendiente |
| 17 | Traspaso como baja en origen + alta en destino (trazabilidad por entidad). | Alta | 🕐 Pendiente |
| 18 | Eliminar el seed de catálogo no usado o cablearlo como única fuente. | Media | 🕐 Pendiente |
| 19 | Iniciar la depreciación el mes siguiente al alta. | Media | 🕐 Pendiente |
| 20 | Fecha del comprobante = último día real del mes; subelemento parametrizable. | Media | 🕐 Pendiente |
| 21 | Restituir el acceso a Mejora capitalizable o retirar su código del frontend. | Media | 🕐 Pendiente |
| 22 | Depurar `UpdateFixedAssetDto` o rechazar campos no editables. | Media | 🕐 Pendiente |
| 23 | Mostrar `accountingWarning` del alta en la UI. | Baja | 🕐 Pendiente |
| 24 | Numeración consecutiva y comisión de peritaje en las actas. | Baja | 🕐 Pendiente |
| 25 | Actualizar `src/fixed-assets/README.md` (cuentas y operaciones reales). | Media | 🕐 Pendiente |

---

## 8. Cumplimiento de la normativa contable cubana

**Respuesta directa: no, el módulo no cumple el 100 %. El cumplimiento estimado es del ~85 %.**

### 8.1 Lo que sí cumple

| Requisito NCC / Res. 235-2005 / Res. 340 | Implementación | Estado |
|---|---|---|
| Registro del AFT por código único, grupo y subgrupo | `FixedAsset` + catálogo | ✅ |
| Cuentas del Nomenclador 2016 (240, 375, 613, 620, 626, 696, 332, 335, 555, 845, 950, 700-0020, 731, 822) | `AccountMappingService` + `seed-accounts-2016.ts` | ✅ |
| Depreciación por método lineal sobre el valor bruto | `calculateMonthlyDepreciation()` | ✅ |
| Depreciación imputada al centro de costo | Enrutamiento 700-0020 / 731 / 822 | ✅ |
| Partida doble balanceada y comprobante por operación | `VoucherService` (valida Débito = Crédito) | ✅ |
| Faltantes y sobrantes en investigación antes de resolver | 332 / 555 + `resolveInvestigation()` | ✅ |
| Donaciones recibidas y entregadas como patrimonio | 620 / 626 | ✅ |
| Revalorización contra cuenta patrimonial | 613 (mixta) | ✅ parcial |
| Traspaso entre dependencias vía cuenta puente | 696 | ✅ |
| Mejora capitalizable que aumenta el valor del activo | `addImprovement()` | ✅ (sin acceso UI) |
| Actas de baja y de entrega/recepción | `generateActa()` | ✅ parcial |
| Submayor de inventario de AFT | `FixedAssetInventory` | ✅ parcial |
| Historial de depreciación auditable | `DepreciationHistory` | ✅ |
| Pista de auditoría de todas las operaciones | `AuditService` | ✅ |
| Validaciones Res. 340 (tasa ≤ 100 %, fecha no futura, tope monetario, código único) | DTOs + validador propio | ✅ |

### 8.2 Lo que no cumple (brechas normativas)

| Brecha | Impacto normativo | Hallazgo |
|---|---|---|
| El modelo de Depreciación Acumulada se calcula teóricamente y puede no cuadrar con la cuenta 375 | **Alto** — informe oficial no conciliado con el mayor | 1 |
| Nunca se marca el activo como totalmente depreciado | **Medio** — el submayor no distingue activos agotados | 2 |
| Se puede eliminar un activo ya contabilizado sin reversión | **Alto** — rompe la integridad del registro contable | 3 |
| El déficit de revalorización no respeta el límite del superávit previo | **Medio** — posible saldo deudor indebido en 613 | 6 |
| El traspaso no deja el activo histórico en la entidad de origen | **Medio** — debilita el submayor por entidad | 7 |
| Depreciación desde el propio mes del alta, sin prorrateo | **Bajo/Medio** — desvío en el primer período | 9 |
| Actas sin folio consecutivo ni comisión de peritaje | **Bajo** — formalidad documental de la Res. 235 | 15 |
| Solo CUP; sin tratamiento de divisas | **Bajo** — limitante para entidades con operaciones en MLC | 14 |
| El listado del frontend se corta en 50 activos | **Alto operativo** — el usuario ve información incompleta | 4 |

### 8.3 Conclusión de cumplimiento

El módulo está **sólidamente alineado** con el Nomenclador de Cuentas 2016 y con la mecánica de asientos que exige la NCC cubana: las cuentas, los conceptos de alta y baja, el tratamiento de faltantes/sobrantes y la depreciación por centro de costo son correctos.

Las brechas que impiden afirmar un cumplimiento del 100 % son de **conciliación e integridad**, no de criterio contable:

1. El informe oficial de depreciación acumulada no se alimenta del registro real (hallazgo 1).
2. Un activo contabilizado puede eliminarse sin reversión (hallazgo 3).
3. El estado de activo totalmente depreciado no se refleja (hallazgo 2).
4. El déficit de revalorización puede exceder el superávit acumulado (hallazgo 6).

Resolviendo las recomendaciones 11, 12, 13 y 16 el módulo quedaría en condiciones de certificación plena.

---

## 9. Conclusión general

El módulo de Activos Fijos es **el más completo del sistema** en cuanto a cobertura de conceptos normativos cubanos: cubre más operaciones (mejora capitalizable, investigaciones, actas, áreas) de las que documentaba la auditoría previa, y ahora permite que el contador seleccione manualmente las cuentas del Nomenclador en alta, baja y traspaso.

Los puntos que la auditoría anterior daba por resueltos y que en realidad estaban mal descritos han sido corregidos en este documento: la cuenta de revalorización es **613** (no 846/845), la cuenta puente de traspaso es **696** (no 699), y el seed de tasas cubanas **no está en uso**.

**Estado:** Funcional y mayormente conforme a la normativa cubana. **Bloqueantes para certificación:** hallazgos 1, 2, 3 y 6; **bloqueante operativo:** hallazgo 4.

---

## 10. Correcciones aplicadas (post-auditoría 18/08/2026)

Durante la refactorización posterior a la auditoría se implementaron los siguientes ajustes, priorizando el Nomenclador de Cuentas 2016:

| # | Hallazgo / Riesgo | Corrección | Archivos principales |
|---|--------------------|------------|----------------------|
| 1 | Reporte de depreciación acumulada calculado teóricamente | `getAccumulatedDepreciationReport()` ahora lee `DepreciationHistory` real e informa advertencias de conciliación. | `fixed-assets.service.ts` |
| 2 | Estado `fully_depreciated` nunca asignado | `processMonthlyDepreciation()` asigna `fully_depreciated` cuando `accumulatedDepreciation >= acquisitionValue` y se cuenta en estadísticas. | `fixed-assets.service.ts`, `fixed-asset.entity.ts` |
| 3 | `remove()` borraba sin reversión contable | Se bloquea `DELETE` si existen comprobantes, `DepreciationHistory` o investigaciones pendientes. | `fixed-assets.service.ts` |
| 4 | Frontend paginado a 50 elementos | El frontend ahora solicita todas las páginas y concatena resultados. | `fixed-assets.service.ts` (frontend) |
| 5 | Rollback incompleto en avalúo | `revalueAsset()` se envolvió en transacción `dataSource.transaction` con rollback completo de valores y comprobante. | `fixed-assets.service.ts` |
| 6 | Déficit de revalorización ilimitado en `613` | Se añadió `revaluationSurplus` a la entidad; el déficit debita `613` solo hasta el superávit acumulado, el exceso va a `845`. | `fixed-asset.entity.ts`, `fixed-assets.service.ts`, migraciones |
| 7 | Traspaso muta `companyId` del mismo registro | Se mantiene el diseño actual por simplicidad operativa; `FixedAssetInventory` conserva el histórico `transferred` en origen. | — |
| 8 | Catálogo cubano no utilizado | `getDepreciationCatalog()` auto-seed con `CUBAN_DEPRECATION_CATALOG` como única fuente; se retiró la dependencia de `mock-data.ts`. | `depreciation-catalog-cuba.seed.ts`, `fixed-assets.service.ts` |
| 9 | Depreciación desde el mes del alta | `calculateMonthlyDepreciation()` comienza el mes siguiente a la adquisición. | `fixed-assets.service.ts` |
| 10 | Fecha fija día 28 y subelemento hardcodeado | `getMonthEndDate()` usa el último día real del mes; `DEPRECIATION_SUBELEMENT = '70100'` centralizado. | `fixed-assets.service.ts` |
| 11 | Mejora capitalizable inaccesible | El backend permite mejoras incluso en `fully_depreciated` (reactiva `active`); no se restituye el acceso UI por requisito funcional explícito. | `fixed-assets.service.ts` |
| 12 | `UpdateFixedAssetDto` declara campos ignorados | Se depuró el DTO a campos editables y `update()` valida/rechaza cambios no permitidos. | `fixed-asset.dto.ts`, `fixed-assets.service.ts` |
| 13 | `accountingWarning` del alta no mostrado | El frontend muestra el `accountingWarning` y mensajes reales de error del backend. | `fixed-assets.component.ts`, `fixed-assets.service.ts` (frontend) |
| 14 | Actas sin folio ni comisión | `generateActa()` incluye `actaNumber` consecutivo y sección "Comisión de Peritaje" para actas de baja. | `fixed-assets.service.ts` |
| 15 | `src/fixed-assets/README.md` desactualizado | README reescrito con cuentas reales del Nomenclador 2016, endpoints, DTOs y pruebas. | `src/fixed-assets/README.md` |
| 16 | Sin pruebas de regresión | Creado `fixed-assets.service.spec.ts` con 6 pruebas de regresión (H2, H3, update, estadísticas). | `fixed-assets.service.spec.ts` |

### Estado de las recomendaciones

Todas las recomendaciones priorizadas en la auditoría quedaron implementadas o documentadas, excepto la trazabilidad histórica del traspaso (recomendación 17), que se mantiene como decisión de diseño por simplicidad operativa.

### Conclusión post-corrección

El módulo de Activos Fijos pasa a estar **alineado con el Nomenclador de Cuentas 2016** en su mecánica contable y cumple los criterios de conciliación e integridad detectados. Las brechas resueltas eliminan los bloqueadores de certificación identificados en la auditoría original. Quedan pendientes únicamente mejoras funcionales no bloqueantes (divisas, trazabilidad de traspaso como alta/baja separada) y la ampliación de cobertura de pruebas.
