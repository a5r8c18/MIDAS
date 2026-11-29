// src/migrations/1794400000000-RestoreCounterpartConceptCatalogFinal.ts
import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Deja el catálogo de conceptos de contrapartida en su estado FINAL esperado,
 * cubriendo los tres desfases que pueden aparecer tras un borrado + reseed:
 *
 *   1. El concepto 38 (Transferencias entre cuentas propias) no está en el
 *      reseed original y desaparece al restaurar solo con `ReseedCounterpartConcepts`.
 *   2. Los conceptos 25, 49, 50, 31, 48, 51, 95 y 101 fueron DESACTIVADOS por
 *      `UpdateCounterpartConcepts1793300000000`, pero el reseed los reinserta
 *      activos y la migración de desactivación ya no se re-ejecuta.
 *   3. El 23 fue renombrado a "Ingresos por ventas" por la misma migración.
 *
 * Estrategia: UPSERT de TODO el catálogo. Inserta si falta, corrige si existe.
 * No borra conceptos ajenos al seed (esos podrían estar en uso y romperían
 * los comprobantes históricos). Los conceptos del seed que ya no se usan
 * quedan con `is_active = false` en lugar de eliminarse.
 *
 * `down()` es intencionalmente vacío: no tiene sentido revertir a un estado
 * inconsistente. Si en el futuro hace falta, se hará con una migración nueva.
 */
