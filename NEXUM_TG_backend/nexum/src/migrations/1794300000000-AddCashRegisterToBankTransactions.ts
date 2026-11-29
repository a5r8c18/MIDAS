import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Concepto 24 (Depósito de efectivo en cuenta): el comprobante bancario
 * guarda el fondo de caja del que sale el efectivo, para generar el egreso
 * en Caja y el asiento (débito banco / crédito fondo) en ambos sentidos.
 * El backfill enlaza los depósitos ya registrados desde Caja.
 */
export class AddCashRegisterToBankTransactions1794300000000
  implements MigrationInterface
{
  name = 'AddCashRegisterToBankTransactions1794300000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE bank_transactions
         ADD COLUMN IF NOT EXISTS cash_register_id uuid NULL`,
    );

    await queryRunner.query(
      `UPDATE bank_transactions bt SET cash_register_id = cm.cash_register_id
         FROM cash_movements cm
         WHERE cm.company_id = bt.company_id
           AND cm.document_type = 'deposito_cuenta'
           AND cm.document_number = bt.transaction_number
           AND bt.cash_register_id IS NULL`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE bank_transactions DROP COLUMN IF EXISTS cash_register_id`,
    );
  }
}
