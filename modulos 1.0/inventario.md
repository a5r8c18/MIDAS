# Módulo de Inventario — NEXUM TG

**Última actualización:** 13/08/2026

## 1. Historia de usuario resumida

> **Como** usuario del área de almacén, **quiero** registrar entradas, salidas, transferencias y devoluciones de productos, **para** conocer en todo momento qué tengo en stock, dónde está, cuánto vale y poder imprimir los documentos oficiales (SC-2-04, SC-2-08, SC-2-22) que exige la normativa contable cubana.

El módulo de Inventario conecta el **frontend Angular** (`NEXUM_TG_frontend/nexum/src/app/modules/inventory`) con el **backend NestJS** (`NEXUM_TG_backend/nexum/src`) a través de una API REST. La base de datos es PostgreSQL (`nexum_db`) y las tablas principales son `products`, `inventory_warehouses`, `movements`, `movement_items`, `warehouses`, `reception_reports`, `delivery_reports` y `warehouse_returns`.

---

## 2. ¿Qué problemas resuelve?

- Saber cuántas unidades hay de cada producto y en qué almacén.
- Evitar quedarse sin stock o acumular sobrestock (límites de stock).
- Registrar cada movimiento con un código oficial cubano (101, 202, 1102, 2100, etc.).
- Calcular el costo promedio ponderado (WAC) de cada producto automáticamente.
- Generar los comprobantes contables y documentos de traslado/recepción/entrega.
- Detectar productos de baja rotación y clasificar existencias por ABC.
- Registrar compras a proveedores con generación automática de cuentas por pagar.
- Descuenta stock y contabiliza costo de ventas cuando se factura a clientes.

---

## 3. Estructura del backend

### 3.1 Entidades principales

| Entidad | Archivo | Qué guarda |
|---|---|---|
| `Product` | `src/entities/product.entity.ts` | Catálogo maestro de productos con código CPCU, categoría, unidad de medida y precio por defecto. |
| `InventoryWarehouse` | `src/entities/inventory-warehouse.entity.ts` | Stock por producto y por almacén: entradas, salidas, existencias, precio promedio (WAC), límite de stock. |
| `Movement` | `src/entities/movement.entity.ts` | Cada operación (entrada, salida, transferencia, devolución) con su código, almacén origen/destino, entidad y comprobante contable. |
| `MovementItem` | `src/entities/movement-item.entity.ts` | Líneas de detalle de un movimiento (producto, cantidad, precio unitario, importe con 8 decimales). |
| `Warehouse` | `src/entities/warehouse.entity.ts` | Almacenes de la empresa. |
| `ReceptionReport` / `DeliveryReport` | `src/entities/reception-report.entity.ts` / `delivery-report.entity.ts` | Modelos oficiales impresos. |
| `WarehouseReturn` | `src/entities/warehouse-return.entity.ts` | Registro de devoluciones (compra y venta) para vincular movimientos y ajustar CxP/CxC. |

### 3.2 Servicios y controladores

| Servicio/Controlador | Archivo | Función |
|---|---|---|
| `InventoryWarehouseService` | `src/inventory-warehouse/inventory-warehouse.service.ts` | Consulta stock, asegura productos, actualiza entradas/salidas, calcula costo promedio ponderado, transfiere entre almacenes, genera tarjeta de estiba. |
| `InventoryWarehouseController` | `src/inventory-warehouse/inventory-warehouse.controller.ts` | Endpoints para buscar, transferir, actualizar stock, límites y tarjeta de estiba. |
| `MovementsService` | `src/movements/movements.service.ts` | Lógica pesada: crea entradas, salidas, transferencias, devoluciones; contabiliza automáticamente; ajusta cuentas por pagar/cobrar en devoluciones. |
| `MovementsController` | `src/movements/movements.controller.ts` | Endpoints `POST /movements/direct-entry`, `/exit`, `/transfer` y `GET /movements/types`. |
| `PurchasesService` | `src/purchases/purchases.service.ts` | Registra compras a proveedores (códigos 102/202/402), crea la CxP, informe de recepción SC-2-04 y contabiliza. |
| `InventoryAnalyticsService` | `src/inventory-warehouse/inventory-analytics.service.ts` | Rotación, días de inventario, análisis ABC y productos de lento movimiento. |
| `InvoicesService` | `src/invoices/invoices.service.ts` | Crea facturas, descuenta stock, contabiliza costo de ventas e ingresos, genera CxC. |

