import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddReceivableCurrencyAndCurrencyRevaluations1800000004000 implements MigrationInterface {
  name = 'AddReceivableCurrencyAndCurrencyRevaluations1800000004000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE account_receivables
        ADD COLUMN IF NOT EXISTS currency VARCHAR(3) NOT NULL DEFAULT 'CUP',
        ADD COLUMN IF NOT EXISTS exchange_rate NUMERIC(8,4) NOT NULL DEFAULT 1
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS currency_revaluations (
        id SERIAL PRIMARY KEY,
        company_id INTEGER NOT NULL,
        document_number VARCHAR(30) NOT NULL,
        revaluation_date DATE NOT NULL,
        rate_source VARCHAR(30) NOT NULL,
        rate_used NUMERIC(12,4) NOT NULL,
        rate_segment VARCHAR(20),
        total_gain NUMERIC(15,2) NOT NULL DEFAULT 0,
        total_loss NUMERIC(15,2) NOT NULL DEFAULT 0,
        voucher_id UUID,
        status VARCHAR(20) NOT NULL DEFAULT 'active',
        annulled_at TIMESTAMP,
        annulment_reason TEXT,
        created_by VARCHAR(255),
        created_at TIMESTAMP NOT NULL DEFAULT now(),
        updated_at TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS currency_revaluation_items (
        id SERIAL PRIMARY KEY,
        revaluation_id INTEGER NOT NULL REFERENCES currency_revaluations(id) ON DELETE CASCADE,
        item_type VARCHAR(10) NOT NULL,
        item_id VARCHAR(50) NOT NULL,
        account_code VARCHAR(30),
        description VARCHAR(255),
        currency VARCHAR(3) NOT NULL,
        foreign_balance NUMERIC(20,4) NOT NULL,
        base_rate NUMERIC(12,4) NOT NULL,
        new_rate NUMERIC(12,4) NOT NULL,
        difference_cup NUMERIC(20,4) NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_cr_company_id" ON currency_revaluations (company_id)`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_cr_status" ON currency_revaluations (status)`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_cri_revaluation_id" ON currency_revaluation_items (revaluation_id)`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_cri_item" ON currency_revaluation_items (item_type, item_id)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS currency_revaluation_items`);
    await queryRunner.query(`DROP TABLE IF EXISTS currency_revaluations`);
    await queryRunner.query(`ALTER TABLE account_receivables DROP COLUMN IF EXISTS exchange_rate`);
    await queryRunner.query(`ALTER TABLE account_receivables DROP COLUMN IF EXISTS currency`);
  }
}