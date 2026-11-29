# NEXUM TG - Requisitos por Procesos

## Tabla de Contenidos

1. [Introducción](#introducción)
2. [Módulo de Contabilidad](#módulo-de-contabilidad)
3. [Módulo de Inventario](#módulo-de-inventario)
4. [Módulo de Facturación](#módulo-de-facturación)
5. [Módulo de Recursos Humanos](#módulo-de-recursos-humanos)
6. [Módulo de Activos Fijos](#módulo-de-activos-fijos)
7. [Módulo de Tesorería](#módulo-de-tesorería)
8. [Módulo de Reportes](#módulo-de-reportes)
9. [Módulo de Seguridad y Auditoría](#módulo-de-seguridad-y-auditoría)

---

## Introducción

Este documento describe los requisitos funcionales por proceso del sistema NEXUM TG, organizados por módulos. Cada proceso incluye sus requisitos funcionales, reglas de negocio y puntos de validación.

---

## Módulo de Contabilidad

### Proceso 1: Gestión del Plan de Cuentas

**Requisitos Funcionales:**
- RF-CON-001: El sistema debe permitir consultar el Nomenclador 2016 cubano con las 390 cuentas predefinidas
- RF-CON-002: El sistema debe permitir crear nuevas cuentas contables personalizadas
- RF-CON-003: El sistema debe permitir modificar cuentas contables que no hayan sido utilizadas en vouchers
- RF-CON-004: El sistema debe permitir desactivar cuentas contables (no eliminar)
- RF-CON-005: El sistema debe validar que el código de cuenta sea único
- RF-CON-006: El sistema debe mostrar la jerarquía de cuentas (nivel de agrupación)
- RF-CON-007: El sistema debe permitir filtrar cuentas por tipo (Activo, Pasivo, Patrimonio, Ingreso, Gasto)

**Reglas de Negocio:**
- RN-CON-001: Una cuenta no puede eliminarse si tiene movimientos en vouchers
- RN-CON-002: El código de cuenta debe seguir el formato del Nomenclador 2016
- RN-CON-003: Las cuentas de nivel 1 (agrupación principal) no pueden modificarse

### Proceso 2: Gestión de Vouchers Contables

**Requisitos Funcionales:**
- RF-CON-008: El sistema debe permitir crear vouchers de los tipos: Ingreso de Efectivo, Egreso de Efectivo, Comprobante de Diario, Comprobante de Compras, Comprobante de Ventas, Ajuste de Cuentas
- RF-CON-009: El sistema debe validar que el total de débito sea igual al total de crédito antes de guardar
- RF-CON-010: El sistema debe permitir agregar múltiples líneas de débito/crédito por voucher
- RF-CON-011: El sistema debe asignar automáticamente el número de voucher
- RF-CON-012: El sistema debe permitir modificar vouchers de períodos abiertos
- RF-CON-013: El sistema debe permitir anular vouchers con justificación
- RF-CON-014: El sistema debe mostrar el saldo acumulado de cada cuenta al seleccionarla

**Reglas de Negocio:**
- RN-CON-004: No se pueden crear vouchers en períodos cerrados
- RN-CON-005: La fecha del voucher debe estar dentro del rango del período contable seleccionado
- RN-CON-006: Un voucher anulado no puede modificarse
- RN-CON-007: La anulación de voucher requiere autorización de nivel ADMIN o superior

### Proceso 3: Gestión de Años Fiscales

**Requisitos Funcionales:**
- RF-CON-015: El sistema debe permitir crear años fiscales con rango de fechas
- RF-CON-016: El sistema debe crear automáticamente los 12 períodos mensuales al crear un año fiscal
- RF-CON-017: El sistema debe permitir modificar años fiscales que estén abiertos
- RF-CON-018: El sistema debe cerrar un año fiscal solo si todos sus períodos están cerrados
- RF-CON-019: El sistema debe generar automáticamente el voucher de cierre del año fiscal
- RF-CON-020: El sistema debe generar automáticamente el voucher de apertura del siguiente año fiscal

**Reglas de Negocio:**
- RN-CON-008: No pueden existir años fiscales con rangos de fechas solapados
- RN-CON-009: Un año fiscal no puede eliminarse si tiene vouchers asociados
- RN-CON-010: El cierre de año fiscal debe hacerse en orden cronológico

### Proceso 4: Gestión de Períodos Contables

**Requisitos Funcionales:**
- RF-CON-021: El sistema debe permitir cerrar períodos contables individuales
- RF-CON-022: El sistema debe permitir reabrir períodos contables (con autorización)
- RF-CON-023: El sistema debe validar que no haya vouchers pendientes antes de cerrar un período
- RF-CON-024: El sistema debe generar automáticamente los reportes de cierre (Libro Diario, Libro Mayor) al cerrar un período
- RF-CON-025: El sistema debe registrar quién y cuándo se cerró/reabrió un período

**Reglas de Negocio:**
- RN-CON-011: Un período no puede cerrarse si el período anterior está abierto
- RN-CON-012: Para reabrir un período, deben reabrirse primero los períodos posteriores
- RN-CON-013: El cierre de período es irreversible sin autorización de SUPERADMIN

### Proceso 5: Reportes Contables

**Requisitos Funcionales:**
- RF-CON-026: El sistema debe generar Balance de Comprobación por rango de fechas
- RF-CON-027: El sistema debe generar Libro Diario por rango de fechas
- RF-CON-028: El sistema debe generar Libro Mayor por cuenta y rango de fechas
- RF-CON-029: El sistema debe generar Modelo SIEN 5920 (Balance General)
- RF-CON-030: El sistema debe generar Modelo SIEN 5921 (Estado de Resultados)
- RF-CON-031: El sistema debe generar Modelo SIEN 5922 (Balance General simplificado)
- RF-CON-032: El sistema debe generar Modelo SIEN 5923 (Estado de Resultados simplificado)
- RF-CON-033: El sistema debe generar Modelo SIEN 5924 (Gastos por Subelementos)
- RF-CON-034: El sistema debe generar Flujo de Efectivo
- RF-CON-035: Todos los reportes deben exportarse a PDF y Excel

**Reglas de Negocio:**
- RN-CON-014: Los reportes SIEN deben usar el formato oficial cubano
- RN-CON-015: Los reportes deben mostrar datos reales, plan anual y apertura
- RN-CON-016: Los reportes deben incluir firma del elaborador y aprobador

---

## Módulo de Inventario

### Proceso 1: Gestión de Almacenes

**Requisitos Funcionales:**
- RF-INV-001: El sistema debe permitir crear múltiples almacenes por empresa
- RF-INV-002: El sistema debe asignar un responsable a cada almacén
- RF-INV-003: El sistema debe permitir desactivar almacenes que no tengan stock
- RF-INV-004: El sistema debe mostrar la ubicación física del almacén

**Reglas de Negocio:**
- RN-INV-001: Un almacén no puede eliminarse si tiene stock asociado
- RN-INV-002: Solo puede haber un almacén principal por empresa

### Proceso 2: Gestión de Productos

**Requisitos Funcionales:**
- RF-INV-005: El sistema debe permitir registrar productos con código CPCU cubano
- RF-INV-006: El sistema debe permitir registrar nombre, descripción, unidad de medida y categoría
- RF-INV-007: El sistema debe permitir registrar precio unitario de compra y venta
- RF-INV-008: El sistema debe permitir registrar fecha de vencimiento (si aplica)
- RF-INV-009: El sistema debe permitir registrar proveedores por producto

**Reglas de Negocio:**
- RN-INV-003: El código CPCU debe ser único
- RN-INV-004: Un producto no puede eliminarse si tiene movimientos de inventario

### Proceso 3: Movimientos de Inventario

**Requisitos Funcionales:**
- RF-INV-010: El sistema debe registrar entradas de mercancía con código de movimiento cubano
- RF-INV-011: El sistema debe registrar salidas de mercancía con código de movimiento cubano
- RF-INV-012: El sistema debe registrar transferencias entre almacenes
- RF-INV-013: El sistema debe calcular automáticamente el costo promedio ponderado
- RF-INV-014: El sistema debe actualizar automáticamente el stock de inventario
- RF-INV-015: El sistema debe generar automáticamente el voucher contable correspondiente

**Códigos de Movimiento Cubanos:**
- 101: Carga inicial
- 102: Compras a proveedores
- 103: Transferencia recibida
- 112: Donaciones recibidas
- 1101: Venta a trabajadores
- 2100: Ventas a clientes
- 1102: Transferencia enviada
- 1104: Faltante en inventario

**Reglas de Negocio:**
- RN-INV-005: No puede haber stock negativo
- RN-INV-006: Las transferencias requieren autorización de ambos almacenes
- RN-INV-007: El código de movimiento debe ser válido según normativa cubana

### Proceso 4: Reportes de Inventario

**Requisitos Funcionales:**
- RF-INV-016: El sistema debe generar Reporte de Recepción por rango de fechas
- RF-INV-017: El sistema debe generar Reporte de Entrega por rango de fechas
- RF-INV-018: El sistema debe generar Reporte de Existencias Actuales
- RF-INV-019: El sistema debe generar Reporte de Valoración de Inventario
- RF-INV-020: El sistema debe generar Reporte de Movimientos por Producto

**Reglas de Negocio:**
- RN-INV-008: Los reportes deben filtrarse por almacén
- RN-INV-009: Los reportes deben mostrar código de movimiento cubano

---

## Módulo de Facturación

### Proceso 1: Gestión de Facturas

**Requisitos Funcionales:**
- RF-FAC-001: El sistema debe permitir crear facturas de venta
- RF-FAC-002: El sistema debe asignar número de factura secuencial
- RF-FAC-003: El sistema debe calcular automáticamente subtotal, impuestos y total
- RF-FAC-004: El sistema debe permitir agregar múltiples líneas de producto/servicio
- RF-FAC-005: El sistema debe registrar fecha de vencimiento
- RF-FAC-006: El sistema debe cambiar estado de factura (Pendiente, Pagada, Cancelada)
- RF-FAC-007: El sistema debe generar automáticamente el voucher contable correspondiente

**Reglas de Negocio:**
- RN-FAC-001: El número de factura debe ser único y secuencial
- RN-FAC-002: Una factura pagada no puede modificarse
- RN-FAC-003: La cancelación de factura requiere justificación y autorización

### Proceso 2: Gestión de Clientes

**Requisitos Funcionales:**
- RF-FAC-008: El sistema debe permitir registrar clientes con datos fiscales
- RF-FAC-009: El sistema debe permitir registrar múltiples direcciones por cliente
- RF-FAC-010: El sistema debe mostrar historial de compras por cliente
- RF-FAC-011: El sistema debe mostrar saldo pendiente por cliente

**Reglas de Negocio:**
- RN-FAC-004: Un cliente no puede eliminarse si tiene facturas pendientes

### Proceso 3: Gestión de Cuentas por Cobrar

**Requisitos Funcionales:**
- RF-FAC-012: El sistema debe registrar automáticamente cuentas por cobrar al emitir factura
- RF-FAC-013: El sistema debe permitir registrar pagos parciales
- RF-FAC-014: El sistema debe calcular intereses por mora (si aplica)
- RF-FAC-015: El sistema debe generar reporte de cuentas por cobrar vencidas

**Reglas de Negocio:**
- RN-FAC-005: El pago debe aplicarse a la factura más antigua (FIFO)

---

## Módulo de Recursos Humanos

### Proceso 1: Gestión de Empleados

**Requisitos Funcionales:**
- RF-RRHH-001: El sistema debe permitir registrar empleados con datos personales
- RF-RRHH-002: El sistema debe permitir registrar datos laborales (cargo, salario, fecha de contratación)
- RF-RRHH-003: El sistema debe asignar empleados a departamentos
- RF-RRHH-004: El sistema debe permitir activar/desactivar empleados
- RF-RRHH-005: El sistema debe mostrar historial de cambios de salario

**Reglas de Negocio:**
- RN-RRHH-001: El número de empleado debe ser único
- RN-RRHH-002: Un empleado desactivado no puede recibir nómina

### Proceso 2: Gestión de Departamentos

**Requisitos Funcionales:**
- RF-RRHH-006: El sistema debe permitir crear departamentos
- RF-RRHH-007: El sistema debe asignar centros de costo a departamentos
- RF-RRHH-008: El sistema debe mostrar estructura jerárquica de departamentos

**Reglas de Negocio:**
- RN-RRHH-003: Un departamento no puede eliminarse si tiene empleados activos

### Proceso 3: Gestión de Nómina

**Requisitos Funcionales:**
- RF-RRHH-009: El sistema debe generar nómina por período
- RF-RRHH-010: El sistema debe calcular automáticamente deducciones (seguridad social, impuestos)
- RF-RRHH-011: El sistema debe calcular horas extras
- RF-RRHH-012: El sistema debe generar comprobante de pago
- RF-RRHH-013: El sistema debe generar automáticamente el voucher contable correspondiente

**Reglas de Negocio:**
- RN-RRHH-004: La nómina debe generarse solo para empleados activos
- RN-RRHH-005: Las deducciones deben seguir la normativa cubana actual

---

## Módulo de Activos Fijos

### Proceso 1: Gestión de Activos Fijos

**Requisitos Funcionales:**
- RF-ACT-001: El sistema debe permitir registrar activos fijos
- RF-ACT-002: El sistema debe registrar código, nombre, grupo contable
- RF-ACT-003: El sistema debe registrar fecha de adquisición y valor original
- RF-ACT-004: El sistema debe registrar vida útil y método de depreciación
- RF-ACT-005: El sistema debe calcular automáticamente depreciación mensual
- RF-ACT-006: El sistema debe mostrar valor en libros actual

**Reglas de Negocio:**
- RN-ACT-001: El código de activo fijo debe ser único
- RN-ACT-002: La depreciación usa método de línea recta por defecto

### Proceso 2: Depreciación

**Requisitos Funcionales:**
- RF-ACT-007: El sistema debe calcular depreciación mensual automáticamente
- RF-ACT-008: El sistema debe generar voucher contable de depreciación
- RF-ACT-009: El sistema debe mostrar historial de depreciación
- RF-ACT-010: El sistema debe permitir ajustes de depreciación (con autorización)

**Reglas de Negocio:**
- RN-ACT-003: La depreciación no puede modificarse sin autorización

---

## Módulo de Tesorería

### Proceso 1: Gestión de Cuentas Bancarias

**Requisitos Funcionales:**
- RF-TES-001: El sistema debe permitir registrar cuentas bancarias
- RF-TES-002: El sistema debe registrar número de cuenta, banco, tipo de cuenta
- RF-TES-003: El sistema debe mostrar saldo actual
- RF-TES-004: El sistema debe registrar movimientos bancarios

**Reglas de Negocio:**
- RN-TES-001: El número de cuenta bancaria debe ser único

### Proceso 2: Gestión de Pagos

**Requisitos Funcionales:**
- RF-TES-005: El sistema debe permitir registrar pagos a proveedores
- RF-TES-006: El sistema debe permitir registrar cobros de clientes
- RF-TES-007: El sistema debe vincular pagos a facturas
- RF-TES-008: El sistema debe generar voucher contable correspondiente

**Reglas de Negocio:**
- RN-TES-002: Un pago no puede exceder el saldo de la cuenta bancaria

---

## Módulo de Reportes

### Proceso 1: Reportes Financieros

**Requisitos Funcionales:**
- RF-REP-001: El sistema debe generar Balance General
- RF-REP-002: El sistema debe generar Estado de Resultados
- RF-REP-003: El sistema debe generar Estado de Cambios en el Patrimonio
- RF-REP-004: El sistema debe generar Estado de Flujo de Efectivo

**Reglas de Negocio:**
- RN-REP-001: Los reportes deben ser consistentes con los vouchers registrados

### Proceso 2: Reportes Operativos

**Requisitos Funcionales:**
- RF-REP-005: El sistema debe generar reporte de ventas por período
- RF-REP-006: El sistema debe generar reporte de compras por período
- RF-REP-007: El sistema debe generar reporte de gastos por centro de costo
- RF-REP-008: El sistema debe generar reporte de rentabilidad por producto

**Reglas de Negocio:**
- RN-REP-002: Los reportes deben permitir filtrado por múltiples criterios

---

## Módulo de Seguridad y Auditoría

### Proceso 1: Autenticación

**Requisitos Funcionales:**
RF-SEG-001: El sistema debe requerir autenticación para acceder
RF-SEG-002: El sistema debe soportar autenticación con JWT
RF-SEG-003: El sistema debe soportar autenticación multifactor (MFA)
RF-SEG-004: El sistema debe permitir recuperación de contraseña
RF-SEG-005: El sistema debe bloquear cuenta después de 5 intentos fallidos

**Reglas de Negocio:**
- RN-SEG-001: La sesión JWT expira después de 7 días
- RN-SEG-002: MFA es obligatorio para roles ADMIN y SUPERADMIN

### Proceso 2: Autorización

**Requisitos Funcionales:**
- RF-SEG-006: El sistema debe implementar control de acceso basado en roles (RBAC)
- RF-SEG-007: El sistema debe validar acceso multi-tenant
- RF-SEG-008: El sistema debe validar propiedad de recursos
- RF-SEG-009: El sistema debe implementar rate limiting

**Roles del Sistema:**
- SUPERADMIN: Acceso total a todas las empresas
- ADMIN: Gestión completa de su empresa
- USER: Acceso limitado a módulos asignados
- FACTURADOR: Solo facturación
- CONTADOR: Solo contabilidad

**Reglas de Negocio:**
- RN-SEG-003: Rate limit: 100 requests por minuto por IP
- RN-SEG-004: Los usuarios solo pueden acceder a datos de su empresa

### Proceso 3: Auditoría

**Requisitos Funcionales:**
- RF-SEG-010: El sistema debe registrar todos los eventos de seguridad
- RF-SEG-011: El sistema debe registrar todos los eventos de auditoría
- RF-SEG-012: El sistema debe mantener logs inmutables con hash chaining
- RF-SEG-013: El sistema debe permitir verificación de integridad de logs
- RF-SEG-014: El sistema debe categorizar logs (SECURITY, AUDIT, API, DATABASE, ERROR)

**Reglas de Negocio:**
- RN-SEG-005: Los logs inmutables no pueden modificarse ni eliminarse
- RN-SEG-006: La cadena de hashes debe verificarse periódicamente

### Proceso 4: Backups

**Requisitos Funcionales:**
- RF-SEG-015: El sistema debe generar backups automáticos diarios
- RF-SEG-016: El sistema debe permitir backups manuales
- RF-SEG-017: El sistema debe permitir restauración de backups
- RF-SEG-018: El sistema debe aplicar política de retención (30 días)
- RF-SEG-019: El sistema debe verificar integridad de backups

**Reglas de Negocio:**
- RN-SEG-007: Los backups se generan a las 2 AM diariamente
- RN-SEG-008: Los backups más antiguos de 30 días se eliminan automáticamente

---

## Matriz de Trazabilidad

| Requisito | Módulo | Proceso | Prioridad |
|-----------|--------|---------|-----------|
| RF-CON-001 | Contabilidad | Plan de Cuentas | Alta |
| RF-CON-008 | Contabilidad | Vouchers | Alta |
| RF-CON-015 | Contabilidad | Años Fiscales | Alta |
| RF-CON-021 | Contabilidad | Períodos | Alta |
| RF-CON-026 | Contabilidad | Reportes | Alta |
| RF-INV-010 | Inventario | Movimientos | Alta |
| RF-INV-016 | Inventario | Reportes | Media |
| RF-FAC-001 | Facturación | Facturas | Alta |
| RF-FAC-008 | Facturación | Clientes | Media |
| RF-RRHH-009 | RRHH | Nómina | Alta |
| RF-ACT-001 | Activos Fijos | Gestión | Media |
| RF-TES-001 | Tesorería | Cuentas Bancarias | Media |
| RF-SEG-001 | Seguridad | Autenticación | Alta |
| RF-SEG-010 | Seguridad | Auditoría | Alta |

---

**Versión del documento**: 1.0  
**Fecha de actualización**: Mayo 2026
