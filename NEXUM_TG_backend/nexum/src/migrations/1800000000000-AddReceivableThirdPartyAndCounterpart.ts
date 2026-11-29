import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Añade a `account_receivables` los campos que necesita la CxC manual:
 *  - `third_party_type`      → 'customer' | 'worker'
 *  - `counterpart_account`   → cuenta contable del nomenclador (contrapartida)
 *  - `counterpart_subaccount`→ subcuenta opcional de la contrapartida
 *
 * Las CxC que provienen de una factura no usan estos campos (quedan NULL).
 */
export class AddReceivableThirdPartyAndCounterpart1800000000000
  implements MigrationInterface
{
  name = 'AddReceivableThirdPartyAndCounterpart1800000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE account_receivables
        ADD COLUMN IF NOT EXISTS third_party_type varchar(10) NULL,
        ADD COLUMN IF NOT EXISTS counterpart_account varchar(20) NULL,
        ADD COLUMN IF NOT EXISTS counterpart_subaccount varchar(30) NULL
    `);
    await queryRunner.query(`
      ALTER TABLE account_receivables
        ADD CONSTRAINT chk_ar_third_party_type
        CHECK (third_party_type IS NULL OR third_party_type IN ('customer','worker'))
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE account_receivables DROP CONSTRAINT IF EXISTS chk_ar_third_party_type`,
    );
    await queryRunner.query(`
      ALTER TABLE account_receivables
        DROP COLUMN IF EXISTS third_party_type,
        DROP COLUMN IF EXISTS counterpart_account,
        DROP COLUMN IF EXISTS counterpart_subaccount
    `);
  }
}