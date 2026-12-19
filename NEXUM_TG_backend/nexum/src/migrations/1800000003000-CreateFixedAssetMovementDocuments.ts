import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFixedAssetMovementDocuments1800000003000 implements MigrationInterface {
  name = 'CreateFixedAssetMovementDocuments1800000003000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS fixed_asset_movement_documents (
        id SERIAL PRIMARY KEY,
        company_id INTEGER NOT NULL,
        document_number VARCHAR(30) NOT NULL,
        movement_type VARCHAR(20) NOT NULL,
        detail_type VARCHAR(50),
        movement_date DATE NOT NULL,
        reason TEXT,
        comment TEXT,
        total_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
        status VARCHAR(20) NOT NULL DEFAULT 'active',
        annulled_at TIMESTAMP,
        annulment_reason TEXT,
        created_by VARCHAR(255),
        created_at TIMESTAMP NOT NULL DEFAULT now(),
        updated_at TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS fixed_asset_movement_document_items (
        id SERIAL PRIMARY KEY,
        document_id INTEGER NOT NULL REFERENCES fixed_asset_movement_documents(id) ON DELETE CASCADE,
        asset_id INTEGER NOT NULL,
        asset_code VARCHAR(50) NOT NULL,
        asset_name VARCHAR(255) NOT NULL,
        snapshot JSONB NOT NULL,
        voucher_id UUID,
        finance_refs JSONB,
        created_at TIMESTAMP NOT NULL DEFAULT now(),
        updated_at TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_famd_company_id" ON fixed_asset_movement_documents (company_id)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_famd_type" ON fixed_asset_movement_documents (movement_type)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_famd_status" ON fixed_asset_movement_documents (status)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_famdi_document_id" ON fixed_asset_movement_document_items (document_id)`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_famdi_asset_id" ON fixed_asset_movement_document_items (asset_id)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS fixed_asset_movement_document_items`);
    await queryRunner.query(`DROP TABLE IF EXISTS fixed_asset_movement_documents`);
  }
}