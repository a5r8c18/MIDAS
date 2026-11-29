// src/migrations/1794500000000-AddOnlinePaymentConcept19.ts
import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Concepto 19 — Ingresos por Pago en Línea.
 *
 * El código (finance.service.ts) lo exige desde hace tiempo:
 *   - ONLINE_PAYMENT_CONCEPT = '19' — lo usa `INCOME_ACCOUNT_CONCEPTS`
 *     para validar el comprobante y para calcular el neto al banco
 *     (ingreso bruto − comisión).
 *   - Cuenta de ingreso fija: 900.  Subcuenta la elige el usuario.
 *   - Cuenta de gasto (comisión): 835.  Subcuenta la elige el usuario;
 *     si no, se usa la 835-0010 por defecto.
 *
 * Pero ninguna migración previa lo insertaba: solo el seed original,
 * que no lo incluyó. Sin esta migración, registrar un cobro por pago
 * en línea falla con "concepto no existe o no está activo".
 *
 * Es un UPSERT idempotente: si el 19 ya existe, corrige nombre/dirección/
 * flags sin duplicarlo; si falta, lo inserta.
 */
export class AddOnlinePaymentConcept191794500000000
  implements MigrationInterface
{
  name = 'AddOnlinePaymentConcept191794500000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO counterpart_concepts
         (code, name, description, direction,
          requires_customer, requires_supplier, requires_employee,
          requires_document, requires_expense_element, requires_exchange_rate,
          is_active, sort_order)
       VALUES ('19', 'Ingresos por Pago en Línea',
               'Cobros recibidos por pasarela de pago. El banco descuenta su comisión: Débito banco (neto) + Débito 835 (comisión) / Crédito 900 (bruto).',
               'income', true, false, false, false, false, false, true, 19)
       ON CONFLICT (code) DO UPDATE SET
         name              = EXCLUDED.name,
         description       = EXCLUDED.description,
         direction         = EXCLUDED.direction,
         requires_customer = EXCLUDED.requires_customer,
         is_active         = EXCLUDED.is_active,
         sort_order        = EXCLUDED.sort_order`,
    );
  }

  async down(): Promise<void> {
    // Migración de datos: no se revierte. Desactivar o borrar el 19 dejaría
    // inoperante el cobro por pago en línea.
  }
}