### 3.3 Cálculo del costo promedio ponderado (WAC)

Cada vez que entra mercancía, `InventoryWarehouseService.updateStock()` recalcula con 8 decimales de precisión:

```
nuevoPrecio = (stockAnterior × precioAnterior + cantidadNueva × precioNuevo) / nuevoStock
```

El stock anterior se toma **antes** de incrementar, corrigiendo el error previo de cálculo. En las salidas se usa el último promedio calculado, sin modificarlo. Cumple la Resolución 235-2005 del MFP (NCC cubana).

### 3.4 Contabilización automática

Cada movimiento genera un comprobante contable a través de `VoucherService.createVoucherFromModule()` usando las cuentas del `AccountMappingService`. Ejemplos:

- Compra (102/202/402): `Inventario (183/189) DEBE` → `Cuentas por Pagar (410) HABER`.
- Venta a cliente (2100/3100): `Costo de Ventas (810) DEBE` → `Inventario (189/188) HABER` y `Cuentas por Cobrar (135) DEBE` → `Ingresos (900) HABER`.
- Salida a centro de costo (1105/2105/3105): `Gastos de Materiales (731/822) DEBE` → `Inventario HABER`.
- Faltante (1104/2104/3104): `Faltantes en Investigación (332) DEBE` → `Inventario HABER`.
- Sobrante (105/205/305): `Inventario DEBE` → `Sobrantes en Investigación (555) HABER`.
- Transferencia entre almacenes: **no genera asiento contable** porque es un movimiento interno.
- Devolución de compra (1107/2107): genera salida de inventario y cancela/reduce la CxP del proveedor.
- Devolución de venta (107/207/307): genera entrada de inventario y cancela/reduce la CxC del cliente.

### 3.5 Códigos de movimiento cubanos

El archivo `src/movements/movement-types.catalog.ts` contiene el catálogo oficial:

**Entradas**
- `101/201/301` — Carga inicial.
- `102/202/402` — Compras a proveedores (EMP).
- `103/203` — Transferencia recibida.
- `105/205/305` — Sobrante en investigación.
- `106/206/306` — Devolución de ventas a trabajadores.
- `107/207/307` — Devolución de ventas a entidades.
- `108/208/308` — Entrada de centro de costo.
- `112` — Donaciones recibidas.
- `210/310` — Producción terminada.

**Salidas**
- `1101/2101/3101` — Venta a trabajadores.
- `2100/3100` — Ventas a clientes.
- `1102/2102/3102` — Transferencia enviada.
- `1104/2104/3104` — Faltante en inventario.
- `1105/2105/3105` — Salida a centro de costo.
- `1106` — Salida para custodio.
- `1107/2107` — Devolución de compra a entidades.

---

## 4. Estructura del frontend

### 4.1 Rutas principales

| Ruta | Componente | ¿Qué hace? |
|---|---|---|
| `/inventory` | `InventoryTableComponent` | Muestra el stock actual con KPIs. |
| `/inventory/movements` | `MovementsListComponent` | Lista todos los movimientos y permite crear nuevos. |
| `/inventory/entry` o `/inventory/entry/new` | `EntryPageComponent` / `EntryWizardComponent` | Formulario de entradas y compras. |
| `/inventory/exit/new` | `ExitPageComponent` | Formulario de salidas. |
| `/inventory/reports` | `ReportsComponent` | Informes de recepción, entrega y traslado. |
| `/inventory/warehouses` | `WarehousesComponent` | CRUD de almacenes. |
| `/inventory/catalog` | `CatalogComponent` | Catálogo de productos con CPCU. |
| `/inventory/analytics` | `InventoryAnalyticsComponent` | Rotación, ABC y lento movimiento. |

