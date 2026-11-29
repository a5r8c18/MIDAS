# Módulo de Recursos Humanos — NEXUM_TG

**Última actualización:** 02/10/2026

## 1. Historia de usuario resumida

> **Como** especialista del área económica, **quiero** registrar trabajadores, cargos y asistencia, y generar la nómina directamente por cada concepto de pago (salario, vacaciones, subsidio, maternidad, liquidación, horas extra, nocturnidad, feriados y concepto libre), **para** calcular devengos, retenciones y tributos según la legislación cubana, contabilizarlos automáticamente, acreditar el pago por banco y emitir los modelos oficiales.

**Enfoque contable.** El módulo ya no gestiona el flujo de aprobación de licencias desde la interfaz: la nómina se genera por tiempo trabajado y por saldos acumulados, sin que una licencia aprobada sea requisito. Los endpoints de licencias (`/hr/leaves/*`) y los generadores basados en licencias (`/payroll/generate/vacaciones|subsidio|maternidad`) siguen existiendo en el backend como compatibilidad histórica y para el control anti-doble-pago de períodos cruzados, pero el frontend ya no los consume.

El módulo conecta el **frontend Angular** (`NEXUM_TG_frontend/nexum/src/app/modules/hr`) con el **backend NestJS** (`NEXUM_TG_backend/nexum/src/hr`) mediante API REST. La base de datos es PostgreSQL (`nexum_db`) y las tablas principales son `employees`, `employee_contracts`, `employee_salary_history`, `departments`, `job_positions`, `attendances`, `leave_requests`, `payrolls` y `payroll_items`.

---

## 2. ¿Qué problemas resuelve?

- Mantener el expediente del trabajador: ficha, cargo, contrato, historial salarial, datos bancarios.
- Calcular la nómina mensual con el modelo **valor de la hora × tiempo faltado**: el mes legal son 190,6 horas (24 días de 7,9416 h) y solo se descuenta el tiempo no trabajado.
- Pagar a trabajadores **sin salario fijo** por el tiempo trabajado a la tarifa del cargo (por hora o por día).
- Generar pagos adicionales: horas extra, nocturnidad por bandas horarias y día feriado trabajado.
- Pagar las vacaciones contra su provisión acumulada y liquidarlas íntegramente cuando el trabajador causa baja.
- Pagar el subsidio por enfermedad y la prestación de maternidad con sus reglas legales.
- Retener el IIP y la Contribución Especial sobre la base **mensual acumulada**, no por nómina aislada.
- Liquidar los tributos patronales: 14 % de Seguridad Social y 5 % de Utilización de la Fuerza de Trabajo.
- Acreditar el neto en la cuenta 455 **según la configuración de cada empresa**, sin subcuentas impuestas por defecto.
- Emitir el modelo SC-4-06, el fichero DBF de acreditación bancaria y los reportes de submayor de vacaciones, salario devengado y plantilla.

---

## 3. Modelo de cálculo salarial

### 3.1 Trabajador con salario fijo

El mes legal de referencia son **190,6 horas** (`MONTHLY_LEGAL_HOURS`), equivalente a 24 días laborables de **7,9416 h** (`HOURS_PER_WORKDAY = 190,6 / 24`). La tarifa horaria es `salario / 190,6` y el devengo descuenta únicamente el tiempo faltado:

```
horasTrabajadas = díasTrabajados × 7,9416 + horas sueltas
tarifaHoraria   = salario / 190,6
bruto           = salario − max(0, 190,6 − horasTrabajadas) × tarifaHoraria
```

Implementado en `salaryForWorkedHours()` de `payroll-calculations.ts`. Consecuencias:

