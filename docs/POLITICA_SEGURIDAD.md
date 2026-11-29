# Política de Seguridad Informática — NEXUM TG

**Versión:** 1.0  
**Fecha:** Mayo 2026  
**Clasificación:** Confidencial  

---

## 1. Objetivo

Establecer las directrices de seguridad para proteger la información, los sistemas y la infraestructura de NEXUM TG, cumpliendo con las resoluciones cubanas aplicables.

---

## 2. Alcance

Esta política aplica a todos los usuarios, administradores y desarrolladores del sistema NEXUM TG, incluyendo su infraestructura de base de datos, aplicación web, API y servicios auxiliares.

---

## 3. Autenticación y Control de Acceso

### 3.1 Autenticación
- Sistema basado en JWT (JSON Web Tokens) con refresh tokens
- Contraseñas almacenadas con bcrypt (factor de costo 12)
- Tokens de acceso con expiración de 15 minutos
- Refresh tokens con expiración de 7 días
- Sesiones se cierran automáticamente tras **30 minutos de inactividad** (idle timeout)

### 3.2 Roles del Sistema
| Rol | Descripción | Permisos |
|-----|-------------|----------|
| SUPERADMIN | Administrador global (Teneduría García) | Acceso total, gestión de tenants |
| ADMIN | Administrador de empresa | CRUD completo, configuración |
| USER | Usuario estándar | Operaciones según módulo |
| FACTURADOR | Facturador | Solo módulo de facturación |

### 3.3 Control de Acceso
- Principio de mínimo privilegio
- Guards de autenticación (`JwtAuthGuard`) en todos los endpoints
- Guards de roles (`RolesGuard`) para control de acceso basado en roles
- Aislamiento multi-tenant por `companyId` en cada consulta

---

## 4. Protección de Datos

### 4.1 Datos en Tránsito
- HTTPS obligatorio en producción (redirect HTTP → HTTPS)
- TLS 1.2+ con cifrado AES-GCM
- Headers de seguridad: HSTS, X-Frame-Options, X-Content-Type-Options, X-XSS-Protection

### 4.2 Datos en Reposo
- Cifrado AES-256-GCM disponible para campos sensibles
- Clave de cifrado en variable de entorno (`ENCRYPTION_KEY`)
- Transformer de TypeORM para cifrado/descifrado transparente

### 4.3 Datos Sensibles Identificados
- Contraseñas de usuarios
- Tokens de sesión
- Información financiera y contable
- Datos personales de empleados (módulo RRHH)
- Credenciales de conexión a base de datos

---

## 5. Auditoría y Registro

### 5.1 Log de Auditoría
- Registro de todas las operaciones CRUD en módulos críticos
- Campos registrados: usuario, acción, recurso, valores anteriores/nuevos, timestamp, IP
- Retención de logs de auditoría: mínimo 5 años (requisito contable cubano)

### 5.2 Logs del Sistema
- Logger estructurado con categorías: SECURITY, AUDIT, BUSINESS, SYSTEM
- Rotación automática de archivos de log
- Almacenamiento en directorio protegido

---

## 6. Seguridad de Infraestructura

### 6.1 Docker
- Imágenes base Alpine (mínima superficie de ataque)
- Contenedores sin privilegios root
- Red interna `nexum-network` aislada
- Volúmenes persistentes para datos críticos

### 6.2 Base de Datos
- PostgreSQL 16 con autenticación por contraseña
- Puerto 5432 solo accesible desde red Docker interna en producción
- Backups automáticos diarios con retención de 30 días

### 6.3 Rate Limiting
- Throttler configurado: 100 requests/minuto por IP
- Protección contra ataques de fuerza bruta

---

## 7. Gestión de Incidentes

1. **Detección:** Monitoreo de logs, alertas de healthcheck
2. **Contención:** Aislamiento del servicio afectado
3. **Investigación:** Análisis de logs de auditoría y sistema
4. **Recuperación:** Aplicar DRP según escenario
5. **Documentación:** Registro del incidente y lecciones aprendidas

---

## 8. Cumplimiento Normativo

- Resolución 127/2007 MINCOM — Seguridad Informática
- Resolución 60/2011 CGR — Control Interno
- Resoluciones MFP sobre conservación de registros contables

---

## 9. Revisión

Esta política debe revisarse **anualmente** o ante cambios significativos en la infraestructura o normativa.

| Versión | Fecha | Descripción |
|---------|-------|-------------|
| 1.0 | Mayo 2026 | Versión inicial |