### 4.2 Pantalla de Inventario (`/inventory`)

- KPIs en tarjetas: productos, existencias, valor total, entradas, sin stock, stock bajo.
- Selector de almacén.
- Filtros por nombre/código, almacén y rango de stock.
- Tabla con: Código, Nombre, Almacén, Entradas, Salidas, Existencias, Estado, Acciones.
- Exportar a PDF/Excel.
- Estados: Sin Stock (rojo), Bajo (naranja/amarillo), Sobrestock (azul), OK (verde).

### 4.3 Pantalla de Movimientos (`/inventory/movements`)

- Tabla paginada con: Tipo, Código Mov., Producto, Cantidad, Importe, Fecha, Detalle, Acciones.
- Filtros: producto, fecha desde/hasta, almacén, tipo de movimiento.
- Botones: Nueva Entrada, Nueva Salida, Transferencia.
- Las devoluciones ya no tienen wizard propio: se registran como Salida (códigos 1107/2107) para devoluciones de compra, o Entrada (códigos 107/207/307) para devoluciones de venta.

### 4.4 Formulario de Entrada / Compra (`/inventory/entry`)

- Tipo de movimiento (insumo, mercancía, producción).
- Cuentas contables opcionales.
- Entidad, almacén, proveedor, factura/contrato (en compras).
- Transportista y responsables (en compras).
- Elemento de gasto (códigos 108/208/308).
- Tabla de productos con cálculo automático de precio unitario (hasta 8 decimales).
- Mensaje de advertencia contable si falla la contabilización.

### 4.5 Formulario de Salida (`/inventory/exit/new`)

- Tipo de salida (códigos 1101, 2100, 1105, 1107, etc.).
- Almacén, entidad/destinatario, motivo.
- Productos y cantidades.
- Trabajador (para ventas a trabajadores o custodio).
- Cuentas contables opcionales.

### 4.6 Transferencias

- Almacén origen y destino, código de movimiento (1102, 2102, 3102).
- Crea salida del origen y entrada en el destino.
- El destino recibe la mercancía al costo del origen y recalcula su WAC.
- Genera el SC-2-22 Comprobante de Traslado.
- No genera asiento contable.

### 4.7 Informes (`/inventory/reports`)

- Pestañas: Recepción (SC-2-04), Entrega (SC-2-08), Traslado (SC-2-22).
- Filtros por fecha y producto.
- Exportar Excel y PDF.

### 4.8 Catálogo de Productos (`/inventory/catalog`)

- Código, nombre, descripción, categoría, unidad de medida, código CPCU.
- Estado activo/inactivo.

### 4.9 Análisis (`/inventory/analytics`)

- Rotación, días de inventario.
- Clasificación ABC.
- Productos de lento movimiento.

---

## 5. Flujo de uso típico

### 5.1 Registrar una compra de mercancía

1. Entrar a **Movimientos** y presionar **Nueva Entrada**.
2. Seleccionar `202 Compras a proveedores (EMP)` (u otro código según categoría).
3. Completar entidad, almacén, proveedor, factura/contrato.
4. Agregar productos del catálogo (autocompletar) con cantidad y monto total.
5. Registrar. El backend:
   - Guarda el movimiento y actualiza el stock.
   - Recalcula el WAC con 8 decimales.
   - Crea la Cuenta por Pagar.
   - Genera el comprobante contable.
   - Crea el informe de recepción SC-2-04.
6. Si la contabilización falla, el frontend muestra la advertencia.

### 5.2 Facturar y descontar stock

1. En **Facturación**, crear una factura.
2. El backend descuenta el stock automáticamente.
3. Contabiliza costo de ventas (`810`) e ingresos (`900`).
4. Crea la Cuenta por Cobrar (`135`).

