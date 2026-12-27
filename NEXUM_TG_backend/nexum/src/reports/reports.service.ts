import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ReceptionReport } from '../entities/reception-report.entity';
import { DeliveryReport } from '../entities/delivery-report.entity';
import { Inventory } from '../entities/inventory.entity';
import { Movement } from '../entities/movement.entity';
import { MovementItem } from '../entities/movement-item.entity';
import { Purchase } from '../entities/purchase.entity';
import { Warehouse } from '../entities/warehouse.entity';
import { getMovementType } from '../movements/movement-types.catalog';
import { DataSource, Repository } from 'typeorm';

@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(ReceptionReport)
    private readonly rrRepo: Repository<ReceptionReport>,
    @InjectRepository(DeliveryReport)
    private readonly drRepo: Repository<DeliveryReport>,
    @InjectRepository(Inventory)
    private readonly inventoryRepo: Repository<Inventory>,
    @InjectRepository(Movement)
    private readonly movementRepo: Repository<Movement>,
    @InjectRepository(MovementItem)
    private readonly movementItemRepo: Repository<MovementItem>,
    @InjectRepository(Purchase)
    private readonly purchaseRepo: Repository<Purchase>,
    @InjectRepository(Warehouse)
    private readonly warehouseRepo: Repository<Warehouse>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Los movimientos guardan el identificador del almacén, no su nombre.
   * Devuelve un mapa id/código → nombre para mostrarlo de forma legible.
   */
  private async getWarehouseNameMap(
    companyId: number,
  ): Promise<Map<string, string>> {
    const warehouses = await this.warehouseRepo.find({ where: { companyId } });
    const map = new Map<string, string>();
    for (const w of warehouses) {
      if (w.id) map.set(w.id, w.name);
      if (w.code) map.set(w.code, w.name);
    }
    return map;
  }

  /**
   * Las transferencias antiguas guardaron en el motivo los identificadores de
   * los movimientos, p.ej. "(Salida: cbe8bb43, Entrada: baa1e88e)", ilegibles
   * para el usuario. Se sustituyen por los nombres de los almacenes.
   */
  private cleanTransferReason(
    reason: string | null,
    sourceName: string | null,
    destinationName: string | null,
  ): string | null {
    if (!reason) return reason;

    const legacyNote = /\s*\(Salida:\s*[^,]+,\s*Entrada:\s*[^)]+\)\s*$/i;
    if (!legacyNote.test(reason)) return reason;

    const base = reason.replace(legacyNote, '').trim();
    return sourceName && destinationName
      ? `${base} (${sourceName} \u2192 ${destinationName})`
      : base;
  }

  /**
   * Etiqueta del tipo de comprobante según el código de movimiento
   * (catálogo oficial). `fallback` se usa cuando el código no tiene
   * un tipo de documento propio (p.ej. ventas → vale de entrega).
   */
  private documentTypeForMovement(
    code: string | null | undefined,
    fallback = 'Documento',
  ): string {
    switch (code) {
      case '101': case '201': case '301':
        return 'Carga inicial';
      case '106': case '107': case '206': case '207': case '306': case '307':
        return 'Devolución de ventas';
      case '113': case '213': case '313': case '311':
      case '105': case '205': case '305':
        return 'Ajuste de aumento';
      case '1107': case '2107': case '3107':
        return 'Devolución de compra';
      case '1110': case '2110': case '3110':
      case '1104': case '2104': case '3104': case '3109':
        return 'Ajuste de disminución';
      case '102': case '202': case '402':
        return 'Compra';
      case '112':
        return 'Donación';
      case '108': case '208': case '308':
        return 'Entrada centro de costo';
      case '210': case '310':
        return 'Producción terminada';
      case '103': case '203':
        return 'Transferencia recibida';
      case '1102': case '2102': case '3102':
        return 'Transferencia enviada';
      default:
        return getMovementType(code || '')?.description || fallback;
    }
  }  

  async getReceptionReports(
    companyId: number,
    filters?: {
      fromDate?: string;
      toDate?: string;
      product?: string;
      entity?: string;
      warehouse?: string;
      document?: string;
    },
  ) {
    const reports = await this.rrRepo.find({
      where: { companyId },
      order: { createdAt: 'DESC' },
    });

    // Cargar purchases asociadas para enriquecer con estado del ciclo
    const purchaseIds = reports
      .map((r) => r.purchaseId)
      .filter((id): id is string => !!id);
    const purchases = purchaseIds.length
      ? await this.purchaseRepo.findByIds(purchaseIds)
      : [];
    const purchaseMap = new Map(purchases.map((p) => [p.id, p]));

    let result = reports.map((r) => {
      const parsed = JSON.parse(r.notes || '{}');
      const createdAtStr =
        r.createdAt instanceof Date
          ? r.createdAt.toISOString()
          : String(r.createdAt);
      const purchase = r.purchaseId ? purchaseMap.get(r.purchaseId) : null;
      return {
        id: r.id,
        reportNumber: r.reportNumber,
        reportDate: r.reportDate,
        purchaseId: r.purchaseId,
        isInvoiced: purchase?.isInvoiced ?? false,
        isReconciled: purchase?.isReconciled ?? false,
        invoiceNumber: purchase?.invoiceNumber ?? null,
        supplierName: r.supplierName,
        warehouseId: r.warehouseId,
        receivedBy: r.receivedBy,
        entity: parsed.entity,
        warehouse: parsed.warehouse,
        supplier: parsed.supplier,
        document: parsed.document,
        details: {
          products: parsed.products || [],
          totalAmount: Number(r.totalAmount) || 0,
        },
        transportista: parsed.transportista || null,
        responsables: parsed.responsables || {
          recepcionadoPor: r.receivedBy || null,
        },
        totalItems: r.totalItems,
        status: r.status,
        date: createdAtStr.split('T')[0],
        created_at: createdAtStr,
        documentType: 'IR',
      };
    });

       // ── Entradas que no son recepciones de compra ──
    // Carga inicial, ajustes, devoluciones de venta por anulación, etc.
    // Los movimientos de compra (purchase_id) ya tienen su IR arriba.
    const entryMovements = await this.movementRepo
      .createQueryBuilder('m')
      .where('m.company_id = :companyId', { companyId })
      .andWhere('m.movement_type = :type', { type: 'entry' })
      .andWhere('m.purchase_id IS NULL')
      .andWhere('m.movement_code IS NOT NULL')
      .andWhere("m.status <> 'cancelled'")
      .andWhere('m.movement_code NOT IN (:...skipCodes)', {
        skipCodes: ['103', '203'], // recibos de traslado: tienen su pestaña propia
      })
      .orderBy('m.created_at', 'DESC')
      .getMany();

    const movIds = entryMovements.map((m) => m.id);
    const movItems = movIds.length
      ? await this.movementItemRepo
          .createQueryBuilder('mi')
          .where('mi.movement_id IN (:...ids)', { ids: movIds })
          .getMany()
      : [];
    const itemsByMov = new Map<string, MovementItem[]>();
    for (const it of movItems) {
      const list = itemsByMov.get(it.movementId) || [];
      list.push(it);
      itemsByMov.set(it.movementId, list);
    }
    const warehouseNames = await this.getWarehouseNameMap(companyId);

    const movementRows = entryMovements.map((m) => {
      const products = (itemsByMov.get(m.id) || []).map((i) => ({
        code: i.productCode,
        description: i.productName,
        unit: i.productUnit || '-',
        quantity: Number(i.quantity),
        unitPrice: Number(i.unitPrice),
        amount: Number(i.totalAmount),
      }));
      const dateStr =
        m.createdAt instanceof Date
          ? m.createdAt.toISOString()
          : String(m.createdAt);
      return {
        id: m.id,
        document: m.movementCode || m.id.substring(0, 8),
        documentType: this.documentTypeForMovement(m.movementCode),
        movementCode: m.movementCode,
        entity: m.entityName || m.reason || '-',
        warehouse: m.destinationWarehouse
          ? warehouseNames.get(m.destinationWarehouse) || m.destinationWarehouse
          : '-',
        supplier: m.entityName || '-',
        reason: m.reason || m.movementDescription || null,
        details: {
          products,
          totalAmount: products.length
            ? products.reduce((s, p) => s + p.amount, 0)
            : Number(m.totalAmount) || 0,
        },
        date: dateStr.split('T')[0],
        created_at: dateStr,
        source: 'movement',
      };
    });

    result = [...result, ...movementRows] as any; 

    if (filters?.product) {
      const s = filters.product.toLowerCase();
      result = result.filter((r: any) =>
        r.details?.products?.some(
          (p: any) =>
            p.description?.toLowerCase().includes(s) ||
            p.code?.toLowerCase().includes(s),
        ),
      );
    }
    if (filters?.entity) {
      result = result.filter((r: any) =>
        r.entity?.toLowerCase().includes(filters.entity!.toLowerCase()),
      );
    }
    if (filters?.warehouse) {
      result = result.filter((r: any) =>
        r.warehouse?.toLowerCase().includes(filters.warehouse!.toLowerCase()),
      );
    }
    if (filters?.document) {
      result = result.filter((r: any) =>
        r.document?.toLowerCase().includes(filters.document!.toLowerCase()),
      );
    }
    if (filters?.fromDate) {
      result = result.filter((r: any) => r.date >= filters.fromDate!);
    }
    if (filters?.toDate) {
      result = result.filter((r: any) => r.date <= filters.toDate!);
    }

      result.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );  

    return result;
  }

  async getDeliveryReports(
    companyId: number,
    filters?: {
      fromDate?: string;
      toDate?: string;
      product?: string;
      entity?: string;
      warehouse?: string;
      document?: string;
    },
  ) {
    const reports = (await this.drRepo.find({
      where: { companyId },
      order: { createdAt: 'DESC' },
    })).filter((r) => r.status !== 'cancelled');

    let result = reports.map((r) => {
      const products = JSON.parse(r.products || '[]');
      const dateStr =
        r.reportDate instanceof Date ? r.reportDate.toISOString() : String(r.reportDate || '');
      const createdAtStr =
        r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt);
      return {
        id: r.id,
        movementId: r.movementId || null,
        code: r.reportNumber,
        entity: r.entityName,
        warehouse: r.warehouseName || r.warehouseId,
        document: r.authorizationDocument,
        reportType: r.reportType,
        reason: r.observations,
        details: {
          products: products || [],
          totalAmount: products.reduce((sum: number, p: any) => sum + (Number(p.amount) || 0), 0),
        },
        date: dateStr.split('T')[0],
        created_at: createdAtStr,
        createdByName: r.createdByName,
        movementCode: r.movementCode || null,
        documentType: r.movementCode
          ? this.documentTypeForMovement(r.movementCode, 'Vale de entrega')
          : (r.reportNumber || '').startsWith('VD-')
            ? 'Devolución'
            : 'Vale de entrega',
      };
    });

    if (filters?.product) {
      const s = filters.product.toLowerCase();
      result = result.filter((r: any) =>
        r.details?.products?.some(
          (p: any) =>
            p.description?.toLowerCase().includes(s) ||
            p.code?.toLowerCase().includes(s),
        ),
      );
    }
    if (filters?.entity) {
      result = result.filter((r: any) =>
        r.entity?.toLowerCase().includes(filters.entity!.toLowerCase()),
      );
    }
    if (filters?.warehouse) {
      result = result.filter((r: any) =>
        r.warehouse?.toLowerCase().includes(filters.warehouse!.toLowerCase()),
      );
    }
    if (filters?.document) {
      result = result.filter((r: any) =>
        r.document?.toLowerCase().includes(filters.document!.toLowerCase()),
      );
    }
    if (filters?.fromDate) {
      result = result.filter((r: any) => r.date >= filters.fromDate!);
    }
    if (filters?.toDate) {
      result = result.filter((r: any) => r.date <= filters.toDate!);
    }

    return result;
  }

  async getTransferReports(
    companyId: number,
    filters?: {
      fromDate?: string;
      toDate?: string;
      product?: string;
      sourceWarehouse?: string;
      destinationWarehouse?: string;
    },
  ) {
    const qb = this.movementRepo
      .createQueryBuilder('m')
      .where('m.company_id = :companyId', { companyId })
      .andWhere('m.movement_type = :type', { type: 'transfer' })
      .andWhere("m.status <> 'cancelled'")
      .andWhere('m.source_warehouse IS NOT NULL')
      .andWhere('m.destination_warehouse IS NOT NULL')
      .orderBy('m.created_at', 'DESC');

    // Sólo el movimiento de SALIDA (código 1102/2102/3102) para evitar duplicados
    qb.andWhere('m.movement_code IN (:...exitCodes)', {
      exitCodes: ['1102', '2102', '3102'],
    });

    if (filters?.fromDate) {
      qb.andWhere('m.created_at >= :from', { from: filters.fromDate });
    }
    if (filters?.toDate) {
      qb.andWhere('m.created_at <= :to', { to: filters.toDate + 'T23:59:59' });
    }
    if (filters?.sourceWarehouse) {
      qb.andWhere('m.source_warehouse = :sw', { sw: filters.sourceWarehouse });
    }
    if (filters?.destinationWarehouse) {
      qb.andWhere('m.destination_warehouse = :dw', { dw: filters.destinationWarehouse });
    }

    const movements = await qb.getMany();
    const warehouseNames = await this.getWarehouseNameMap(companyId);

    // Cargar items de todos los movimientos en una sola consulta
    const movIds = movements.map((m) => m.id);
    const allItems =
      movIds.length > 0
        ? await this.movementItemRepo
            .createQueryBuilder('mi')
            .where('mi.movement_id IN (:...ids)', { ids: movIds })
            .getMany()
        : [];

    const itemsByMovId = new Map<string, MovementItem[]>();
    for (const item of allItems) {
      const list = itemsByMovId.get(item.movementId) || [];
      list.push(item);
      itemsByMovId.set(item.movementId, list);
    }

    let result = movements.map((m) => {
      const items = itemsByMovId.get(m.id) || [];
      const products = items.map((i) => ({
        code: i.productCode,
        description: i.productName,
        unit: i.productUnit || '-',
        quantity: i.quantity,
        unitPrice: Number(i.unitPrice),
        amount: Number(i.totalAmount),
      }));
      const totalAmount = products.reduce((s, p) => s + p.amount, 0);
      const dateStr =
        m.createdAt instanceof Date
          ? m.createdAt.toISOString()
          : String(m.createdAt);

      const sourceName = m.sourceWarehouse
        ? warehouseNames.get(m.sourceWarehouse) || m.sourceWarehouse
        : null;
      const destinationName = m.destinationWarehouse
        ? warehouseNames.get(m.destinationWarehouse) || m.destinationWarehouse
        : null;

      return {
        id: m.id,
        relatedMovementId: m.relatedMovementId,
        movementCode: m.movementCode,
        movementDescription: m.movementDescription,
        category: m.category,
        sourceWarehouse: sourceName,
        destinationWarehouse: destinationName,
        reason: this.cleanTransferReason(m.reason, sourceName, destinationName),
        userName: m.userName,
        details: { products, totalAmount },
        date: dateStr.split('T')[0],
        created_at: dateStr,
      };
    });

    if (filters?.product) {
      const s = filters.product.toLowerCase();
      result = result.filter((r) =>
        r.details.products.some(
          (p) =>
            p.description.toLowerCase().includes(s) ||
            p.code.toLowerCase().includes(s),
        ),
      );
    }

    return result;
  }

  async getDashboardStats(companyId: number) {
    const inv = await this.inventoryRepo.find({ where: { companyId } });
    const movements = await this.movementRepo.find({ where: { companyId } });
    const purchaseCount = await this.purchaseRepo.count({
      where: { companyId },
    });

    const totalProducts = inv.length;
    const totalStock = inv.reduce((sum, i) => sum + i.stock, 0);
    const totalValue = inv.reduce(
      (sum, i) => sum + i.stock * Number(i.unitPrice),
      0,
    );
    const lowStockItems = inv.filter(
      (i) => i.stockLimit > 0 && i.stock <= i.stockLimit,
    );
    const totalEntries = movements.filter(
      (m) => m.movementType === 'entry',
    ).length;
    const totalExits = movements.filter(
      (m) => m.movementType === 'exit',
    ).length;
    const totalReturns = movements.filter(
      (m) => m.movementType === 'return',
    ).length;

    return {
      totalProducts,
      totalStock,
      totalValue,
      lowStockCount: lowStockItems.length,
      lowStockItems: lowStockItems.map((i) => ({
        productCode: i.productCode,
        productName: i.productName,
        stock: i.stock,
        stockLimit: i.stockLimit,
      })),
      totalEntries,
      totalExits,
      totalReturns,
      totalPurchases: purchaseCount,
    };
  }

    /**
   * Conciliación de saldos de inventario: compara el valor de las
   * existencias del módulo de inventario (stock × costo promedio) con el
   * saldo contable de las cuentas de inventario según comprobantes
   * confirmados (183 insumos, 188 producción terminada, 189 mercancías).
   */
  async getInventoryBalanceCheck(companyId: number, includeDrafts = true) {
    const ACCOUNTS = [
      { accountCode: '183', category: 'insumo', label: 'Insumos' },
      { accountCode: '188', category: 'produccion', label: 'Producción terminada' },
      { accountCode: '189', category: 'mercancia', label: 'Mercancías para la venta' },
    ];

    // Valor del inventario por categoría de producto.
    const invRows: { category: string; value: string }[] = await this.dataSource.query(
      `SELECT COALESCE(iw.category, p.category, 'mercancia') AS category,
              SUM(iw.stock * iw.unit_price) AS value
         FROM inventory_warehouse iw
         LEFT JOIN products p
           ON p.company_id = iw.company_id AND p.product_code = iw.product_code
        WHERE iw.company_id = $1 AND iw."isActive" = true
        GROUP BY 1`,
      [companyId],
    );
    const inventoryByCategory = new Map(
      invRows.map((r) => [r.category, Number(r.value) || 0]),
    );

    // Saldos contables por código efectivo (subcuenta si la línea la tiene).
    const statusFilter = includeDrafts
      ? "v.status <> 'cancelled'"
      : "v.status = 'posted'";
    const accRows: { code: string; debit: string; credit: string }[] =
      await this.dataSource.query(
        `SELECT COALESCE(NULLIF(vl.subaccount_code, ''), vl.account_code) AS code,
                SUM(vl.debit) AS debit,
                SUM(vl.credit) AS credit
           FROM voucher_lines vl
           INNER JOIN vouchers v ON v.id = vl.voucher_id
          WHERE v.company_id = $1
            AND ${statusFilter}
          GROUP BY 1`,
        [companyId],
      );
    const accountingByCode = new Map<string, number>();
    for (const r of accRows) {
      const bal = (Number(r.debit) || 0) - (Number(r.credit) || 0);
      accountingByCode.set(r.code, (accountingByCode.get(r.code) || 0) + bal);
    }
    const accountingBalance = (code: string): number => {
      let total = 0;
      for (const [accCode, bal] of accountingByCode) {
        if (accCode === code || accCode.startsWith(`${code}-`)) total += bal;
      }
      return Math.round(total * 100) / 100;
    };

    const NAMES: Record<string, string> = {
      '183': 'Materias Primas y Materiales',
      '188': 'Producción Terminada',
      '189': 'Mercancías para la Venta',
    };

    return ACCOUNTS.map(({ accountCode, category, label }) => {
      const inventoryValue =
        Math.round((inventoryByCategory.get(category) || 0) * 100) / 100;
      const acc = accountingBalance(accountCode);
      return {
        accountCode,
        accountName: NAMES[accountCode],
        category: label,
        inventoryValue,
        accountingBalance: acc,
        difference: Math.round((inventoryValue - acc) * 100) / 100,
      };
    });
  }
}