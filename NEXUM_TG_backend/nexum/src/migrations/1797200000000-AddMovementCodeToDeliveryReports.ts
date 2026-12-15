import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Los vales/informes de salida no guardaban el código de movimiento, por lo
 * que el reporte no podía distinguir un vale de entrega de una devolución
 * de compra o un ajuste. Se backfillan los VE-/VD- por el prefijo del id
 * de movimiento embebido en report_number.
 */
export class AddMovementCodeToDeliveryReports1797200000000 implements MigrationInterface {
  name = 'AddMovementCodeToDeliveryReports1797200000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE delivery_reports
         ADD COLUMN IF NOT EXISTS movement_code character varying(10)`,
    );
    await queryRunner.query(
      `UPDATE delivery_reports dr
          SET movement_code = m.movement_code
         FROM movements m
        WHERE dr.movement_code IS NULL
          AND (
            dr.report_number = 'VE-' || substring(m.id::text from 1 for 8)
            OR dr.report_number = 'VD-' || substring(m.id::text from 1 for 8)
          )`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE delivery_reports DROP COLUMN IF EXISTS movement_code`,
    );
  }
}