### 5.3 Registrar una devolución de compra

1. En **Movimientos**, presionar **Nueva Salida**.
2. Seleccionar `1107` (insumo) o `2107` (mercancía).
3. Indicar entidad/proveedor, almacén, producto y cantidad.
4. El backend descuenta el stock, genera el comprobante contable y cancela/reduce la CxP del proveedor.

### 5.4 Transferir stock entre almacenes

1. En **Movimientos**, presionar **Transferencia**.
2. Elegir origen, destino, código (1102/2102/3102) y productos.
3. El backend descuenta del origen, incrementa en el destino al costo WAC del origen y genera SC-2-22.

---

## 6. Endpoints más importantes

| Método | Endpoint | Descripción |
|---|---|---|
| `GET` | `/inventory-warehouse` | Existencias actuales por almacén. |
| `POST` | `/inventory-warehouse/transfer` | Transferir entre almacenes. |
| `GET` | `/inventory-warehouse/subledger/:wh/:code` | Tarjeta de estiba. |
| `GET` | `/movements` | Lista de movimientos paginada. |
| `POST` | `/movements/direct-entry` | Entrada directa. |
| `POST` | `/movements/exit` | Salida. |
| `POST` | `/movements/transfer` | Transferencia. |
| `GET` | `/movements/types` | Catálogo de códigos. |
| `POST` | `/purchases` | Crear compra. |
| `POST` | `/purchases/:id/invoice` | Registrar factura de proveedor. |
| `POST` | `/invoices` | Crear factura (descuenta stock y contabiliza). |
| `GET` | `/reports/reception` | Informes de recepción. |
| `GET` | `/reports/delivery` | Informes de entrega. |

---

## 7. Consideraciones técnicas

- El módulo usa `inventory_warehouses` como tabla única de stock; `PurchasesService` fue migrado a `InventoryWarehouseService`, eliminando el desdoblamiento anterior con `inventory`.
- El cálculo de WAC se realiza con 8 decimales de precisión para evitar residuos contables.
- Las devoluciones de compra (1107/2107) y venta (107/207/307) ajustan automáticamente CxP/CxC.
- Las transferencias entre almacenes no generan asiento contable, conforme a la normativa cubana (NCC).
- Faltantes y sobrantes van a cuentas de investigación (332/555) hasta resolverse.
- Se usa `DataSource.transaction` para garantizar atomicidad entre stock, movimientos, contabilización y finanzas.
- Los precios unitarios y montos se manejan con `decimal(18,8)` / `decimal(20,8)` para precisión.

## 8. Estado actual y riesgos conocidos

### Corregido recientemente

1. Costo promedio ponderado (WAC) calculado antes de incrementar el stock.
2. Unificación del inventario en `inventory_warehouses`.
3. Compras crean Cuenta por Pagar automáticamente.
4. Facturación descuenta stock y contabiliza costo de ventas.
5. Devoluciones manejadas como movimientos con códigos oficiales.
6. Precisión decimal aumentada a 8 decimales en productos y movimientos.
7. Modelos oficiales SC-2-04, SC-2-08, SC-2-22 generados.

### Riesgos / pendientes

1. **Autenticación/seguridad:** `JwtAuthGuard` y `RolesGuard` presentan debilidades conocidas en toda la aplicación; validar que sean funcionales antes de producción.
2. **Multi-tenancy:** verificar que todos los endpoints de inventario filtren correctamente por `companyId`.
3. **Custodio y venta a trabajadores:** la salida 1101/2101/3101 y 1106 no vincula el `employeeId` al movimiento; requiere mejora para trazabilidad.
4. **Vencimientos:** aún no hay control de fechas de vencimiento por lote.
5. **Rotación/lento movimiento:** el análisis ABC existe pero depende de datos reales de movimientos y facturación.
6. **Conciliación:** los comprobantes contables generados por compras y ventas requieren conciliación periódica con bancos/cobros.
