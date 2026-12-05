import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePaymentAllocations1800000002000 implements MigrationInterface {
  name = 'CreatePaymentAllocations1800000002000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "payment_allocations" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "payment_id" uuid NOT NULL,
        "account_receivable_id" uuid,
        "account_payable_id" uuid,
        "amount" numeric(12,2) NOT NULL,
        "company_id" integer NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_payment_allocations" PRIMARY KEY ("id"),
        CONSTRAINT "FK_pa_payment" FOREIGN KEY ("payment_id")
          REFERENCES "payments"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_pa_ar" FOREIGN KEY ("account_receivable_id")
          REFERENCES "account_receivables"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_pa_ap" FOREIGN KEY ("account_payable_id")
          REFERENCES "account_payables"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_pa_company" FOREIGN KEY ("company_id")
          REFERENCES "companies"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_pa_payment" ON "payment_allocations" ("payment_id")`);
    await queryRunner.query(`CREATE INDEX "IDX_pa_ar" ON "payment_allocations" ("account_receivable_id")`);
    await queryRunner.query(`CREATE INDEX "IDX_pa_ap" ON "payment_allocations" ("account_payable_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "payment_allocations"`);
  }
}