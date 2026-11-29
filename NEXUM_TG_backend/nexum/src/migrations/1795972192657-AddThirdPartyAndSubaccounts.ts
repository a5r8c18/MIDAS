import { MigrationInterface, QueryRunner } from "typeorm";

export class AddThirdPartyAndSubaccounts1795972192657 implements MigrationInterface {
    name = 'AddThirdPartyAndSubaccounts1795972192657'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Solo los cambios necesarios para CxP y CxC manual
        await queryRunner.query(`ALTER TABLE "account_payables" ADD "third_party_type" character varying(10)`);
        await queryRunner.query(`ALTER TABLE "account_payables" ADD "counterpart_subaccount" character varying(30)`);
        await queryRunner.query(`ALTER TABLE "account_receivables" ADD "receivable_subaccount" character varying(30)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "account_receivables" DROP COLUMN "receivable_subaccount"`);
        await queryRunner.query(`ALTER TABLE "account_payables" DROP COLUMN "counterpart_subaccount"`);
        await queryRunner.query(`ALTER TABLE "account_payables" DROP COLUMN "third_party_type"`);
    }

}