export class RestoreCounterpartConceptCatalogFinal1794400000000
  implements MigrationInterface
{
  name = 'RestoreCounterpartConceptCatalogFinal1794400000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // ── Catálogo completo con su estado FINAL ──
    // isActive refleja la decisión de UpdateCounterpartConcepts1793300000000.
    const concepts = [
      // ── Ingresos (activos) ──
      { code: '20',  name: 'Liquidación de Oblig. de Cobros',            direction: 'income',  requiresCustomer: true,  requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Instrumentos de cobro (Transferencia/Recibo/Cheque) para liquidar facturas emitidas (acredita CxC).' },
      { code: '22',  name: 'Ingresos de comedores',                      direction: 'income',  requiresCustomer: true,  requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Recibos de Ingreso — acredita cuentas de ingresos.' },
      { code: '23',  name: 'Ingresos por ventas',                        direction: 'income',  requiresCustomer: true,  requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Recibos de Ingreso — acredita cuentas de ingresos.' }, // ← renombrado por 1793300000000
      { code: '24',  name: 'Depósito de efectivo',                       direction: 'income',  requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Depósito en Cuenta — acredita fondos de caja (efectivo).' },
      { code: '25',  name: 'Depósito de cheques',                        direction: 'income',  requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: false, description: 'Depósito en Cuenta — acredita cheques por depositar.' }, // ← desactivado
      { code: '26',  name: 'Cobros anticipados',                         direction: 'income',  requiresCustomer: true,  requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Transferencia/Cheque recibido — acredita Cobros Anticipados.' },
      { code: '28',  name: 'Liquidación de Cobros Anticipados',          direction: 'income',  requiresCustomer: true,  requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Rebaja de Cobros Anticipados registrados previamente.' },
      { code: '33',  name: 'Ingresos financieros',                       direction: 'income',  requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Documentos de cobro — acredita ingresos financieros.' },
      { code: '46',  name: 'Liq. Oblig. por Cobrar a Trabajadores',      direction: 'income',  requiresCustomer: false, requiresSupplier: false, requiresEmployee: true,  isActive: true,  description: 'Liquidaciones de obligaciones a/de trabajadores.' },
      { code: '49',  name: 'Liq. Oblig. por Cobrar Pend. Doc.',          direction: 'income',  requiresCustomer: true,  requiresSupplier: false, requiresEmployee: false, isActive: false, description: 'Liquidaciones pendientes de documentación.' }, // ← desactivado
      { code: '50',  name: 'Liquidación de Reclamaciones Recibidas',     direction: 'income',  requiresCustomer: true,  requiresSupplier: false, requiresEmployee: false, isActive: false, description: 'Liquidaciones de reclamaciones.' }, // ← desactivado
      { code: '80',  name: 'Efectivo Recibido de la Empresa',            direction: 'income',  requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Operaciones entre dependencias — movimientos de efectivo.' },
      { code: '81',  name: 'Efectivo Recibido de las Unidades',          direction: 'income',  requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Operaciones entre dependencias — movimientos de efectivo.' },

      // ── Egresos (activos) ──
      { code: '21',  name: 'Liquidación de Oblig. de Pagos',             direction: 'expense', requiresCustomer: false, requiresSupplier: true,  requiresEmployee: false, isActive: true,  description: 'Instrumentos de pago (Transferencia/Cheque) para liquidar facturas recibidas (debita CxP).' },
      { code: '27',  name: 'Pagos anticipados',                          direction: 'expense', requiresCustomer: false, requiresSupplier: true,  requiresEmployee: false, isActive: true,  description: 'Transferencia/Cheque emitido — debita Pagos Anticipados.' },
      { code: '29',  name: 'Liquidación de Pagos Anticipados',           direction: 'expense', requiresCustomer: false, requiresSupplier: true,  requiresEmployee: false, isActive: true,  description: 'Rebaja de Pagos Anticipados registrados previamente.' },
      { code: '30',  name: 'Intereses y Comisiones Bancarias',           direction: 'expense', requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Otros pagos/Cheque/Pago automático — debita gasto financiero.' },
      { code: '31',  name: 'Oblig. con Presupuesto (no oblig.)',         direction: 'expense', requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: false, description: 'Pago CR-09 — debita CxP de aporte sin detallar obligaciones.' }, // ← desactivado
      { code: '32',  name: 'Oblig. con Presupuesto (sí oblig.)',         direction: 'expense', requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Pago CR-09 — liquida obligaciones de aporte registradas en Cobros y Pagos.' },
      { code: '34',  name: 'Extracción de salario',                      direction: 'expense', requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Cheque emitido — debita caja (fondo Nóminas).' },
      { code: '35',  name: 'Creación de fondo pagos menores',            direction: 'expense', requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Cheque emitido — debita caja (Pagos Menores).' },
      { code: '36',  name: 'Liquidaciones de nóminas',                   direction: 'expense', requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Cheques/Otros pagos — debita Nómina por Pagar.' },
      { code: '37',  name: 'Reembolso de fondo fijo',                    direction: 'expense', requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Cheque emitido — debita fondo Pagos Menores (reembolso).' },
      { code: '38',  name: 'Transferencias entre cuentas bancarias',     direction: 'both',    requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Traslado de fondos entre cuentas bancarias propias en la misma moneda; con más de dos cuentas solo entre la corriente y la de gastos.' }, // ← faltante en el reseed
      { code: '40',  name: 'Ampliación del fondo fijo',                  direction: 'expense', requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Cheque emitido — debita caja (Pagos Menores).' },
      { code: '47',  name: 'Liq. Oblig. por Pagar a Trabajadores',       direction: 'expense', requiresCustomer: false, requiresSupplier: false, requiresEmployee: true,  isActive: true,  description: 'Liquidaciones de obligaciones a/de trabajadores.' },
      { code: '48',  name: 'Liq. Oblig. por Pagar Pend. Doc.',           direction: 'expense', requiresCustomer: false, requiresSupplier: true,  requiresEmployee: false, isActive: false, description: 'Liquidaciones pendientes de documentación.' }, // ← desactivado
      { code: '51',  name: 'Liquidación de Reclamaciones Emitidas',      direction: 'expense', requiresCustomer: false, requiresSupplier: true,  requiresEmployee: false, isActive: false, description: 'Liquidaciones de reclamaciones.' }, // ← desactivado
      { code: '79',  name: 'Efectivo Transferido para la Empresa',       direction: 'expense', requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Operaciones entre dependencias — movimientos de efectivo.' },
      { code: '82',  name: 'Efectivo Transferido para las Unidades',     direction: 'expense', requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Operaciones entre dependencias — movimientos de efectivo.' },
      { code: '94',  name: 'Anticipo de dietas',                         direction: 'expense', requiresCustomer: false, requiresSupplier: false, requiresEmployee: true,  isActive: true,  description: 'Modelo de Dieta — debita Anticipo a Justificar.' },
      { code: '95',  name: 'Otros anticipos o pagos menores anticipados', direction: 'expense', requiresCustomer: false, requiresSupplier: false, requiresEmployee: true, isActive: false, description: 'Vales de egreso / Modelo de Dieta — debita Anticipo a Justificar.' }, // ← desactivado
      { code: '98',  name: 'Pagos menores en efectivo',                  direction: 'expense', requiresCustomer: false, requiresSupplier: false, requiresEmployee: false, isActive: true,  description: 'Vales de Egreso — debita gastos.' },

      // ── Ambos ──
      { code: '100', name: 'Liquidación de anticipos',                   direction: 'both',    requiresCustomer: false, requiresSupplier: false, requiresEmployee: true,  isActive: true,  description: 'Liquidación de anticipos registrados en caja.' },
      { code: '101', name: 'Liquidación de anticipos (Hoja de Gasto)',   direction: 'both',    requiresCustomer: false, requiresSupplier: false, requiresEmployee: true,  isActive: false, description: 'Liquidación de anticipos usando Hoja de Gasto.' }, // ← desactivado
    ];

    for (const c of concepts) {
      await queryRunner.query(
        `INSERT INTO counterpart_concepts
           (code, name, description, direction,
            requires_customer, requires_supplier, requires_employee,
            requires_document, requires_expense_element, requires_exchange_rate,
            is_active, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (code) DO UPDATE SET
           name                    = EXCLUDED.name,
           description             = EXCLUDED.description,
           direction               = EXCLUDED.direction,
           requires_customer       = EXCLUDED.requires_customer,
           requires_supplier       = EXCLUDED.requires_supplier,
           requires_employee       = EXCLUDED.requires_employee,
           is_active               = EXCLUDED.is_active,
           sort_order              = EXCLUDED.sort_order`,
        [
          c.code,
          c.name,
          c.description,
          c.direction,
          c.requiresCustomer,
          c.requiresSupplier,
          c.requiresEmployee,
          false,
          false,
          false,
          c.isActive,
          parseInt(c.code, 10),
        ],
      );
    }
  }

  async down(): Promise<void> {
    // Migración de datos: no se revierte. Volver atrás dejaría el catálogo
    // en un estado inconsistente (falta el 38, sobran activos, etc.).
  }
}