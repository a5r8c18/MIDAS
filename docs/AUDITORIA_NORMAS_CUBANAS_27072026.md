# Auditoría de cumplimiento contable cubano — NEXUM TG
**Fecha:** 27/07/2026
**Alcance:** Inventario, Contabilidad, Finanzas, Recursos Humanos (Nómina) y Facturación, incluyendo sus interrelaciones.
**Base normativa de contraste:**
- Resolución 235/2005 MFP — Normas Cubanas de Contabilidad (NCC), en particular NCC 3 (Inventarios) y el principio de devengo.
- Resolución 34/2016 MFP y Gaceta Oficial Ext. 39/2016 — Nomenclador de Cuentas para el Sector Empresarial.
- Resolución 13/2006 MFP — Lineamientos generales de control interno de inventarios (submayores, tarjeta de estiba, faltantes/sobrantes en investigación).
- Resolución 386/2010 y disposiciones sobre modelos SC-2-xx (Informe de Recepción, Vale de Entrega, Solicitud de Materiales, Devolución al Almacén).
- Ley 105/2008 de Seguridad Social y Código de Trabajo (Ley 116/2013) — contribución especial del trabajador (5%), cuota patronal (14,5%), acumulación de vacaciones.
- Ley 113/2012 del Sistema Tributario — Impuesto sobre Ventas, Impuesto sobre Ingresos Personales.
- Modelos estadístico-financieros 5920/5921/5922/5923/5924 (ONEI/MFP).

**Método:** revisión estática del código fuente del backend (NestJS/TypeORM) y del catálogo de cuentas sembrado, con trazado de cada operación de negocio hasta su asiento contable.

---

## 1. Resumen ejecutivo

El sistema tiene una base normativa sólida: nomenclador 2016 completo y jerarquizado, validación de partida doble, control de períodos y años fiscales, catálogo de códigos de movimiento cubanos (101–112 / 201–210 / 301–311 / 402 / 1101–1107 / 2100–2109 / 3100–3109), costo promedio ponderado, mapeo parametrizable de cuentas y bitácora de auditoría.

Sin embargo, existen **defectos que rompen la integridad contable** en los puntos de unión entre módulos y **omisiones normativas de fondo** (cierre del ejercicio, elementos de gasto, faltantes en investigación, provisión de vacaciones, submayor de inventario).

| Módulo | Cumplimiento | Hallazgos críticos | Altos | Medios/Bajos |
|---|---|---|---|---|
| Contabilidad (núcleo) | 6,5 / 10 | 2 | 3 | 2 |
| Inventario | 6,0 / 10 | 2 | 4 | 6 |
| Facturación | 5,0 / 10 | 3 | 3 | 5 |
| Finanzas | 6,0 / 10 | 0 | 3 | 6 |
| RRHH / Nómina | 5,5 / 10 | 1 | 3 | 5 |
| **Interrelaciones** | **4,5 / 10** | — | — | — |
| **Global** | **5,8 / 10** | **8** | **16** | **24** |

**Los cinco problemas que impiden certificar el sistema hoy:**
1. No existe asiento de cierre del ejercicio ni de apertura (CON-01).
2. Los asientos automáticos no llevan elemento/subelemento de gasto; el Modelo 5924 sale vacío (CON-02).
3. La anulación de facturas descuadra el impuesto sobre ventas y no revierte el costo de ventas (FAC-01, FAC-02).
4. El cobro de una factura puede contabilizarse dos veces (Facturación y Finanzas no están sincronizados) (FAC-03/FIN-03).
5. Las transferencias entre almacenes destruyen valor de inventario sin asiento contable (INV-09).

---

## 2. Contabilidad (núcleo)

### CON-01 — CRÍTICO — No se genera el asiento de cierre del ejercicio ni el de apertura
`closeFiscalYear()` valida borradores, genera PDFs del Libro Diario y Mayor y marca el año como cerrado, pero **no traslada las cuentas nominales (7xx/8xx/9xx) a la cuenta de resultado 999 ni al patrimonio, ni genera el asiento de apertura del ejercicio siguiente**.

```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\accounting\fiscal-year.service.ts:187-277
async closeFiscalYear(companyId: number, id: string, closedBy?: string) {
```

**Consecuencia:** los saldos de gastos e ingresos se acumulan indefinidamente en `Account.balance`; el Estado de Rendimiento Financiero de un ejercicio incluye los anteriores; el Estado de Situación nunca cuadra contra el patrimonio.
**Norma:** Res. 235/2005 NCC (cierre contable); Nomenclador 2016 (cuenta 999 "Resultado", presente en el seed).
**Corrección:** al cerrar, emitir comprobante tipo `cierre` que salde todas las cuentas de resultado contra 999 y, acto seguido, 999 contra la cuenta de patrimonio/utilidad retenida; y comprobante `apertura` con los saldos de balance del nuevo año.