- **Asistencia completa** (24 días = 190,6 h) → se paga el salario íntegro.
- **Menos tiempo** → se descuentan solo las horas faltadas a la tarifa horaria.
- **Más tiempo** → el bruto queda topado al salario: trabajar más del fondo de tiempo del mes no paga más. El exceso se reporta como horas extra por su propia nómina si procede.
- Ejemplo: salario 30 000, 24 días → bruto **30 000,00**; con 22 días faltan 15,883 h → bruto **27 500,00**.

### 3.2 Trabajador sin salario fijo

El trabajador se crea con salario cero/vacío y cobra por tiempo trabajado a la **tarifa del cargo** (`JobPosition.salaryRate` + `timeUnit`):

- Cargo por **hora**: `horas × tarifa`.
- Cargo por **día**: `días × tarifa` (su tarifa horaria equivalente es `tarifa / 7,9416`, usada en horas extra y feriados).

Si la ficha no tiene salario y el cargo no tiene tarifa, la generación rechaza la línea con un error claro (400) — no genera importes fantasma. El modal lo indica: «Sin salario fijo ni tarifa: indique el importe» para los conceptos que admiten importe manual.

### 3.3 El servidor manda

`generateManual()` calcula **siempre** en el backend el devengo del salario fijo, de las vacaciones con días indicados y de los pagos adicionales, aunque el cliente envíe un importe. El modal hace su propia previsualización local solo como ayuda; el dato contable sale del servidor. Esto corrige el caso en que un importe mal calculado en pantalla se guardaba tal cual en el borrador.

---

## 4. Conceptos de nómina

El catálogo vivo lo devuelve `GET /payroll/concepts` (`conceptCatalog()`); el selector del modal se alimenta de él:

| Concepto | Fuente del cálculo | Cuenta de cargo | Gravable |
|---|---|---|---|
| `salario` | Tiempo trabajado vs. 190,6 h | Gasto por centro de costo | Sí |
| `vacaciones` | Días × tarifa del acumulado 492 | 492 Provisión | Sí |
| `subsidio` | Reglas Ley 105 (carencia, %, mínimo) | 500 Provisión | No |
| `maternidad` | DL 56/2021, 4 plazos | 164-0030 / informativa | No |
| `liquidacion` | Saldo completo del submayor 492 | 492 Provisión | Sí |
| `horas_extras` | Horas × tarifa horaria × recargo de la ficha | Gasto | Sí |
| `nocturnidad` | Horas de cada banda × tarifa CUP/h de la empresa | Gasto | Sí |
| `feriado` | **Solo el adicional**: horas × tarifa horaria | Gasto | Sí |
| `libre` | Líneas manuales con descripción | Gasto | Sí |

Los tres pagos adicionales (`horas_extras`, `nocturnidad`, `feriado`) comparten tratamiento (`TIME_SUPPLEMENT_CONCEPTS`): son remuneración gravable (integran la base de IIP y CESS), cargan a gasto del período, provocan tributos patronales y acumulan provisión de vacaciones sobre el importe —monto, no días— porque son salario devengado.

- **Horas extra** (Art. 122 Ley 116): `horas × tarifaHoraria × recargo` pactado en la ficha (`overtimeRate`; 1 = sin recargo).
- **Nocturnidad** (Res. 17/2025 MTSS): dos bandas —7-11 pm (0,60–1,20 CUP/h) y 11 pm-7 am (1,15–2,30 CUP/h)—. La empresa fija su tarifa dentro del rango legal desde el propio modal (`PUT /payroll/night-shift-rates`, campos `nightShiftRateEvening/Night` en `Company`). No depende del salario.
- **Feriado trabajado**: se paga doble, pero el salario del mes ya retribuye ese tiempo una vez, así que este concepto paga **solo el adicional** (`horas × tarifaHoraria`).

### Conceptos individuales

`SINGLE_WORKER_CONCEPTS` (vacaciones, subsidio, maternidad, liquidación) se generan **trabajador por trabajador**: cada evento es su propia nómina, de modo que varios trabajadores pueden tener vacaciones o bajas en el mismo período. El índice único de `(company, concept, period)` solo aplica a los conceptos colectivos; para los individuales la unicidad es por trabajador —no se puede pagar dos veces el mismo concepto al mismo trabajador en el mismo período— y la liquidación cancelada deja libre al trabajador para rehacerla.

