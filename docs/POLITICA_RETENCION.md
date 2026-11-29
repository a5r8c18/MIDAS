# Política de Retención de Datos — NEXUM TG

**Versión:** 1.0  
**Fecha:** Mayo 2026  
**Clasificación:** Confidencial  

---

## 1. Objetivo

Definir los períodos de conservación de la información almacenada en NEXUM TG, cumpliendo con las normativas cubanas de contabilidad y auditoría.

---

## 2. Marco Legal

- **Resolución 235-2005 MFP** — Normas Cubanas de Contabilidad (NCC)
- **Resolución 60/2011 CGR** — Normas del Sistema de Control Interno
- **Ley 113 del Sistema Tributario** — Conservación de documentos fiscales
- **Resolución 340 MFP** — Nomenclador de Cuentas Nacionales

---

## 3. Períodos de Retención

| Tipo de Dato | Período Mínimo | Base Legal |
|---|---|---|
| **Comprobantes contables (vouchers)** | 5 años | NCC Res. 235-2005 |
| **Libros obligatorios (Diario/Mayor)** | 5 años | NCC Res. 235-2005 |
| **Facturas emitidas y recibidas** | 5 años | Ley 113 |
| **Estados financieros (5920/5921/5924)** | 5 años | SIEN/ONE |
| **Registros de inventario** | 5 años | NCC |
| **Registros de activos fijos** | Vida útil + 5 años | Res. 340 MFP |
| **Registros de nómina** | 5 años | Código de Trabajo |
| **Logs de auditoría** | 5 años | Res. 60/2011 CGR |
| **Backups de base de datos** | 30 días | Política interna |
| **Logs del sistema** | 90 días | Política interna |
| **Datos de sesión/tokens** | Expiración automática | Política de seguridad |

---

## 4. Procedimientos

### 4.1 Conservación
- Los datos contables se mantienen activos durante el ejercicio fiscal
- Al cerrar un ejercicio fiscal, se generan automáticamente PDFs del Libro Diario y Libro Mayor
- Los reportes generados se almacenan en la tabla `generated_reports`
- Los backups se crean automáticamente (diario + semanal)

### 4.2 Eliminación
- **Prohibido** eliminar comprobantes contables de ejercicios fiscales cerrados
- **Prohibido** eliminar registros de auditoría dentro del período de retención
- Los backups se eliminan automáticamente al superar el período de retención (30 días)
- La eliminación manual de datos requiere autorización del ADMIN y queda registrada en auditoría

### 4.3 Archivado
- Los datos de ejercicios fiscales cerrados permanecen en la base de datos principal
- Los PDFs de libros obligatorios se almacenan como registros generados
- Se recomienda exportar a medio externo anualmente como respaldo adicional

---

## 5. Responsabilidades

| Rol | Responsabilidad |
|-----|----------------|
| SUPERADMIN | Supervisar cumplimiento de política |
| ADMIN | Ejecutar procedimientos de cierre y archivado |
| Sistema | Ejecutar backups automáticos y limpieza |

---

## 6. Excepciones

Cualquier excepción a esta política debe ser aprobada por escrito por el SUPERADMIN y documentada con:
- Justificación
- Período de la excepción
- Datos afectados
- Medidas compensatorias

---

## 7. Revisión

| Versión | Fecha | Descripción |
|---------|-------|-------------|
| 1.0 | Mayo 2026 | Versión inicial |
