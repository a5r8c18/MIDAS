# NEXUM_TG

## Estructura
- Backend (NestJS + TypeORM): `NEXUM_TG_backend/nexum`
- Frontend (Angular standalone + Tailwind): `NEXUM_TG_frontend/nexum`

## Convenciones del frontend
- Los componentes nuevos deben tener el template en un archivo `.html` separado
  (`templateUrl`), nunca inline en el `.component.ts`.

## Base de datos
- Las migraciones (`src/migrations`) NO se ejecutan al arrancar: `pnpm migration:run` en `NEXUM_TG_backend/nexum`.
- La tabla `accounts` usa la columna `"companyId"` (camelCase); el resto de tablas usa `company_id`.
- Las subcuentas se guardan con el código completo del nomenclador: `<cuenta>-<subcuenta>` (p. ej. `110-0010`).

## Verificación
- Backend: `npx tsc --noEmit -p tsconfig.json` (en `NEXUM_TG_backend/nexum`)
- Frontend: `npx ng build --configuration development` (en `NEXUM_TG_frontend/nexum`)