---

## 5. Estructura del backend

### 5.1 Entidades principales

| Entidad | Archivo | Qué guarda |
|---|---|---|
| `Employee` | `src/entities/employee.entity.ts` | Ficha: código, nombre, cargo, departamento, centro de costo, salario (puede ser 0), categoría ocupacional (0010-0050), sector de empleo, modalidad de vínculo, banco y cuenta, afiliación sindical, recargo de hora extra, saldo inicial de vacaciones (días e importe) y **`payableSubaccount`**: la subcuenta de la 455 donde se acredita su neto. |
| `EmployeeContract` | `src/entities/employee-contract.entity.ts` | Contratos con tipo y término, vigencia y cargo. |
| `EmployeeSalaryHistory` | `src/entities/employee-salary-history.entity.ts` | Historial salarial: salario anterior, nuevo, fecha, motivo y autor. |
| `Department` / `JobPosition` | `src/entities/department.entity.ts` / `job-position.entity.ts` | Estructura organizativa y cargos con plazas, **tarifa y unidad de tiempo** (hora/día) para trabajadores sin salario fijo. |
| `Attendance` | `src/entities/attendance.entity.ts` | Parte diario: entrada, salida, horas, horas extra y estado. |
| `LeaveRequest` | `src/entities/leave-request.entity.ts` | Registro histórico de licencias con rango, estado, datos clínicos y unidades ya liquidadas. Ya no es requisito de la nómina. |
| `Payroll` | `src/entities/payroll.entity.ts` | Cabecera: concepto, período, rango, totales, estado (draft/processed/paid/cancelled), plazo de maternidad, transacción bancaria. |
| `PayrollItem` | `src/entities/payroll-item.entity.ts` | Línea por trabajador: devengo, retenciones, provisión de vacaciones, retención del 1,5 %, unidades pagadas, **`payableSubaccount`** (copia de la usada al procesar, para reproducibilidad) y neto. |
| `Company` | `src/entities/company.entity.ts` | Ahora incluye `nightShiftRateEvening` y `nightShiftRateNight`, las tarifas de nocturnidad de la empresa. |

### 5.2 Servicios y controladores

| Servicio/Controlador | Archivo | Función |
|---|---|---|
| `HrService` | `src/hr/hr.service.ts` | CRUD de trabajadores, departamentos y cargos; enriquece la ficha con la tarifa del cargo. |
| `HrManagementService` | `src/hr/hr-management.service.ts` | CRUD de contratos, asistencia y licencias (registro histórico). |
| `PayrollService` | `src/hr/payroll.service.ts` | Listado, edición de líneas en borrador, **contabilización** (`process`), pago (`markAsPaid`), anulación (`cancel`) y estadísticas. |
| `PayrollConceptService` | `src/hr/payroll-concept.service.ts` | `generateManual` (nómina por tiempo y conceptos), vacaciones, subsidio, maternidad, **liquidación por saldo del submayor**, concepto libre, `conceptCatalog`, `previewManual`, control anti-doble-pago. |
| `PayrollReportService` | `src/hr/payroll-report.service.ts` | Modelo oficial **SC-4-06** en PDF. |
| `HrReportService` | `src/hr/hr-report.service.ts` | Submayor de vacaciones, salario devengado (CNC), **fichero de acreditación y su DBF**, plantilla aprobada vs. cubierta. |
| `accreditation-dbf.ts` | `src/hr/accreditation-dbf.ts` | Genera el DBF binario para el banco con la estructura de `nominalimpia.dbf`. |
| `payroll-calculations.ts` | `src/hr/payroll-calculations.ts` | Funciones puras: `salaryForWorkedHours`, `hourlyRateFor`, `timeSupplementAmount`, `vacationDailyRate`, escalas de IIP/CESS, subsidio, maternidad. |
| `payroll-concept.ts` | `src/hr/payroll-concept.ts` | Constantes y parámetros legales: conceptos, bandas de nocturnidad, tasas, salario mínimo, 190,6 h. |
| `monthly-taxable.ts` | `src/hr/monthly-taxable.ts` | Acumulado mensual gravable: cada nómina retiene solo la diferencia respecto a lo ya retenido. |