### CON-02 — CRÍTICO — Los asientos automáticos no llevan elemento ni subelemento de gasto
`createVoucherFromModule()` sólo acepta `accountCode`, `debit`, `credit`, `description` y `costCenterId`; nunca `element` / `subelement`.

```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\accounting\voucher.service.ts:306-355
async createVoucherFromModule(
```

En cambio, el Modelo 5924 se construye agrupando exactamente por esos campos:

```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\accounting\report.service.ts:1443-1456
    const elementosQuery = this.voucherLineRepo
```

El módulo de movimientos incluso guarda `subelementId` en el movimiento, pero al generar el comprobante lo **concatena a la descripción en texto**, no en la columna:

```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\movements\movements.service.ts:1121-1126
      // Agregar elemento de gasto a la descripción si aplica
```

**Consecuencia:** el Modelo 5924 (Desglose de Gastos por Elementos) y todo análisis por elemento/subelemento sólo funcionan con comprobantes capturados manualmente. Nómina, depreciación, costo de ventas y consumos de almacén quedan fuera.
**Norma:** clasificador de elementos y subelementos de gasto (documento "elementos de gastos" del propio proyecto), obligatorio para el sector empresarial.
**Corrección:** extender la firma de `createVoucherFromModule` con `element`/`subelement` y propagarlos desde nómina (salarios, seguridad social), depreciación, consumos 1105/2105/3105 y costo de ventas.

### CON-03 — ALTO — Los comprobantes automáticos nacen en `draft` y los reportes sólo leen `posted`
`createVoucher()` fija `status: 'draft'` y sólo publica automáticamente el tipo `apertura`. Los saldos de cuenta se mueven únicamente en `postVoucherInTransaction()`.

```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\accounting\voucher.service.ts:244
        status: 'draft',
```

**Consecuencia:** mientras el inventario, las CxC/CxP y los saldos bancarios se actualizan en el instante de la operación, la contabilidad no. Hasta que alguien ejecute la contabilización por lote, los estados financieros y el balance de comprobación están desfasados respecto de los submayores. No es un error en sí (es un control de aprobación), pero **no hay ningún indicador ni bloqueo que advierta del desfase**, ni conciliación submayor↔mayor.
**Corrección:** panel de "comprobantes pendientes de contabilizar" con antigüedad, bloqueo de cierre de período mientras existan borradores de origen automático (hoy `closeFiscalYear` sí valida borradores, `closePeriod` no), y reporte de conciliación submayor/mayor.

### CON-04 — ALTO — La serie de numeración por tipo no aplica a los comprobantes automáticos
El prefijo se resuelve contra un diccionario cerrado:

```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\accounting\voucher.service.ts:208-220
      const typePrefix: Record<string, string> = {
```

Los módulos envían tipos que **no están en ese diccionario**: `sales`, `cost_of_sales`, `inventory`, `payroll`, `receipt`, `payment`. Todos caen en el prefijo genérico `COP`, y la numeración se calcula con `orderBy('v.voucher_number','DESC')` **filtrando por ese tipo no normalizado**, de modo que `sales`, `inventory` y `payroll` mantienen contadores independientes que producen **números `COP-00001` duplicados entre sí**.
**Consecuencia:** violación del requisito de numeración única y consecutiva de comprobantes.
**Corrección:** normalizar la taxonomía de tipos (un enum único compartido por todos los módulos), mapear todos los tipos a un prefijo y calcular el consecutivo con una secuencia de base de datos por (empresa, serie, año).

### CON-05 — ALTO — Redirección silenciosa a subcuentas y ausencia de submayor por tercero
`resolvePostableAccount()` redirige toda cuenta agrupadora a su primera subcuenta con movimientos (preferentemente `-0020`) y sólo deja un `logger.warn`.

```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\accounting\voucher.service.ts:755-788
  private async resolvePostableAccount(
```

**Consecuencia:** todas las CxC van a `135-0020` y todas las CxP a `410-0020` sin desglose por cliente/proveedor. El mayor no permite el análisis por tercero que exige el Nomenclador para las cuentas 135-139 y 405-415; la conciliación con los submayores `AccountReceivable`/`AccountPayable` es manual.
**Corrección:** exigir cuenta analítica explícita en los mapeos y añadir dimensión "tercero" (clienteId/proveedorId) a `VoucherLine`.

### CON-06 — MEDIO — `Account.balance` es acumulativo sin corte por ejercicio
No hay saldo de apertura por período; el balance de comprobación se reconstruye por consulta pero `Account.balance` (usado en varias vistas) arrastra todos los años. Derivado directo de CON-01.

