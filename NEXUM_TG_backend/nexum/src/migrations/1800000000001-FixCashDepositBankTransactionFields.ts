import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Corrige los comprobantes bancarios generados por depósitos desde Caja
 * (concepto 24, `source_module = 'cash'`) que antes guardaban:
 *
 *   description = <comentario del usuario>     ← incorrecto
 *   notes       = NULL                          ← incorrecto
 *
 * Ahora deben quedar:
 *
 *   description = <tipo de documento usado en Caja>   (p. ej. "Modelo de depósito en cuenta")
 *   notes       = <comentario del usuario>
 *
 * La migración es idempotente y segura:
 *  - Solo toca filas con `source_module = 'cash'` y `counterpart_concept_code = '24'`.
 *  - Solo rellena `notes` cuando está vacío (`NULL` o cadena vacía), para no
 *    pisar comentarios que el usuario haya editado posteriormente.
 *  - Solo reescribe `description` cuando encuentra el `CashMovement` origen.
 */
export class FixCashDepositBankTransactionFields1800000000001
  implements MigrationInterface
{
  name = 'FixCashDepositBankTransactionFields1800000000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      WITH cm AS (
        SELECT
          bt.id            AS tx_id,
          bt.description   AS old_description,
          c.description    AS cm_description,
          c.document_type  AS cm_document_type
        FROM bank_transactions bt
        INNER JOIN cash_movements c
          ON c.movement_number = bt.reference_number
         AND c.company_id      = bt.company_id
        WHERE bt.counterpart_concept_code = '24'
          AND bt.source_module            = 'cash'
          AND bt.reference_number IS NOT NULL
      )
      UPDATE bank_transactions bt
         SET description = CASE cm.cm_document_type
                             WHEN 'deposito_cuenta'    THEN 'Modelo de depósito en cuenta'
                             WHEN 'otros_pagos'        THEN 'Otros pagos'
                             WHEN 'liquidacion_pago'   THEN 'Liquidación de documento de pago'
                             WHEN 'modelo_dieta'       THEN 'Modelo de dieta'
                             WHEN 'transferencia_fondos' THEN 'Transferencia entre fondos'
                             WHEN 'recibo_ingreso'     THEN 'Recibo de ingresos'
                             WHEN 'liquidacion_cobro'  THEN 'Liquidación de documentos de cobro'
                             WHEN 'otros_cobros'       THEN 'Otros cobros'
                             WHEN 'carga_inicial'      THEN 'Carga inicial'
                             WHEN 'apertura'           THEN 'Apertura'
                             ELSE COALESCE(cm.cm_document_type, bt.description)
                           END,
             notes       = COALESCE(
                             NULLIF(TRIM(bt.notes), ''),
                             NULLIF(TRIM(cm.old_description), ''),
                             NULLIF(TRIM(cm.cm_description), '')
                           )
        FROM cm
       WHERE bt.id = cm.tx_id
    `);
  }

  async down(): Promise<void> {
    // Migración de datos: no se revierte. Volver atrás dejaría los
    // comprobantes con el formato antiguo (incorrecto).
  }
}