### 5.3 Parámetros legales centralizados

| Constante | Valor | Base legal |
|---|---|---|
| `MONTHLY_LEGAL_HOURS` | 190,6 h | Jornada legal mensual (44 h semanales) |
| `WORKING_DAYS_PER_MONTH` | 24 | Días hábiles promedio del mes |
| `HOURS_PER_WORKDAY` | 7,9416 h | 190,6 / 24 |
| `VACATION_ACCRUAL_RATE` | 9,09 % (1/11) | Art. 102 Ley 116 |
| `NIGHT_SHIFT_BANDS` | 0,60–1,20 / 1,15–2,30 CUP/h | Res. 17/2025 MTSS |
| `MINIMUM_WAGE` | 3 210 CUP | Salario mínimo vigente |
| `SUBSIDY_RETENTION_RATE` | 1,5 % | Art. 46 Ley 105 |
| `EMPLOYER_SOCIAL_SECURITY_RATE` | 14 % (12,5 + 1,5) | Contribución patronal |
| `LABOR_FORCE_TAX_RATE` | 5 % | Impuesto por Utilización de la Fuerza de Trabajo |
| `UNION_DUES_RATE` | 1 % | Cuota sindical (solo afiliados) |
| `SOCIAL_BENEFIT_RATE` | 60 % | Art. 30.1 DL 56/2021 |
| `SUBSIDY_LIMIT_DAYS` / `EXTENDED` | 180 / 360 días | Arts. 43 y 45 Ley 105 |

### 5.4 Retenciones y tributos

Sin cambios en la norma: CESS (5 % hasta 15 000 CUP, 10 % del excedente) e IIP por tramos (Res. 41/2023) se calculan sobre el **acumulado mensual gravable** del trabajador — `monthlyTaxableTotals()` suma lo ya devengado/retenido en nóminas no canceladas del período—, así que tener salario y vacaciones en el mismo mes no tributa dos veces el primer tramo. Conceptos gravables (`TAXABLE_INCOME_CONCEPTS`): salario, vacaciones, liquidación, libre y los tres pagos adicionales. Subsidio y maternidad son prestaciones de seguridad social: exentos.

Tributos patronales: 14 % de Seguridad Social (12,5 % al Presupuesto, 440-0008; 1,5 % a la provisión 500) y 5 % de fuerza de trabajo. La provisión mensual de vacaciones no integra ninguna base: el tributo nace cuando el trabajador cobra.

---

## 6. Vacaciones: provisión, disfrute y liquidación

### 6.1 Submayor derivado

El submayor de la 492 se reconstruye desde las nóminas contabilizadas —no hay saldo almacenado que pueda desincronizarse—:

```
saldoInicial (ficha) + devengado (nóminas que acumulan) − liquidado (vacaciones/liquidación) = saldoFinal
```

El reporte muestra las cuatro columnas con días e importe. La tarifa de disfrute es la **acumulada** (`importe / días` del submayor): pagar N días debita exactamente lo que esos días provisionaron, así el fondo llega a cero sin asiento de ajuste. Sin acumulado se recurre a la tarifa contractual `salario / 24` dejando constancia.

### 6.2 Nómina de vacaciones

Al elegir el trabajador, el modal muestra antes de generar:

- **Tiempo acumulado** (días) e **importe acumulado** del submayor.
- **Tarifa diaria** aplicable (acumulada o contractual).
- **Importe sugerido** según los días a disfrutar.
- **Saldo resultante** tras el disfrute (días e importe).

El pago consume la provisión (492 DEBE → 455 HABER) y **no requiere licencia aprobada**: se selecciona el trabajador y los días directamente.

### 6.3 Liquidación por terminación (Art. 52)

Flujo implementado en `generateVacationSettlement()`:

1. Se genera para el trabajador que causa baja (el selector incluye inactivos; si la ficha sigue activa se avisa).
2. Calcula desde el **saldo real del submayor**: todo lo acumulado en días e importe —no acepta un importe arbitrario—.
3. Aplica las retenciones incrementales del mes como cualquier concepto gravable.
4. Carga contra la provisión 492, de modo que submayor y mayor llegan a cero juntos.
5. **Exige procesar antes** las nóminas en borrador del trabajador que acumulan vacaciones: si existen, rechaza la liquidación porque su acumulado se perdería.
6. Unicidad por trabajador y período; una liquidación anulada deja libre al trabajador para regenerarla. Varias bajas en el mismo mes producen una nómina cada una.

---

## 7. Cuenta 455 Nóminas por Pagar: configurable por empresa

Regla vigente (sustituye al esquema fijo 455-00X0 por categoría ocupacional):

- **Sin subcuentas por defecto.** Las empresas nuevas ya no reciben las 455-0010…0050. La empresa crea, edita o elimina sus subcuentas en contabilidad cuando lo decida.
- **Resolución al procesar:**
  - Si la 455 no tiene subcuentas → el neto se acredita directo a la **455**.
  - Si existe **una sola** subcuenta válida → se usa automáticamente.
  - Si hay **varias** y el trabajador no tiene `payableSubaccount` en su ficha → **error de validación**; el sistema no elige una arbitrariamente.
- **Ficha del trabajador**: el campo «Subcuenta de Nóminas por Pagar» ofrece solo las subcuentas existentes de la 455 de esa empresa. La categoría ocupacional queda como dato estadístico del SC-4-06, no como origen de la cuenta.
- **Trazabilidad**: cada `payroll_item` guarda en `payableSubaccount` la subcuenta usada al procesar, y `markAsPaid` debita exactamente las mismas cuentas que se acreditaron —procesar y pagar son simétricos—.
- **Contabilidad**: al crear la primera subcuenta, la cuenta madre deja de admitir asientos directos; al borrar la última vuelve a admitirlos. Una subcuenta con movimientos no se puede eliminar, y todas las operaciones verifican que la cuenta pertenezca a la empresa.
- **Migración**: `1758100000000-PayrollAccountingConcepts` añade `payable_subaccount` a `employees` y `payroll_items`, rellena las fichas de empresas existentes con la subcuenta que ya usaban y rehace el índice único de nóminas por concepto/trabajador/período.

---

## 8. Acreditación bancaria y fichero DBF

`/hr/reports/accreditation` agrega el **neto a pagar** por trabajador sobre todas las nóminas procesadas/pagadas del período (salario, vacaciones, liquidación, pagos adicionales, libre; excluye la maternidad del sector no estatal que abona la Filial INSS). Usa el CI (`documentId`) y la cuenta bancaria de la ficha; los trabajadores sin CI o cuenta válida **se excluyen del fichero y se listan como aviso**.

`GET /hr/reports/accreditation/dbf` descarga el DBF con la estructura verificada contra `nominalimpia.dbf` (muestra real del banco):

| Campo | Tipo/longitud | Contenido |
|---|---|---|
| `NUM_IDEPER` | C(15) | CI del trabajador completado a 15 |
| `CTA_MNAC` | C(16) | Cuenta bancaria normalizada a 16 |
| `IMPORTE_N` | N(16,2) | Importe neto a acreditar |
| `CTA_MLC` | C(16) | En blanco |
| `IMPORTE_D` | N(16,2) | `0.00` |
| `COD_TIPID` | C(2) | `CI` fijo |
| `COD_PAEXID` | C(3) | `247` fijo |