### CON-07 — MEDIO — Nombres de cuenta del mapeo que no coinciden con el nomenclador sembrado
`FIXED_ASSET_DISPOSAL_LOSS` → `845` se documenta como "Faltantes y Pérdidas de AFT", pero en el seed 845-848 pertenece al subgrupo 50.3 y se llama "Gastos por Pérdidas".

```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\accounting\account-mapping.service.ts:42
    [MappingType.FIXED_ASSET_DISPOSAL_LOSS]: '845', // Faltantes y Pérdidas de AFT
```

---

## 3. Inventario

### INV-09 — CRÍTICO — La transferencia entre almacenes destruye o crea valor de inventario
`transferStock()` da salida en origen y entrada en destino **sin pasar el precio unitario**, por lo que el destino conserva su propio promedio ponderado:

```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\inventory-warehouse\inventory-warehouse.service.ts:242-249
    // Aumentar stock en almacén destino (sin cambiar precio en transferencias)
```

**Ejemplo:** 10 unidades a 100 CUP salen de A (−1 000 CUP) y entran en B, cuyo promedio es 50 CUP (+500 CUP). Se evaporan 500 CUP del valor del inventario sin ningún asiento.
**Norma:** NCC 3 — la transferencia interna no altera el valor del inventario.
**Corrección:** pasar el costo unitario del almacén origen como `newUnitPrice` en la entrada al destino, recalculando el promedio ponderado del destino.

### INV-03 — CRÍTICO — No se lleva Tarjeta de Estiba / Submayor de Inventario
Las entidades `BinCard` y `BinCardMovement` existen y están registradas en `app.module.ts`, pero **ningún servicio las escribe ni las lee**. Lo mismo ocurre con `MaterialRequest` / `MaterialRequestItem` (Solicitud de Materiales) y `WarehouseReturn` / `WarehouseReturnItem` (Devolución al Almacén): son modelos muertos.
**Norma:** Res. 13/2006 MFP — obligatoriedad del submayor de inventario y de la tarjeta de estiba por producto y almacén; modelos SC-2-xx.
**Corrección:** registrar cada movimiento en la tarjeta de estiba (entrada, salida, saldo y valor) dentro de la misma transacción del movimiento, y exponer el reporte.

### INV-01 — ALTO — Los faltantes se cargan directamente a gasto, sin pasar por "en investigación"
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\movements\movement-types.catalog.ts:276-284
  // Faltante en inventario (1104, 2104, 3104): Débito Gastos por Faltantes / Crédito Inventario
```
El nomenclador sembrado **sí incluye** las cuentas 332-333 "Faltantes de Bienes en Investigación" y 330-331 "Pérdidas en Investigación", que son el destino correcto hasta que concluya el expediente. El sistema salta ese paso y reconoce el gasto de inmediato (850).
**Asimetría:** los sobrantes sí se tratan correctamente contra 555 "Sobrantes en Investigación".
**Corrección:** débito 332/333 al detectar el faltante; asiento posterior de resolución hacia 850 (pérdida asumida) o 135/335 (cobro al responsable).

### INV-02 — ALTO — Cuenta de respaldo inexistente para sobrantes
Si la cuenta 555 no existe en la empresa, el respaldo usa `932` "Sobrantes de Inventarios (ingreso)":
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\movements\movements.service.ts:1079-1080
      } else if (['105', '205', '305'].includes(movement.movementCode!)) {
```
La cuenta **932 no está en el nomenclador sembrado**, así que el asiento fallará; y aunque existiera, reconocer ingreso inmediato contradice la calificación "sujeto a investigación" del propio código de movimiento.

### INV-04 — ALTO — El conteo físico usa una transacción que no protege nada
`approveCount()` abre un `queryRunner` con transacción, pero llama a `movementsService.createDirectEntry/createExit`, que usan sus **propios repositorios** (fuera de esa transacción).
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\physical-count\physical-count.service.ts:272-348
    const queryRunner = this.dataSource.createQueryRunner();
