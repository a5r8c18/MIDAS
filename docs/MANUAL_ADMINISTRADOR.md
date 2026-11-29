# NEXUM TG - Manual de Administrador

## Tabla de Contenidos

1. [Introducción](#introducción)
2. [Arquitectura del Sistema](#arquitectura-del-sistema)
3. [Instalación y Despliegue](#instalación-y-despliegue)
4. [Configuración](#configuración)
5. [Gestión de Usuarios](#gestión-de-usuarios)
6. [Gestión de Empresas](#gestión-de-empresas)
7. [Seguridad](#seguridad)
8. [Backups y Restauración](#backups-y-restauración)
9. [Auditoría](#auditoría)
10. [Mantenimiento](#mantenimiento)
11. [Solución de Problemas](#solución-de-problemas)

---

## Introducción

Este manual está dirigido a administradores del sistema NEXUM TG. Cubre aspectos técnicos de instalación, configuración, seguridad y mantenimiento.

### Responsabilidades del Administrador

- Instalación y configuración inicial del sistema
- Gestión de usuarios y permisos
- Configuración de seguridad (MFA, roles)
- Gestión de backups
- Monitoreo de logs y auditoría
- Mantenimiento de la base de datos
- Actualización del sistema

---

## Arquitectura del Sistema

### Componentes

```
┌─────────────────┐         ┌─────────────────┐
│   Frontend      │         │   Backend       │
│   (Angular 21)  │◄────────┤   (NestJS)      │
│   Port: 4200    │ HTTP    │   Port: 3001    │
└─────────────────┘         └────────┬────────┘
                                     │
                                     │
                              ┌──────▼──────┐
                              │ PostgreSQL   │
                              │ Port: 5432   │
                              └─────────────┘
```

### Stack Tecnológico

**Backend:**
- NestJS (Framework)
- TypeORM (ORM)
- PostgreSQL (Base de datos)
- JWT (Autenticación)
- Winston (Logging)
- Puppeteer (Generación PDF)

**Frontend:**
- Angular 21
- Tailwind CSS
- Lucide Icons
- Signals (Reactividad)

---

## Instalación y Despliegue

### Requisitos Previos

- Node.js 18+
- PostgreSQL 14+
- pnpm
- npm
- Git

### Instalación del Backend

```bash
# Clonar repositorio
git clone <repo-url>
cd NEXUM_TG_backend/nexum

# Instalar dependencias
pnpm install

# Configurar variables de entorno
cp .env.example .env
# Editar .env con valores reales

# Ejecutar migraciones
pnpm run migration:run

# Iniciar en desarrollo
pnpm run start:dev

# Compilar para producción
pnpm run build
pnpm run start:prod
```

### Instalación del Frontend

```bash
cd NEXUM_TG_frontend/nexum

# Instalar dependencias
npm install

# Configurar entorno
cp src/environments/environment.example.ts src/environments/environment.ts
# Editar environment.ts con URL del backend

# Iniciar en desarrollo
npm start

# Compilar para producción
npm run build
# Los archivos compilados estarán en dist/nexum/browser/
```

### Configuración de PostgreSQL

```sql
-- Crear base de datos
CREATE DATABASE nexum_db;

-- Crear usuario (opcional)
CREATE USER nexum_user WITH PASSWORD 'secure_password';
GRANT ALL PRIVILEGES ON DATABASE nexum_db TO nexum_user;
```

### Despliegue en Producción

#### Usando PM2 (Backend)

```bash
# Instalar PM2 globalmente
npm install -g pm2

# Iniciar aplicación
pm2 start dist/nexum/main.js --name nexum-backend

# Configurar para inicio automático
pm2 startup
pm2 save
```

#### Usando Nginx (Frontend)

```nginx
server {
    listen 80;
    server_name tu-dominio.com;

    root /path/to/NEXUM_TG_frontend/nexum/dist/nexum/browser;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api {
        proxy_pass http://localhost:3001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

---

## Configuración

### Variables de Entorno del Backend

```env
# Base de Datos
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=tu_contraseña
DB_NAME=nexum_db

# JWT
JWT_SECRET=tu_secreto_jwt_muy_seguro
JWT_EXPIRATION=7d

# Backups
BACKUP_DIR=./backups
BACKUP_RETENTION_DAYS=30

# Logging
LOG_LEVEL=info
DB_LOGGING=false

# Rate Limiting
RATE_LIMIT_TTL=60000
RATE_LIMIT_LIMIT=100
```

### Configuración del Frontend

```typescript
// src/environments/environment.ts
export const environment = {
  production: false,
  apiUrl: 'http://localhost:3001',
  apiTimeout: 30000,
};
```

---

## Gestión de Usuarios

### Roles del Sistema

- **SUPERADMIN**: Acceso total a todas las empresas y funciones
- **ADMIN**: Gestión completa de su empresa
- **USER**: Acceso limitado a módulos asignados
- **FACTURADOR**: Solo facturación
- **CONTADOR**: Solo contabilidad

### Crear Usuario

**Vía API:**

```bash
POST /auth/register
{
  "email": "usuario@empresa.com",
  "password": "ContraseñaSegura123!",
  "firstName": "Juan",
  "lastName": "Pérez",
  "role": "USER"
}
```

**Vía Base de Datos:**

```sql
INSERT INTO users (email, password_hash, first_name, last_name, role, company_id)
VALUES (
  'usuario@empresa.com',
  '$2b$10$...', -- hash bcrypt
  'Juan',
  'Pérez',
  'USER',
  1
);
```

### Asignar Usuario a Empresa

```sql
INSERT INTO user_companies (user_id, company_id, role)
VALUES (user_uuid, company_uuid, 'ADMIN');
```

### Aprobar Registro

```bash
POST /admin/registrations/:id/approve
```

### Desactivar Usuario

```bash
PUT /users/:id/deactivate
```

---

## Gestión de Empresas

### Crear Empresa

```bash
POST /companies
{
  "name": "Empresa Demo S.A.",
  "taxId": "CU12345678",
  "address": "Calle Principal #123",
  "phone": "+53 7 123 4567",
  "email": "info@empresa.com"
}
```

### Configurar Período Fiscal

```bash
POST /accounting/fiscal-years
{
  "companyId": 1,
  "name": "Año Fiscal 2026",
  "startDate": "2026-01-01",
  "endDate": "2026-12-31"
}
```

---

## Seguridad

### Autenticación JWT

El sistema usa JWT tokens con expiración de 7 días por defecto.

**Configurar expiración:**

```typescript
// src/auth/auth.service.ts
const token = this.jwtService.sign(payload, {
  expiresIn: '7d', // Cambiar según necesidad
});
```

### MFA (Multi-Factor Authentication)

**Habilitar MFA para usuario:**

```bash
POST /auth/mfa/enable
```

El sistema generará un código QR que el usuario debe escanear con su aplicación autenticadora (Google Authenticator, Authy, etc.).

### Guards de Seguridad

El sistema implementa varios guards:

- **JwtAuthGuard**: Verifica token JWT válido
- **RolesGuard**: Verifica roles requeridos
- **TenantGuard**: Verifica acceso multi-tenant
- **OwnershipGuard**: Verifica propiedad del recurso

### Rate Limiting

Configurado por defecto a 100 requests por minuto por IP.

**Modificar configuración:**

```typescript
// app.module.ts
ThrottlerModule.forRoot([
  {
    ttl: 60000, // 1 minuto
    limit: 100, // 100 requests
  },
])
```

### Auditoría Inmutable

El sistema mantiene logs de auditoría inmutables usando hash chaining:

```typescript
// Cada log incluye:
- previousHash: Hash del log anterior
- currentHash: Hash del log actual
- timestamp: Marca de tiempo
- action: Acción realizada
- entityType: Tipo de entidad afectada
- entityId: ID de la entidad
- userId: Usuario que realizó la acción
```

**Verificar integridad:**

```bash
GET /audit/immutable/verify
```

---

## Backups y Restauración

### Backup Automático

El sistema genera backups automáticos usando pg_dump.

**Configurar retención:**

```env
BACKUP_RETENTION_DAYS=30
```

### Backup Manual

```bash
POST /backup/create
```

Esto genera un archivo `.sql` en el directorio configurado.

### Listar Backups

```bash
GET /backup/list
```

### Restaurar Backup

```bash
POST /backup/restore/:filename
```

**Advertencia:** La restauración sobrescribe la base de datos actual.

### Aplicar Política de Retención

```bash
POST /backup/apply-retention
```

Elimina backups más antiguos que el período de retención configurado.

### Estadísticas de Backup

```bash
GET /backup/stats
```

Retorna:
- Total de backups
- Tamaño total
- Período de retención
- Directorio de backups

---

## Auditoría

### Logs Estructurados

El sistema usa Winston para logging categorizado:

- **SECURITY**: Eventos de seguridad
- **AUDIT**: Eventos de auditoría
- **API**: Requests HTTP
- **DATABASE**: Operaciones de base de datos
- **ERROR**: Errores y excepciones

### Consultar Logs

**Vía archivos:**

```bash
# Logs de aplicación
tail -f logs/app.log

# Logs de error
tail -f logs/error.log
```

**Vía API (si está implementado):**

```bash
GET /audit/logs?category=SECURITY&fromDate=2026-01-01&toDate=2026-01-31
```

### Logs Inmutables

Los logs inmutables se almacenan en la tabla `immutable_audit_logs`.

**Consultar:**

```sql
SELECT * FROM immutable_audit_logs 
WHERE company_id = 1 
ORDER BY created_at DESC 
LIMIT 100;
```

### Verificar Integridad de Logs

```bash
GET /audit/immutable/verify
```

Verifica que la cadena de hashes no haya sido alterada.

---

## Mantenimiento

### Actualización del Sistema

**Backend:**

```bash
# Detener aplicación
pm2 stop nexum-backend

# Actualizar código
git pull origin main

# Instalar nuevas dependencias
pnpm install

# Ejecutar migraciones
pnpm run migration:run

# Reconstruir
pnpm run build

# Iniciar aplicación
pm2 start nexum-backend
```

**Frontend:**

```bash
# Actualizar código
git pull origin main

# Instalar nuevas dependencias
npm install

# Reconstruir
npm run build

# Recargar Nginx
nginx -s reload
```

### Mantenimiento de Base de Datos

**Vacuum (reclaim space):**

```sql
VACUUM FULL ANALYZE;
```

**Reindex:**

```sql
REINDEX DATABASE nexum_db;
```

**Actualizar estadísticas:**

```sql
ANALYZE;
```

### Monitoreo

**Uso de disco:**

```bash
df -h
```

**Uso de memoria:**

```bash
free -m
```

**Procesos:**

```bash
pm2 status
pm2 monit
```

**Logs de aplicación:**

```bash
pm2 logs nexum-backend
```

---

## Solución de Problemas

### El backend no inicia

**Verificar:**

1. PostgreSQL está corriendo:
```bash
sudo systemctl status postgresql
```

2. Variables de entorno están configuradas:
```bash
cat .env
```

3. Puerto no está en uso:
```bash
netstat -tlnp | grep 3001
```

4. Logs de error:
```bash
pm2 logs nexum-backend --err
```

### Error de conexión a base de datos

**Verificar:**

1. Credenciales en `.env`
2. Base de datos existe:
```sql
\l nexum_db
```
3. Usuario tiene permisos:
```sql
GRANT ALL PRIVILEGES ON DATABASE nexum_db TO nexum_user;
```

### Error "Token expired"

El token JWT expiró. El usuario debe iniciar sesión nuevamente.

**Aumentar tiempo de expiración:**

```typescript
// auth.service.ts
expiresIn: '30d', // 30 días
```

### PDF no se genera

**Verificar:**

1. Puppeteer está instalado:
```bash
npm list puppeteer
```

2. Chrome está en la ruta correcta:
```typescript
executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
```

3. Directorio de templates existe:
```bash
ls src/accounting/templates/
```

### Backup falla

**Verificar:**

1. `pg_dump` está instalado:
```bash
pg_dump --version
```

2. Directorio de backups tiene permisos de escritura:
```bash
ls -la backups/
```

3. Credenciales de base de datos son correctas

### Performance lenta

**Verificar:**

1. Índices de base de datos:
```sql
SELECT * FROM pg_indexes WHERE tablename = 'vouchers';
```

2. Consultas lentas:
```sql
SELECT * FROM pg_stat_statements ORDER BY total_time DESC LIMIT 10;
```

3. Cache está habilitado:
```typescript
// Verificar Redis o cache in-memory
```

### Error "Period cannot be closed"

**Causas comunes:**

1. Período anterior no está cerrado
2. Hay vouchers sin procesar en el período
3. Período posterior ya está cerrado

**Solución:**

1. Cerrar períodos en orden cronológico
2. Procesar todos los vouchers pendientes
3. Reabrir períodos posteriores si es necesario

---

## Contacto de Soporte

Para soporte técnico avanzado:

- Email: admin-support@nexumtg.com
- Teléfono: +53 7 123 4567
- Slack: #nexum-admin-support

---

**Versión del documento**: 1.0  
**Fecha de actualización**: Mayo 2026
