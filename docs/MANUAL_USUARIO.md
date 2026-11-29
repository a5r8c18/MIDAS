# NEXUM TG - Manual de Usuario

## Tabla de Contenidos

1. [Introducción](#introducción)
2. [Requisitos del Sistema](#requisitos-del-sistema)
3. [Instalación y Configuración](#instalación-y-configuración)
4. [Primeros Pasos](#primeros-pasos)
5. [Módulos del Sistema](#módulos-del-sistema)
6. [Contabilidad](#contabilidad)
7. [Inventario](#inventario)
8. [Facturación](#facturación)
9. [Recursos Humanos](#recursos-humanos)
10. [Reportes](#reportes)
11. [Preguntas Frecuentes](#preguntas-frecuentes)

---

## Introducción

NEXUM TG es un sistema de gestión empresarial integral diseñado para cumplir con las normativas contables cubanas (SIEN). El sistema permite gestionar contabilidad, inventario, facturación, recursos humanos y más en una plataforma unificada.

### Características Principales

- Contabilidad conforme al Nomenclador 2016 cubano
- Gestión de inventario con códigos de movimiento cubanos
- Facturación electrónica
- Modelos SIEN (5920, 5921, 5922, 5923, 5924)
- Flujo de efectivo
- Gestión de activos fijos
- Control de nómina
- Auditoría inmutable con hash chaining
- Backup automático con pg_dump

---

## Requisitos del Sistema

### Requisitos del Servidor (Backend)

- Node.js 18+ 
- PostgreSQL 14+
- pnpm para gestión de paquetes
- 4GB RAM mínimo
- 20GB espacio en disco

### Requisitos del Cliente (Frontend)

- Navegador web moderno (Chrome, Firefox, Edge)
- Conexión a internet
- Resolución mínima 1366x768

---

## Instalación y Configuración

### Instalación del Backend

```bash
cd NEXUM_TG_backend/nexum
pnpm install
cp .env.example .env
# Configurar variables de entorno en .env
pnpm run start:dev
```

### Instalación del Frontend

```bash
cd NEXUM_TG_frontend/nexum
npm install
cp src/environments/environment.example.ts src/environments/environment.ts
# Configurar API URL en environment.ts
npm start
```

### Configuración de Base de Datos

El archivo `.env` debe contener:

```env
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=tu_contraseña
DB_NAME=nexum_db
BACKUP_DIR=./backups
BACKUP_RETENTION_DAYS=30
```

---

## Primeros Pasos

### Registro de Usuario

1. Acceda a la URL del sistema
2. Haga clic en "Registrarse"
3. Complete el formulario con sus datos
4. Espere la aprobación del administrador

### Inicio de Sesión

1. Ingrese su correo electrónico y contraseña
2. Si tiene MFA habilitado, ingrese el código de su aplicación autenticadora
3. Seleccione la empresa con la que desea trabajar

### Cambio de Contraseña

1. Vaya a Perfil > Seguridad
2. Haga clic en "Cambiar Contraseña"
3. Ingrese su contraseña actual y la nueva
4. Confirme el cambio

---

## Módulos del Sistema

### Panel de Control

El panel de control proporciona una vista general de:
- Resumen financiero
- Alertas de inventario
- Vouchers pendientes
- Actividad reciente

---

## Contabilidad

### Plan de Cuentas

El sistema incluye el Nomenclador 2016 cubano con 390 cuentas preconfiguradas.

#### Consultar Plan de Cuentas

1. Navegue a Contabilidad > Plan de Cuentas
2. Use el buscador para filtrar por código o nombre
3. Haga clic en una cuenta para ver detalles

#### Crear Nueva Cuenta

1. Haga clic en "Nueva Cuenta"
2. Complete el formulario:
   - Código de cuenta
   - Nombre
   - Tipo (Activo, Pasivo, Patrimonio, Ingreso, Gasto)
   - Nivel de agrupación
3. Haga clic en "Guardar"

### Vouchers Contables

#### Crear Voucher

1. Navegue a Contabilidad > Vouchers
2. Haga clic en "Nuevo Voucher"
3. Seleccione:
   - Tipo de voucher
   - Fecha
   - Descripción
4. Agregue líneas de débito/crédito
5. Verifique que Débito = Crédito
6. Haga clic en "Guardar"

#### Tipos de Voucher

- **Ingreso de Efectivo**: Entradas de caja
- **Egreso de Efectivo**: Salidas de caja
- **Comprobante de Diario**: Operaciones generales
- **Comprobante de Compras**: Compras a proveedores
- **Comprobante de Ventas**: Ventas a clientes
- **Ajuste de Cuentas**: Correcciones contables

### Períodos Fiscales

#### Crear Año Fiscal

1. Navegue a Contabilidad > Años Fiscales
2. Haga clic en "Nuevo Año Fiscal"
3. Defina:
   - Nombre del año fiscal
   - Fecha de inicio
   - Fecha de fin
4. Haga clic en "Guardar"

#### Crear Período Contable

1. Seleccione un año fiscal
2. Haga clic en "Nuevo Período"
3. Defina:
   - Nombre del período (ej: "Enero 2026")
   - Mes y año
   - Fechas de inicio y fin
4. Haga clic en "Guardar"

### Cierre de Períodos

#### Cerrar Período

1. Navegue a Contabilidad > Períodos
2. Seleccione el período a cerrar
3. Haga clic en "Cerrar Período"
4. Confirme la acción
5. El sistema generará automáticamente los reportes de cierre

**Nota**: Debe cerrar los períodos en orden cronológico. No puede cerrar un período si el anterior está abierto.

#### Reabrir Período

1. Seleccione el período cerrado
2. Haga clic en "Reabrir Período"
3. Confirme la acción
4. Debe reabrir los períodos posteriores primero

### Reportes Contables

#### Balance de Comprobación

1. Navegue a Contabilidad > Reportes
2. Seleccione "Balance de Comprobación"
3. Defina el rango de fechas
4. Haga clic en "Generar"
5. Exporte a PDF o Excel

#### Libro Diario

1. Seleccione "Libro Diario"
2. Defina el rango de fechas
3. Haga clic en "Generar"
4. Exporte a PDF

#### Libro Mayor

1. Seleccione "Libro Mayor"
2. Seleccione la cuenta o rango de cuentas
3. Defina el rango de fechas
4. Haga clic en "Generar"
5. Exporte a PDF

#### Modelos SIEN

El sistema genera los siguientes modelos SIEN:

- **5920**: Balance General
- **5921**: Estado de Resultados
- **5922**: Balance General (versión simplificada)
- **5923**: Estado de Resultados (versión simplificada)
- **5924**: Gastos por Subelementos

Para generar:

1. Seleccione el modelo deseado
2. Defina la fecha o rango de fechas
3. Haga clic en "Generar PDF"

---

## Inventario

### Gestión de Almacenes

#### Crear Almacén

1. Navegue a Inventario > Almacenes
2. Haga clic en "Nuevo Almacén"
3. Complete:
   - Nombre del almacén
   - Ubicación
   - Responsable
4. Haga clic en "Guardar"

### Productos

#### Registrar Producto

1. Navegue a Inventario > Productos
2. Haga clic en "Nuevo Producto"
3. Complete:
   - Código CPCU
   - Nombre
   - Unidad de medida
   - Categoría
   - Precio unitario
4. Haga clic en "Guardar"

### Movimientos de Inventario

#### Entrada de Mercancía

1. Navegue a Inventario > Entradas
2. Haga clic en "Nueva Entrada"
3. Seleccione:
   - Almacén destino
   - Proveedor
   - Documento de referencia
4. Agregue productos:
   - Seleccione producto
   - Cantidad
   - Precio unitario
   - Fecha de vencimiento (si aplica)
5. Haga clic en "Guardar"

#### Salida de Mercancía

1. Navegue a Inventario > Salidas
2. Haga clic en "Nueva Salida"
3. Seleccione:
   - Almacén origen
   - Destinatario
   - Motivo
4. Agregue productos y cantidades
5. Haga clic en "Guardar"

#### Transferencia entre Almacenes

1. Navegue a Inventario > Transferencias
2. Haga clic en "Nueva Transferencia"
3. Seleccione almacén origen y destino
4. Agregue productos
5. Haga clic en "Guardar"

### Códigos de Movimiento Cubanos

El sistema utiliza los códigos oficiales cubanos:

**Entradas:**
- 101: Carga inicial
- 102: Compras a proveedores
- 103: Transferencia recibida
- 112: Donaciones recibidas

**Salidas:**
- 1101: Venta a trabajadores
- 2100: Ventas a clientes
- 1102: Transferencia enviada
- 1104: Faltante en inventario

### Reportes de Inventario

#### Reporte de Recepción

1. Navegue a Inventario > Reportes
2. Seleccione "Reporte de Recepción"
3. Defina filtros (fecha, producto, proveedor)
4. Haga clic en "Generar"

#### Reporte de Entrega

1. Seleccione "Reporte de Entrega"
2. Defina filtros
3. Haga clic en "Generar"

#### Existencias Actuales

1. Seleccione "Existencias"
2. Filtre por almacén o producto
3. Exporte a Excel

---

## Facturación

### Facturas

#### Crear Factura

1. Navegue a Facturación > Facturas
2. Haga clic en "Nueva Factura"
3. Complete:
   - Cliente
   - Fecha
   - Vencimiento
4. Agregue líneas:
   - Producto/servicio
   - Cantidad
   - Precio unitario
5. Haga clic en "Guardar"

#### Estados de Factura

- **Pendiente**: Sin pagar
- **Pagada**: Pagada completamente
- **Cancelada**: Anulada

#### Cambiar Estado

1. Seleccione la factura
2. Haga clic en "Cambiar Estado"
3. Seleccione el nuevo estado
4. Confirme

### Activos Fijos

#### Registrar Activo Fijo

1. Navegue a Facturación > Activos Fijos
2. Haga clic en "Nuevo Activo Fijo"
3. Complete:
   - Código
   - Nombre
   - Grupo contable
   - Fecha de adquisición
   - Valor original
   - Vida útil (años)
4. Haga clic en "Guardar"

#### Depreciación

El sistema calcula automáticamente la depreciación mensual usando el método de línea recta.

---

## Recursos Humanos

### Empleados

#### Registrar Empleado

1. Navegue a RRHH > Empleados
2. Haga clic en "Nuevo Empleado"
3. Complete datos personales y laborales
4. Haga clic en "Guardar"

### Nómina

#### Generar Nómina

1. Navegue a RRHH > Nómina
2. Seleccione el período
3. Haga clic en "Generar Nómina"
4. Revise los cálculos
5. Haga clic en "Procesar"

---

## Reportes

### Exportación de Reportes

Todos los reportes pueden exportarse a:
- PDF
- Excel

### Reportes Disponibles

- Balance de Comprobación
- Libro Diario
- Libro Mayor
- Balance General (5920, 5922)
- Estado de Resultados (5921, 5923)
- Gastos por Subelementos (5924)
- Flujo de Efectivo
- Reportes de Inventario
- Reportes de Facturación

---

## Preguntas Frecuentes

### ¿Cómo recupero mi contraseña?

Use la opción "Olvidé mi contraseña" en la pantalla de login. Recibirá un correo con instrucciones.

### ¿Qué hago si un período no se puede cerrar?

Verifique que:
1. Todos los períodos anteriores estén cerrados
2. No haya vouchers pendientes en el período
3. El sistema tenga permisos de escritura

### ¿Cómo genero un backup?

Los backups se generan automáticamente. Para un backup manual:
1. Contacte al administrador
2. Solicite backup manual vía endpoint `/backup/create`

### ¿Puedo modificar un voucher en un período cerrado?

No. Los períodos cerrados son inmutables. Debe reabrir el período primero.

### ¿Cómo configuro MFA?

1. Vaya a Perfil > Seguridad
2. Haga clic en "Habilitar MFA"
3. Escanee el código QR con su aplicación autenticadora
4. Ingrese el código de verificación

---

## Soporte

Para soporte técnico, contacte a:
- Email: soporte@nexumtg.com
- Teléfono: +53 7 123 4567

---

**Versión del documento**: 1.0  
**Fecha de actualización**: Mayo 2026