```
**Consecuencia:** ante un error a mitad del ajuste, el `rollbackTransaction()` sólo revierte el estado del conteo; los movimientos de stock y los comprobantes ya emitidos permanecen. Ajuste parcial e irreversible.

### INV-08 — ALTO — Dos bases de valuación distintas conviven
- Salidas por movimiento: usan el `unitPrice` del registro de **ese almacén**.
  ```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\movements\movements.service.ts:494
        const unitPrice = inventory?.unitPrice || 0;
  ```
- Costo de ventas por factura: usa `getWeightedAverageCost()`, promedio **de toda la empresa**.
  ```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\inventory-warehouse\inventory-warehouse.service.ts:191-210
    async getWeightedAverageCost(
  ```
**Consecuencia:** dos salidas del mismo producto se valoran distinto según el módulo que las origine. NCC 3 exige un método de valuación único y consistente.

### INV-06 — MEDIO — Movimiento de faltante sin comprobante, en silencio
Si no se resuelve la cuenta de faltantes, se descuenta el stock y se retorna **sin generar comprobante**:
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\movements\movements.service.ts:1081-1085
      } else if (['1104', '2104', '3104'].includes(movement.movementCode!)) {
```

### INV-07 — MEDIO — Errores de contabilización silenciados
El `catch` final de `generateAccountingVoucher()` registra el error y continúa: el movimiento de inventario queda firme sin asiento, y sólo un `logger.error` lo delata. El mismo patrón se repite en facturación, nómina y finanzas (ver transversal T-01).

### INV-05 — MEDIO — El ajuste por conteo físico fuerza categoría "mercancía"
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\physical-count\physical-count.service.ts:286-324
        if (item.difference > 0) {
```
Siempre 205/2104, aunque el producto sea insumo (105/1104) o producción (305/3104). Los códigos y las cuentas de inventario resultantes son incorrectos para esos productos.

### INV-10 — MEDIO — Numeración del Informe de Recepción sin filtrar por empresa
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\purchases\purchases.service.ts:253-256
    const lastReport = await this.rrRepo.findOne({
```
La búsqueda del último consecutivo filtra sólo por `warehouseId`, sin `companyId`: fuga entre inquilinos y riesgo de duplicados si dos empresas comparten un código de almacén.

### INV-11 — MEDIO — Modelos SC-2 incompletos
Implementados: Informe de Recepción (`ReceptionReport`) y Vale de Entrega (`DeliveryReport`, `SC-2-08`). Ausentes en la práctica: Solicitud de Materiales, Devolución al Almacén, Tarjeta de Estiba, Informe de Movimiento de Materiales.

### INV-12 — BAJO — La fecha de vencimiento se captura pero no se usa
`expirationDate` se guarda en `PurchaseProduct`, pero no hay lógica FEFO ni alertas de caducidad en las salidas.

### INV-13 — BAJO — La compra no puede anularse
No existe método de reverso de recepción: ni deshace stock, ni el comprobante, ni la CxP.

---

## 4. Facturación

### FAC-01 — CRÍTICO — La anulación descuadra el Impuesto sobre Ventas
Asiento original: `135-0020` D por el **total**, `900` H por la **base imponible**, `440-0001` H por el **impuesto**.
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\invoices\invoices.service.ts:255-277
        const salesLines: any[] = [
```
Asiento de anulación: `900` D por el **total** y `135-0020` H por el total.
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\invoices\invoices.service.ts:484-522
    // ── Contabilización reverso al CANCELAR ──
```
**Consecuencia:** las Ventas quedan sobre-reversadas por el importe del impuesto y la obligación tributaria `440-0001` permanece viva por una factura anulada. Se declara al fisco un impuesto no devengado.
**Corrección:** el reverso debe replicar exactamente las líneas del asiento original invertidas (base a 900, impuesto a 440-0001).

### FAC-02 — CRÍTICO — La anulación no revierte el costo de ventas
Al cancelar, el stock se reingresa físicamente pero **no se emite el asiento inverso 189 D / 810 H**.
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\invoices\invoices.service.ts:408-440
    // ── Inventory reversal on cancellation ──
```
**Consecuencia:** el inventario físico sube pero el contable no; el costo de ventas queda inflado permanentemente. Además, el movimiento de reingreso se crea **sin `movementCode`**, por lo que no corresponde a ningún código del catálogo cubano (debería ser 107/207/307, "Devolución de ventas a entidades").

### FAC-03 — CRÍTICO — Doble contabilización del cobro
Dos caminos independientes contabilizan el mismo hecho económico:
- `InvoicesService.updateStatus(id,'paid')` → asiento `101` D / `135` H.
- `FinanceService.createPayment({paymentType:'receivable'})` → asiento `101/110/112` D / `135` H, y además actualiza la CxC.

Ninguno conoce al otro: el pago **no cambia el estado de la factura** y el cambio de estado **no toca la CxC**. Si el usuario hace ambas cosas (flujo natural: registrar el cobro en Finanzas y marcar la factura como pagada), el efectivo y las CxC se duplican.
**Corrección:** un único punto de entrada. `updateStatus('paid')` debe delegar en `FinanceService.createPayment` o limitarse a reflejar el estado derivado del saldo de la CxC.

### FAC-04 — ALTO — Costo de ventas nulo cuando la venta agota las existencias
El costo se calcula **después** de descontar el stock, y `getWeightedAverageCost()` devuelve `unitCost: 0` si el stock resultante es 0:
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\inventory-warehouse\inventory-warehouse.service.ts:205
    if (totalStock <= 0) return { unitCost: 0, totalStock: 0 };
```
**Consecuencia:** toda venta que deje el producto en cero se registra con costo de ventas 0 → utilidad sobrevalorada y saldo de inventario contable positivo sin respaldo físico.
**Corrección:** capturar el costo unitario **antes** de la salida (o devolver el último promedio conocido cuando el stock quede en cero).

### FAC-05 — ALTO — Numeración de facturas no fiable
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\invoices\invoices.service.ts:146
    const count = await this.invoiceRepo.count({ where: { companyId } });
```
`count()` excluye los registros con borrado lógico (`softRemove`), de modo que tras anular una factura el siguiente número **se repite**. Tampoco hay bloqueo ante concurrencia ni reinicio controlado por año.
**Norma:** las facturas deben tener numeración única, consecutiva e ininterrumpida.

### FAC-06 — ALTO — El movimiento de salida por factura se valora a precio de venta
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\invoices\invoices.service.ts:226-229
              unitPrice: item.unitPrice,
```
El submayor de inventario (movimientos) queda valorado al precio de venta, mientras el asiento contable usa el costo promedio. Los dos registros del mismo hecho no coinciden.

### FAC-07 — MEDIO — Código de movimiento incorrecto para insumos
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\invoices\invoices.service.ts:200-206
          // Determinar código de movimiento según categoría
```
Para productos de categoría `insumo` se usa **1101 "Venta a trabajadores"** en ventas a clientes. El catálogo cubano no prevé venta de insumos a clientes; procede o bien reclasificar el producto o bien usar 1105 (salida a centro de costo), pero nunca 1101, que distorsiona el análisis de ventas a trabajadores.

### FAC-08 — MEDIO — `update()` y `remove()` sin control contable
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\invoices\invoices.service.ts:380-396
  async update(companyId: number, id: string, data: Record<string, any>) {
```
`Object.assign` permite alterar importes de una factura ya contabilizada sin reasiento; `remove()` la borra lógicamente sin reversar asiento, CxC ni inventario.

### FAC-09 — MEDIO — Selección arbitraria de almacén
Tanto la validación de stock como el descuento usan `inventories[0]`, sin criterio de almacén ni verificación de que ese almacén tenga existencias suficientes cuando la validación previa consultó otro registro.

### FAC-10 — MEDIO — La anulación no cierra la Cuenta por Cobrar
La `AccountReceivable` creada al facturar queda `pending` con su saldo íntegro tras anular la factura.

### FAC-11 — BAJO — Datos fiscales del cliente opcionales
`customerId` (NIT) es opcional y se guarda como cadena vacía; la CxC registra `customerNit: null`. Impide el submayor por tercero y el cumplimiento formal del comprobante fiscal.

---

## 5. Finanzas

### FIN-01 — ALTO — Cuentas de tesorería codificadas en duro
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\finance\finance.service.ts:390-400
    let cashAccountCode: string;
```
`101`, `110` y `112` se fijan en el código, ignorando `AccountMappingService` (que sí se usa para CxC/CxP). Además `112` no está entre las cuentas validadas por `validateDefaultMappings()`. Una empresa con otra estructura de tesorería no puede parametrizarlo.

### FIN-02 — ALTO — Todo pago se imputa a la cuenta de proveedores
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\finance\finance.service.ts:421-437
    } else {
```
El pago de cualquier CxP debita el mapeo `PURCHASE_ORDER` (410-0020). Si la obligación es de otra naturaleza (455 nóminas, 460 retenciones, 440 tributos), el asiento es incorrecto y la 410 queda con saldo deudor.

### FIN-03 — ALTO — Submayores y facturación desconectados
Ver FAC-03. Adicionalmente `createPayment` no verifica que la CxC/CxP pertenezca a una factura vigente ni actualiza su documento origen.

### FIN-04 — MEDIO — Sin validación de importe contra el saldo pendiente
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\finance\finance.service.ts:259-280
    if (data.accountReceivableId) {
```
Un cobro superior al saldo deja `balanceAmount` negativo y estado `paid`, sin control ni registro de anticipo (cuenta 440/171 según proceda).

### FIN-05 — MEDIO — Numeración por `count()` en pagos, CxC, CxP y transacciones bancarias
`PAG-`, `CXC-`, `CXP-`, `TXB-`, `CAJ-` se generan contando registros: colisiones bajo concurrencia y tras borrados.

### FIN-06 — MEDIO — Actualización de saldos bancarios y de caja sin atomicidad
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\finance\finance.service.ts:200-216
  async createBankTransaction(companyId: number, data: any) {
```
Lectura-modificación-escritura del saldo sin transacción ni bloqueo; dos operaciones simultáneas pierden una de ellas. El mismo patrón en `registerCashMovementFromPayment`.

### FIN-07 — MEDIO — El pago de nómina no genera `Payment` ni queda conciliable
Nómina crea directamente una `BankTransaction` (`TXB-NOM-…`) sin `Payment` asociado. Los reportes de pagos y la conciliación bancaria no la reconocen como pago.

### FIN-08 — MEDIO — CxP sin identificación del tercero
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\purchases\purchases.service.ts:83-85
        supplierId: purchase.supplierId || null, // Usar supplierId si está vinculado
```
`supplierNit` se fija en `'N/D'` siempre. Sin NIT no hay submayor por proveedor ni conciliación con terceros.

### FIN-09 — MEDIO — La antigüedad de saldos nunca se recalcula
`agingDays` y `agingCategory` se fijan en la creación (`0` / `current`) y no existe proceso que los actualice. El reporte de antigüedad y los estados `overdue` son ficticios.

### FIN-10 — BAJO — Desfase temporal entre la CxP y el mayor
En la recepción sin factura, la CxP se crea de inmediato mientras el asiento acredita `434` (Materiales Recibidos de Forma Anticipada) y sólo al registrar la factura se traslada a `410`. Es defendible, pero el submayor de CxP y la cuenta 410 no cuadran entre ambos momentos, y no existe reporte que lo explique.

---

## 6. Recursos Humanos / Nómina

### RH-01 — CRÍTICO — No existe provisión de vacaciones
No hay acumulación mensual del 9,09 % del salario devengado ni cuenta de gastos acumulados por pagar para vacaciones; el módulo de licencias (`LeaveRequest`) no tiene ninguna consecuencia contable.
**Norma:** Código de Trabajo (Ley 116/2013) y NCC — las vacaciones se devengan mensualmente y constituyen un pasivo acumulado.
**Consecuencia:** subestimación del gasto de fuerza de trabajo y del pasivo; el pago de vacaciones impactará íntegramente el mes en que se disfruten.

### RH-02 — ALTO — Todas las retenciones se acreditan a la misma subcuenta de Seguridad Social
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\hr\payroll.service.ts:538-546
        const totalSocialSecurityLiability = Math.round((totalDeductions + employerSocialSecurityTotal) * 100) / 100;
```
Se suma **todo** `totalDeductions` (impuesto sobre ingresos personales, seguro, pensión, otras deducciones) más la cuota patronal y se acredita íntegramente a `460-0020` "Contribución a la Seguridad Social". El nomenclador sembrado ya ofrece las subcuentas correctas: `-0010` Impuesto sobre Ingresos Personales, `-0030` Cuotas Sindicales, `-0050` Otras Retenciones.
**Consecuencia:** la deuda con la ONAT por Impuesto sobre Ingresos Personales queda mezclada con la Seguridad Social; imposible cuadrar las declaraciones.

### RH-03 — ALTO — El descuento por licencia no remunerada se contabiliza como pasivo
`generateFromEmployees()` coloca el descuento por días sin sueldo en `otherDeductions`:
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\hr\payroll.service.ts:314
        otherDeductions: unpaidDeduction,
```
que luego entra en `totalDeductions` y por tanto se **acredita a la cuenta de retenciones**. Una ausencia no remunerada no genera obligación con nadie: debe reducir el salario devengado (`grossSalary`), no crear un pasivo. Hoy la empresa reconoce una deuda inexistente y un gasto salarial superior al real.

### RH-04 — ALTO — Asiento de nómina sin elementos de gasto
Consecuencia de CON-02: el comprobante de nómina no distingue salarios, horas extra, vacaciones ni seguridad social por subelemento, que es precisamente el desglose que exige el Modelo 5924 y el clasificador de gastos.

### RH-05 — MEDIO — Horas extra a tarifa simple
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\hr\payroll.service.ts:265-267
      const hourlyRate = baseSalary / MONTHLY_LEGAL_HOURS;
```
Se aplica la tarifa base sin recargo. El propio comentario reconoce que el recargo "se pacta en convenio", pero no hay parámetro configurable por empresa.

### RH-06 — MEDIO — Nómina procesada aunque falle la contabilización
```@e:\ELIU\EliuUCI\Portafolio\NEXUM_TG\NEXUM_TG_backend\nexum\src\hr\payroll.service.ts:562-564
      } catch (error) {
```
El estado pasa a `processed` antes de intentar el asiento y el error sólo se registra en el log; la nómina queda devengada sin comprobante y sin aviso al usuario (a diferencia de compras, que sí devuelve `accountingWarning`).

### RH-07 — MEDIO — La cancelación no revierte el movimiento bancario
`cancel()` anula los comprobantes, pero la `BankTransaction` del pago y el saldo bancario quedan intactos.

### RH-08 — MEDIO — Sin subsidios de seguridad social a corto plazo
No se modelan certificados médicos ni subsidios (enfermedad, maternidad), que en Cuba se pagan con cargo a la Seguridad Social y no al gasto de la entidad.

### RH-09 — BAJO — `Employee` sin vínculo a `User`; `costCenterId` presente pero sin validación
El asiento elige la cuenta de gasto por `costCenter.type`; si el empleado no tiene centro de costo, **todo** su salario va a `822` Gastos Generales y de Administración, incluidos los obreros de producción. Sin validación que lo advierta.

---

## 7. Interrelaciones entre módulos

| Origen → Destino | Estado | Observación |
|---|---|---|
| Compras → Inventario | ✅ Correcto | Actualiza stock y recalcula el promedio ponderado antes de incrementar existencias. |
| Compras → Contabilidad | ✅ Correcto | 189 D / 434 H (recepción) y 434 D / 410 H (factura). Sin impuesto soportado (correcto en Cuba). |
| Compras → Finanzas (CxP) | ⚠️ Parcial | CxP siempre creada, pero sin NIT ni proveedor real; desfase con la 410 (FIN-08, FIN-10). |
| Inventario → Contabilidad | ⚠️ Parcial | Códigos cubanos correctos, pero faltantes sin investigación (INV-01), fallos silenciados (INV-07) y sin elemento de gasto (CON-02). |
| Facturación → Inventario | ❌ Defectuoso | Salida a precio de venta, almacén arbitrario, sin código en la devolución (FAC-06, FAC-09, FAC-02). |
| Facturación → Contabilidad | ❌ Defectuoso | Anulación descuadrada e incompleta; costo de ventas nulo al agotar stock (FAC-01, FAC-02, FAC-04). |
| Facturación → Finanzas (CxC) | ❌ Defectuoso | Doble contabilización del cobro; CxC no se cierra al anular (FAC-03, FAC-10). |
| Finanzas → Contabilidad | ⚠️ Parcial | Asientos correctos en estructura, pero cuentas de tesorería en duro y contrapartida única (FIN-01, FIN-02). |
| Nómina → Contabilidad | ⚠️ Parcial | Partida doble cuadrada y cuota patronal aplicada, pero retenciones agregadas en una sola cuenta y sin subelementos (RH-02, RH-04). |
| Nómina → Finanzas | ⚠️ Parcial | Movimiento bancario sin `Payment` ni reverso (FIN-07, RH-07). |
| Nómina → RRHH (Asistencia/Licencias) | ⚠️ Parcial | Integra horas extra y licencias no remuneradas, pero el tratamiento contable del descuento es erróneo (RH-03). |
| Activos Fijos → Contabilidad | ✅ Correcto | Adquisición 240/410, depreciación por tipo de centro de costo, baja 375+845/240. |
| Inventario ↔ RRHH | ❌ Ausente | Los códigos 1101/2101/3101 (venta a trabajadores) y 1106 (custodio) no generan CxC contra el trabajador ni descuento por nómina. |
| Todos → Presupuesto | ❌ Ausente | El módulo `budget` no recibe la ejecución real de ningún módulo automáticamente. |

---

## 8. Hallazgos transversales

### T-01 — ALTO — No hay unidad de trabajo entre la operación y su asiento
En seis módulos (inventario, compras, facturación, nómina, finanzas, activos fijos) la contabilización va dentro de un `try/catch` que registra el error y continúa. La operación de negocio se persiste aunque el asiento falle. Sólo compras devuelve un aviso al usuario (`accountingWarning`).
**Corrección:** envolver operación + asiento en una única transacción de base de datos, o bien implementar una cola de reintentos con un panel de "operaciones sin contabilizar" visible y bloqueante para el cierre de período.

### T-02 — MEDIO — Numeración de documentos basada en `count()` / `MAX()` sin secuencia
Afecta a facturas, CxC, CxP, pagos, transacciones bancarias, movimientos de caja, informes de recepción y comprobantes. Ninguna es segura bajo concurrencia.

### T-03 — MEDIO — Ausencia de dimensión "tercero" en el mayor
Ni `VoucherLine` ni los mapeos permiten identificar cliente/proveedor/trabajador, lo que impide los submayores exigidos para las cuentas 135-139, 405-415 y 455-459.

### T-04 — BAJO — Moneda única implícita
`currency: 'CUP'` y `exchangeRate: 1` están fijos en varios puntos; no hay tratamiento de diferencias cambiarias (cuentas 839 / 939) pese a existir en el nomenclador.

---

## 9. Plan de corrección priorizado

**Bloque 1 — Integridad contable (bloqueante para certificación)**
1. CON-01 Asiento de cierre y de apertura del ejercicio.
2. FAC-01 Reverso exacto del asiento de venta (base + impuesto).
3. FAC-02 Reverso del costo de ventas y uso de códigos 107/207/307 en la devolución.
4. FAC-03 / FIN-03 Un único camino para el cobro; sincronizar factura ↔ CxC.
5. INV-09 Transferencias con arrastre del costo unitario del almacén origen.

**Bloque 2 — Cumplimiento normativo específico**
6. CON-02 Elemento y subelemento de gasto en los asientos automáticos (habilita el 5924).
7. INV-01 / INV-02 Faltantes a 332/333 y sobrantes a 555, con asiento de resolución.
8. RH-01 Provisión mensual de vacaciones.
9. RH-02 / RH-03 Desglose de retenciones por subcuenta y descuentos de ausencia contra el devengo.
10. INV-03 Tarjeta de estiba / submayor de inventario.

**Bloque 3 — Robustez y control**
11. T-01 Transaccionalidad operación ↔ asiento y panel de operaciones sin contabilizar.
12. FAC-04 Captura del costo promedio antes de la salida.
13. CON-04 / T-02 Secuencias de numeración en base de datos.
14. FIN-01 / FIN-02 Parametrización de cuentas de tesorería y contrapartida por tipo de obligación.
15. INV-04 / INV-05 Transaccionalidad y categoría real del producto en el conteo físico.

**Bloque 4 — Completitud funcional**
16. T-03 Dimensión "tercero" y submayores por cliente/proveedor/trabajador.
17. FIN-09 Recálculo periódico de antigüedad de saldos.
18. INV-11 Solicitud de Materiales y Devolución al Almacén.
19. Inventario ↔ RRHH: ventas a trabajadores con descuento por nómina.
20. Ejecución presupuestaria alimentada desde los módulos.

---

## 10. Aspectos que sí cumplen

- Nomenclador de Cuentas 2016 completo, jerarquizado, con subcuentas generadas por reglas (presupuesto, retenciones, faltantes, categorías ocupacionales) y control de `allowsMovements`.
- Validación estricta de partida doble, mínimo dos líneas y prohibición de débito y crédito en la misma línea.
- Control de períodos y años fiscales con bloqueo de registro en período cerrado.
- Comprobantes de origen automático marcados como de sólo lectura, no editables ni eliminables manualmente.
- Bitácora de auditoría en creación, modificación, contabilización y anulación de comprobantes.
- Costo promedio ponderado calculado correctamente antes de incrementar existencias (corrección ya aplicada en sesiones previas).
- Catálogo íntegro de códigos de movimiento cubanos con dirección y categoría, y validación de coherencia código ↔ operación.
- Contribución especial del trabajador (5 %) y cuota patronal (14,5 %) aplicadas correctamente en la nómina.
- Modelos 5920, 5921, 5922, 5923 y 5924 con exportación sobre las plantillas oficiales.
- Transferencias intraempresa sin comprobante de venta (tratamiento correcto).
- Activos fijos: alta, depreciación diferenciada por tipo de centro de costo y baja con cancelación de depreciación acumulada.

---

## 11. Nota de pendiente detectada post-revisión (28/07/2026)

### T-01 — Transaccionalidad real entre operación y voucher (refactor pendiente)

El `fail-fast` implementado el 28/07/2026 evita que la API devuelva "éxito" cuando no se puede generar el comprobante borrador asociado a una operación. Sin embargo, **no garantiza rollback automático en base de datos**: si el voucher falla después de que la operación ya se guardó, quedarán registros incompletos hasta intervención manual.

Para certificar integridad transaccional bajo fallo es necesario:
1. Inyectar `DataSource` en cada servicio que emita vouchers.
2. Envolver la operación completa en `this.dataSource.transaction(async (manager) => { ... })`.
3. Usar `manager.getRepository(Entidad)` en todos los `save()` de la operación y del voucher.
4. Permitir que `VoucherService.createVoucherFromModule` acepte un `EntityManager` opcional para participar en la transacción del módulo origen.

**Estimación:** 1.5–3 h para los 6–7 módulos, más pruebas end-to-end. **No bloquea** las pruebas funcionales actuales porque en flujo normal el sistema ya es consistente.
