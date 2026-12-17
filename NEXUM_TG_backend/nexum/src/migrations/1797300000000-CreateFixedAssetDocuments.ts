import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFixedAssetDocuments1797300000000 implements MigrationInterface {
  name = 'CreateFixedAssetDocuments1797300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS fixed_asset_documents (
        id SERIAL PRIMARY KEY,
        company_id INTEGER NOT NULL,
        document_number VARCHAR(30) NOT NULL,
        acquisition_type VARCHAR(30) NOT NULL,
        supplier_id UUID,
        supplier_name VARCHAR(255),
        supplier_nit VARCHAR(50),
        document_ref VARCHAR(100),
        comment TEXT,
        currency VARCHAR(3) NOT NULL DEFAULT 'CUP',
        exchange_rate NUMERIC(14,6) NOT NULL DEFAULT 1,
        total_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
        total_amount_cup NUMERIC(15,2) NOT NULL DEFAULT 0,
        counterpart_account_code VARCHAR(50),
        voucher_id UUID,
        payable_id UUID,
        status VARCHAR(20) NOT NULL DEFAULT 'active',
        annulled_at TIMESTAMP,
        annulment_reason TEXT,
        created_by VARCHAR(255),
        created_at TIMESTAMP NOT NULL DEFAULT now(),
        updated_at TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_fad_company_id" ON fixed_asset_documents (company_id)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_fad_status" ON fixed_asset_documents (status)`,
    );
    await queryRunner.query(
      `ALTER TABLE fixed_assets ADD COLUMN IF NOT EXISTS document_id INTEGER`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_fixed_assets_document_id" ON fixed_assets (document_id)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE fixed_assets DROP COLUMN IF EXISTS document_id`);
    await queryRunner.query(`DROP TABLE IF EXISTS fixed_asset_documents`);
  }
}