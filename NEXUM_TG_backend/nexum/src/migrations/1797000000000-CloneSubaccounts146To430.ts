import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Clona las subcuentas de la 146 (Pagos Anticipados a Suministradores)
 * bajo la 430 (Cobros Anticipados) para todas las empresas, tomando
 * tipo y naturaleza de la cuenta padre 430 (acreedora). Idempotente:
 * no duplica códigos existentes ni cuentas usadas en asientos.
 */
export class CloneSubaccounts146To4301797000000000 implements MigrationInterface {
  name = 'CloneSubaccounts146To4301797000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    // Clona cada subcuenta directa de la 146 (146-XXXX → 430-XXXX).
    await queryRunner.query(`
      INSERT INTO accounts (
        "companyId", code, name, description, type, nature, level,
        group_number, parent_code, parent_account_id, balance,
        is_active, allows_movements
      )
      SELECT
        s."companyId",
        '430-' || substring(s.code from 5),
        s.name,
        s.description,
        p.type,
        p.nature,
        s.level,
        p.group_number,
        '430',
        p.id,
        0,
        true,
        s.allows_movements
      FROM accounts s
      JOIN accounts p
        ON p."companyId" = s."companyId" AND p.code = '430'
      WHERE s.parent_code = '146'
        AND s.code LIKE '146-%'
        AND NOT EXISTS (
          SELECT 1 FROM accounts x
          WHERE x."companyId" = s."companyId"
            AND x.code = '430-' || substring(s.code from 5)
        )
    `);

    // Si la 430 quedó con subcuentas, pasa a agrupadora.
    await queryRunner.query(`
      UPDATE accounts p
      SET allows_movements = false
      WHERE p.code = '430'
        AND p.allows_movements = true
        AND EXISTS (
          SELECT 1 FROM accounts c
          WHERE c."companyId" = p."companyId" AND c.parent_code = '430'
        )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Solo elimina las subcuentas clonadas que nunca se usaron en un asiento.
    await queryRunner.query(`
      DELETE FROM accounts a
      WHERE a.parent_code = '430'
        AND a.code LIKE '430-%'
        AND NOT EXISTS (
          SELECT 1 FROM voucher_lines vl WHERE vl.account_id = a.id
        )
    `);
    await queryRunner.query(`
      UPDATE accounts p
      SET allows_movements = true
      WHERE p.code = '430'
        AND NOT EXISTS (
          SELECT 1 FROM accounts c
          WHERE c."companyId" = p."companyId" AND c.parent_code = '430'
        )
    `);
  }
}