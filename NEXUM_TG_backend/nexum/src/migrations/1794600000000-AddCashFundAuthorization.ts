import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Fondo de caja — autorización e historial (Res. 494/2016 MFP):
 * - Importe autorizado, cuenta bancaria que financia y datos de la autorización.
 * - Historial de cambios en cash_register_authorizations.
 * - Recibo de fondo en cash_movements (kind, cuenta banco, doc. bancario, tx vinculado).
 * authorized_amount queda NULL = pendiente de autorizar (sin backfill).
 */
export class AddCashFundAuthorization1794600000000 implements MigrationInterface {
  name = 'AddCashFundAuthorization1794600000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "cash_registers"
        ADD COLUMN IF NOT EXISTS "authorized_amount" numeric(14,2),
        ADD COLUMN IF NOT EXISTS "bank_account_id" uuid,
        ADD COLUMN IF NOT EXISTS "authorized_at" timestamptz,
        ADD COLUMN IF NOT EXISTS "authorized_by" varchar(200),
        ADD COLUMN IF NOT EXISTS "authorization_reference" varchar(200)
    `);
    await queryRunner.query(`
      ALTER TABLE "cash_registers"
        ADD CONSTRAINT "FK_cash_registers_bank_account"
        FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE NO ACTION
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "cash_register_authorizations" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "cash_register_id" uuid NOT NULL,
        "event_type" varchar(20) NOT NULL,
        "previous_amount" numeric(14,2),
        "new_amount" numeric(14,2),
        "previous_bank_account_id" uuid,
        "new_bank_account_id" uuid,
        "reference" varchar(200),
        "reason" text,
        "changed_by" varchar(200),
        "company_id" integer NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_cash_register_authorizations" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "cash_register_authorizations"
        ADD CONSTRAINT "FK_cra_cash_register"
        FOREIGN KEY ("cash_register_id") REFERENCES "cash_registers"("id") ON DELETE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "cash_register_authorizations"
        ADD CONSTRAINT "FK_cra_company"
        FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "cash_movements"
        ADD COLUMN IF NOT EXISTS "fund_receipt_kind" varchar(20),
        ADD COLUMN IF NOT EXISTS "bank_account_id" uuid,
        ADD COLUMN IF NOT EXISTS "bank_document_number" varchar(100),
        ADD COLUMN IF NOT EXISTS "bank_transaction_id" uuid
    `);
    await queryRunner.query(`
      ALTER TABLE "cash_movements"
        ADD CONSTRAINT "FK_cash_movements_bank_account"
        FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "cash_movements"
        ADD CONSTRAINT "FK_cash_movements_bank_transaction"
        FOREIGN KEY ("bank_transaction_id") REFERENCES "bank_transactions"("id") ON DELETE NO ACTION
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "cash_movements" DROP CONSTRAINT IF EXISTS "FK_cash_movements_bank_transaction"`);
    await queryRunner.query(`ALTER TABLE "cash_movements" DROP CONSTRAINT IF EXISTS "FK_cash_movements_bank_account"`);
    await queryRunner.query(`
      ALTER TABLE "cash_movements"
        DROP COLUMN IF EXISTS "bank_transaction_id",
        DROP COLUMN IF EXISTS "bank_document_number",
        DROP COLUMN IF EXISTS "bank_account_id",
        DROP COLUMN IF EXISTS "fund_receipt_kind"
    `);
    await queryRunner.query(`ALTER TABLE "cash_register_authorizations" DROP CONSTRAINT IF EXISTS "FK_cra_company"`);
    await queryRunner.query(`ALTER TABLE "cash_register_authorizations" DROP CONSTRAINT IF EXISTS "FK_cra_cash_register"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "cash_register_authorizations"`);
    await queryRunner.query(`ALTER TABLE "cash_registers" DROP CONSTRAINT IF EXISTS "FK_cash_registers_bank_account"`);
    await queryRunner.query(`
      ALTER TABLE "cash_registers"
        DROP COLUMN IF EXISTS "authorization_reference",
        DROP COLUMN IF EXISTS "authorized_by",
        DROP COLUMN IF EXISTS "authorized_at",
        DROP COLUMN IF EXISTS "bank_account_id",
        DROP COLUMN IF EXISTS "authorized_amount"
    `);
  }
}