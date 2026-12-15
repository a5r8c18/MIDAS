import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Agrega la categoría contable a cada fila de stock. Es la que define la
 * cuenta de inventario (183/188/189) en el reporte de conciliación:
 * el producto puede cambiar de categoría en catálogo, pero la mercancía
 * ya ingresada conserva la cuenta con que entró.
 */
export class AddCategoryToInventoryWarehouse1797100000000 implements MigrationInterface {
  name = 'AddCategoryToInventoryWarehouse1797100000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE inventory_warehouse
         ADD COLUMN IF NOT EXISTS category character varying(20)`,
    );
    await queryRunner.query(
      `UPDATE inventory_warehouse iw
          SET category = p.category
         FROM products p
        WHERE p.company_id = iw.company_id
          AND p.product_code = iw.product_code
          AND p.category IS NOT NULL`,
    );
    await queryRunner.query(
      `UPDATE inventory_warehouse SET category = 'mercancia' WHERE category IS NULL`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE inventory_warehouse DROP COLUMN IF EXISTS category`,
    );
  }
}