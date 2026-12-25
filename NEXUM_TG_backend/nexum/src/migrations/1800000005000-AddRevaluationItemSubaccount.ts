import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRevaluationItemSubaccount1800000005000 implements MigrationInterface {
  name = 'AddRevaluationItemSubaccount1800000005000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE currency_revaluation_items
        ADD COLUMN IF NOT EXISTS subaccount_code VARCHAR(30)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE currency_revaluation_items DROP COLUMN IF EXISTS subaccount_code
    `);
  }
}