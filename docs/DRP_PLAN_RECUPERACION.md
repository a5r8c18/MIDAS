# Plan de Recuperación ante Desastres (DRP) — NEXUM TG

**Versión:** 1.0  
**Fecha:** Mayo 2026  
**Clasificación:** Confidencial  
**Responsable:** Administrador del Sistema  

---

## 1. Objetivo

Definir los procedimientos para restaurar la operación de NEXUM TG ante fallos de hardware, software, datos o infraestructura, minimizando el tiempo de inactividad y la pérdida de datos.

---

## 2. Alcance

- Base de datos PostgreSQL
- Servidor de aplicaciones (NestJS Backend)
- Aplicación web (Angular Frontend)
- Infraestructura Docker
- Certificados SSL y configuración Nginx

---

## 3. Indicadores de Recuperación

| Indicador | Valor Objetivo |
|-----------|---------------|
| **RPO** (Recovery Point Objective) | 24 horas (último backup diario) |
| **RTO** (Recovery Time Objective) | 4 horas |
| **MTTR** (Mean Time To Recovery) | 2 horas |

---

## 4. Estrategia de Respaldo

### 4.1 Backups Automáticos
- **Backup diario:** 2:00 AM — `pg_dump` formato custom comprimido
- **Backup semanal:** Domingos 3:00 AM — backup completo
- **Retención:** 30 días (configurable vía `BACKUP_RETENTION_DAYS`)
- **Ubicación:** Directorio `/backups` montado como volumen Docker

### 4.2 Backups Manuales
- Disponibles vía endpoint `POST /backup/create` (requiere rol ADMIN)
- Interfaz administrativa en frontend

### 4.3 Verificación
- Restauración de prueba mensual en ambiente de staging
- Log de auditoría para cada operación de backup/restore

---

## 5. Escenarios de Recuperación

### 5.1 Pérdida de Base de Datos
1. Detener servicio backend: `docker compose stop backend`
2. Restaurar último backup:
   ```bash
   docker compose exec postgres pg_restore -h localhost -U postgres -d nexum_db -c /backups/<archivo>.sql
   ```
3. Reiniciar servicios: `docker compose up -d`
4. Verificar integridad: `GET /health`

### 5.2 Fallo de Servidor Completo
1. Provisionar nuevo servidor con Docker instalado
2. Clonar repositorio: `git clone <repo-url>`
3. Copiar backup más reciente al directorio `/backups`
4. Copiar certificados SSL a `nginx/ssl/`
5. Configurar `.env` con credenciales
6. Ejecutar: `docker compose up -d`
7. Restaurar backup según 5.1

### 5.3 Corrupción de Datos
1. Identificar alcance usando logs de auditoría (`/audit`)
2. Restaurar backup previo a la corrupción
3. Aplicar transacciones válidas posteriores manualmente si es necesario
4. Documentar incidente

### 5.4 Fallo de Certificados SSL
1. Generar nuevos certificados:
   ```bash
   openssl req -x509 -nodes -days 365 -newkey rsa:2048 -keyout nginx/ssl/key.pem -out nginx/ssl/cert.pem
   ```
2. Reiniciar nginx: `docker compose restart nginx`

---

## 6. Contactos de Emergencia

| Rol | Responsable | Contacto |
|-----|-------------|----------|
| Administrador BD | Por definir | — |
| Administrador Sistemas | Por definir | — |
| Responsable Seguridad | Por definir | — |

---

## 7. Pruebas del Plan

- **Frecuencia:** Trimestral
- **Tipo:** Restauración completa en ambiente de prueba
- **Registro:** Documentar resultados, tiempo de recuperación real, incidencias
- **Responsable:** Administrador del Sistema

---

## 8. Historial de Revisiones

| Versión | Fecha | Descripción |
|---------|-------|-------------|
| 1.0 | Mayo 2026 | Versión inicial del DRP |