El fichero se genera con `dbffile` y se descarga desde Reportes → Acreditación (botón «DBF para el banco»). La estructura se comparó byte a byte regenerando la muestra con sus propios datos; la única diferencia es que la muestra trae filas en blanco y el fichero real solo incluye trabajadores con pago.

---

## 9. Estructura del frontend

### 9.1 Rutas

| Ruta | Componente | ¿Qué hace? |
|---|---|---|
| `/hr` | — | Redirige a `/hr/employees`. |
| `/hr/employees` | `EmployeesComponent` | CRUD con ficha completa: salario opcional, banco/cuenta, saldo inicial de vacaciones, categoría ocupacional, subcuenta 455 e historial salarial. |
| `/hr/departments` | `DepartmentsComponent` | CRUD de departamentos. |
| `/hr/positions` | `PositionsComponent` | Cargos con plazas, tarifa y unidad de tiempo. |
| `/hr/contracts` | `ContractsComponent` | Contratos por trabajador. |
| `/hr/attendance` | `AttendanceComponent` | Partes diarios. |
| `/hr/payroll` | `PayrollComponent` | Nóminas: generación por concepto, procesar, pagar, anular, PDF. **Ya sin pestaña de licencias** (el componente `leaves` se eliminó). |
| `/hr/reports` | `ReportsComponent` | Submayor de vacaciones, empleados, CNC, acreditación (con DBF) y plantilla. |

### 9.2 Pantalla de Nómina

- Tabla paginada con filtros por **período, estado, concepto y rango de fechas**.
- **Generar nómina**: selector de concepto con ayuda contextual. Según el concepto:
  - *Salario / pagos adicionales*: listado de trabajadores activos con días u horas por fila e importe calculado en vivo; filtro de texto sobre las filas.
  - *Vacaciones / subsidio / maternidad / liquidación*: **buscador con desplegable** —un solo campo que filtra por nombre, código o CI y rellena al hacer clic—, más los datos calculados (acumulado, tarifa, importe, saldo resultante, avisos). La liquidación lista también a los trabajadores de baja.
  - *Nocturnidad*: dos columnas de horas por banda y editor de tarifas de la empresa.
  - *Libre*: líneas manuales con descripción.
- **Detalle**: líneas editables solo en borrador, con recálculo del neto; resumen tributario (CESS, IIP, 14 % patronal desglosado, 5 % fuerza de trabajo, provisión de vacaciones).
- Acciones: procesar (contabiliza y muestra `warnings`), pagar con cuenta bancaria, anular con motivo, exportar SC-4-06 y recibo individual.

### 9.3 Filtrado corregido

- Listado de nóminas: período, estado, concepto, fecha desde/hasta.
- Selectores de trabajador: nombre, apellidos, código y CI; el trabajador ya elegido **no desaparece** aunque el término no lo cubra.
- Reportes: el filtro por **departamento/área** funciona en todas las pestañas (antes era una propiedad no reactiva que solo afectaba visualmente a una).
- Listado de empleados: nombre, apellidos, código, cargo, estado y contrato.

---

## 10. Endpoints

