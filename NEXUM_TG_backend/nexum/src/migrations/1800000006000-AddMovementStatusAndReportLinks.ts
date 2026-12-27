import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMovementStatusAndReportLinks1800000006000 implements MigrationInterface {
  name = 'AddMovementStatusAndReportLinks1800000006000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE movements ADD COLUMN IF NOT EXISTS status varchar(20) NOT NULL DEFAULT 'active'`,
    );
    await queryRunner.query(
      `ALTER TABLE movements ADD COLUMN IF NOT EXISTS settled_obligation_id uuid NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE delivery_reports ADD COLUMN IF NOT EXISTS movement_id uuid NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE warehouse_returns ADD COLUMN IF NOT EXISTS movement_id uuid NULL`,
    );

    // Vales de entrega antiguos: VE-<8 primeros chars del id del movimiento>
    await queryRunner.query(`
      UPDATE delivery_reports dr
      SET movement_id = m.id
      FROM movements m
      WHERE dr.company_id = m.company_id
        AND dr.report_number = 'VE-' || substring(m.id::text, 1, 8)
        AND dr.movement_id IS NULL
    `);

    // Devoluciones antiguas: el movimiento guarda el número DA en report_number
    await queryRunner.query(`
      UPDATE warehouse_returns wr
      SET movement_id = m.id
      FROM movements m
      WHERE wr.company_id = m.company_id
        AND m.report_number = wr.return_number
        AND wr.movement_id IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE warehouse_returns DROP COLUMN IF EXISTS movement_id`);
    await queryRunner.query(`ALTER TABLE delivery_reports DROP COLUMN IF EXISTS movement_id`);
    await queryRunner.query(`ALTER TABLE movements DROP COLUMN IF EXISTS settled_obligation_id`);
    await queryRunner.query(`ALTER TABLE movements DROP COLUMN IF EXISTS status`);
  }
}