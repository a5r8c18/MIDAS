import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddObligationAnnulmentSnapshot1800000001000 implements MigrationInterface {
  name = 'AddObligationAnnulmentSnapshot1800000001000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account_receivables" ADD "annulment_snapshot" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_payables" ADD "annulment_snapshot" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "account_receivables" DROP COLUMN "annulment_snapshot"`,
    );
    await queryRunner.query(
      `ALTER TABLE "account_payables" DROP COLUMN "annulment_snapshot"`,
    );
  }
}