| Método | Endpoint | Descripción |
|---|---|---|
| `GET/POST/PUT/DELETE` | `/hr/employees`, `/hr/departments`, `/hr/positions`, `/hr/contracts`, `/hr/attendance` | CRUD operativo. |
| `GET` | `/hr/employees/:id/salary-history` | Historial salarial. |
| `GET/POST/PUT/DELETE` | `/hr/leaves` (+ `PUT /:id/status`) | Registro histórico de licencias; sin consumidor en la UI actual. |
| `GET` | `/payroll` | Listado con filtros período/estado/concepto/fechas. |
| `GET` | `/payroll/statistics` | KPIs. |
| `GET` | `/payroll/concepts` | Catálogo de conceptos y tarifas de nocturnidad vigentes. |
| `GET` | `/payroll/payable-subaccounts` | Subcuentas de la 455 disponibles para la ficha. |
| `PUT` | `/payroll/night-shift-rates` | Fija las tarifas de nocturnidad de la empresa (valida rangos Res. 17/2025). |
| `POST` | `/payroll/generate/manual/preview` | Previsualización por línea: tarifa, importe sugerido, acumulado de vacaciones, avisos. |
| `POST` | `/payroll/generate/manual` | Generación por tiempo trabajado (salario) y por listado (pagos adicionales); los importes calculados los produce el servidor. |
| `POST` | `/payroll/generate/vacaciones` `/subsidio` `/maternidad` `/libre` | Generadores por licencia/concepto (compatibilidad y anti-doble-pago). |
| `POST` | `/payroll/generate/liquidacion` | Liquidación por saldo del submayor. |
| `PUT` | `/payroll/:id/items` | Edita líneas del borrador (recalcula salario fijo en servidor). |
| `PUT` | `/payroll/:id/process` `/pay` `/cancel` | Contabilizar / pagar / anular (transaccionales). |
| `GET` | `/payroll/:id/export/pdf` | Modelo SC-4-06. |
| `GET` | `/hr/reports/vacation-submayor` | Submayor inicial/devengado/liquidado/final. |
| `GET` | `/hr/reports/payroll-cnc` | Salario devengado del período. |
| `GET` | `/hr/reports/accreditation` | Datos de acreditación y avisos por datos incompletos. |
| `GET` | `/hr/reports/accreditation/dbf` | Fichero DBF para el banco. |
| `GET` | `/hr/reports/staffing` | Plantilla aprobada vs. cubierta. |
| `GET/POST/PUT/DELETE` | `/accounting/accounts` (+ subcuentas) | Las subcuentas de la 455 se administran aquí; validan propiedad de la empresa y movimientos antes de borrar. |

Todos los `:id` de nómina usan `ParseIntPipe`: un id no numérico responde 400 en vez de caer a la base de datos con `NaN`.

---

## 11. Migración y despliegue

Requisito de base de datos (ya ejecutado en el entorno del usuario con `pnpm run migration:run`, commit de transacción confirmado):

- `AddLeaveAdvanceAuthorized1758000000002` — marca de adelanto de vacaciones en licencias.
- `PayrollAccountingConcepts1758100000000` — columnas `payable_subaccount` (employees, payroll_items), tarifas de nocturnidad en `companies`, backfill de subcuentas en uso y nuevo índice único por concepto/trabajador/período.

Sin las migraciones, el código nuevo falla al leer columnas inexistentes; migrar es paso previo a arrancar el backend actualizado.

---

## 12. Consideraciones técnicas

- **Servidor autoritativo**: salario fijo, vacaciones y pagos adicionales se calculan en el backend aunque el cliente envíe importes.
- **Unicidad**: los conceptos colectivos son únicos por período; los individuales, por trabajador y período.
- **Atomicidad**: `process()`, `markAsPaid()` y `cancel()` usan `DataSource.transaction`.
- **Bloqueo pesimista** sobre licencias en los generadores que las consumen, para que dos generaciones concurrentes no paguen los mismos días (control anti-doble-pago por sub-rangos `settledLeaveRows` + `assertLeaveClaims`).
- **Submayor derivado** de la 492, sin saldo almacenado.
- **Cálculos puros y testeados**: la aritmética legal vive en `payroll-calculations.ts`; el módulo tiene **219 tests en 16 suites** (`npx jest src/hr`), incluido `accreditation-dbf.spec.ts` que fija la estructura del DBF.
- **Aritmética UTC** en las ventanas de maternidad; redondeo a 2 decimales por línea con la misma función que contabiliza.
- **Denormalización deliberada**: `employeeName`, `position`, `payableSubaccount` y demás se copian a las líneas para que los reportes históricos no cambien si la ficha se edita.
- **Aislamiento por empresa**: toda consulta y mutación verifica `companyId`, incluidas las subcuentas contables.

---

## 13. Estado actual y riesgos conocidos

### Corregido recientemente

1. **Enfoque contable**: eliminada la pestaña «Vacaciones / Licencias» del frontend y su componente; la nómina ya no depende de aprobaciones.
2. **Pago por tiempo**: salario fijo = salario − tiempo faltado a `salario/190,6`, topado al mes completo; sin salario fijo, unidades × tarifa del cargo. El backend recalcula siempre.
3. **Error `NaN` → 500**: `GET /payroll/concepts` y `POST /generate/manual/preview` no existían y las llamadas caían en `:id`; se implementaron y se añadió `ParseIntPipe`.
4. **Preview de salario**: el modal multiplicaba días × tarifa horaria (24 × 157,40 = 3 777,60); ahora usa la fórmula de tiempo faltado y envía horas al preview.
5. **Acumulado de vacaciones en el modal**: días, importe, tarifa diaria, sugerido y saldo resultante, desde el submayor real.
6. **Pagos adicionales**: horas extra (con recargo de ficha), nocturnidad por bandas con tarifa configurable por empresa y feriado solo adicional; gravables, a gasto y acumulan provisión.
7. **455 configurable**: sin subcuentas automáticas; resolución por configuración de empresa y ficha (`payableSubaccount`), snapshot en la línea, pago simétrico y validación al borrar subcuentas con historia.
8. **Liquidación por baja**: desde el saldo del submayor, por trabajador, con rechazo si hay borradores que acumulan pendientes de procesar y aviso si la ficha sigue activa.
9. **Conceptos individuales por trabajador**: vacaciones, subsidio, maternidad y liquidación dejaron de ser una nómina única por período.
10. **DBF de acreditación**: estructura idéntica a `nominalimpia.dbf`, con exclusión y aviso de trabajadores sin CI/cuenta.
11. **Filtros**: selector de trabajador como combobox con desplegable, filtro por área reactivo en todos los reportes y trabajador elegido siempre visible.
12. **Seguridad en subcuentas**: crear/editar/borrar verifica empresa y movimientos; al crear la primera subcuenta la madre deja de admitir asientos.
13. **Permisos** `@Roles` sobre toda mutación de nómina y reportes salariales; **borrado protegido** de trabajadores y licencias con histórico (409, usar inactivo/anulación).

### Riesgos / pendientes

1. **Sin calendario de días feriados**: `overlapWorkingDays()` excluye solo fines de semana; los feriados nacionales cuentan como laborables en licencias y ausencias.
2. **Afiliación a la seguridad social no verificada** para subsidio/maternidad en el sector no estatal.
3. **Vacaciones a tarifa acumulada**, no a salario medio: decisión contable deliberada que evita el asiento de ajuste; si la entidad exige salario medio habrá que añadirlo.
4. **Adelanto de vacaciones** (saldo 492 en débito) no se reclasifica a una cuenta de adelantos al personal.
5. **Cuota sindical** sin subcuenta propia: viaja en «otras retenciones» (440-0007).
6. **Un solo modelo oficial en PDF** (SC-4-06); el resto sale en CSV y la acreditación en DBF.
7. **Licencias y generadores por licencia huérfanos en el backend**: código válido y testeado pero sin consumidor en la UI; retirarlos exige tocar `LeaveRequest`, `payroll_item.leave_request_id` y sus specs.
8. **Asistencia** sigue sin entrada formal en el menú aunque la ruta `/hr/attendance` funciona y alimenta las horas extra reales de la nómina de salario automática (`/payroll/generate`).
