import { Injectable, NotFoundException, BadRequestException, Inject, forwardRef, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { FixedAsset } from '../entities/fixed-asset.entity';
import { FixedAssetArea } from '../entities/fixed-asset-area.entity';
import { DepreciationCatalog } from '../entities/depreciation-catalog.entity';
import { DepreciationHistory } from '../entities/depreciation-history.entity';
import { FixedAssetInventory } from '../entities/fixed-asset-inventory.entity';
import { Employee } from '../entities/employee.entity';
import { Supplier } from '../entities/supplier.entity';
import { CostCenter } from '../entities/cost-center.entity';
import { CUBAN_DEPRECIATION_CATALOG } from '../seeds/depreciation-catalog-cuba.seed';
import { VoucherService } from '../accounting/voucher.service';
import { AccountMappingService } from '../accounting/account-mapping.service';
import { MappingType } from '../entities/account-mapping.entity';
import { Account } from '../entities/account.entity';
import { AuditService } from '../audit/audit.service';
import { AuditAction, AuditResource } from '../entities/audit-log.entity';
import { FinanceService } from '../finance/finance.service';
import { FixedAssetDocument } from '../entities/fixed-asset-document.entity';
import { CreateAssetDocumentDto, AssetDocumentItemDto } from './dto/fixed-asset.dto';
import { ExchangeRatesService } from '../exchange-rates/exchange-rates.service';
import { DocumentSequenceService } from '../common/sequence/document-sequence.service';
import { FixedAssetMovementDocument } from '../entities/fixed-asset-movement-document.entity';
import { FixedAssetMovementDocumentItem } from '../entities/fixed-asset-movement-document-item.entity';
import { CreateDisposalDocumentDto, CreateTransferDocumentDto } from './dto/fixed-asset.dto';

@Injectable()
export class FixedAssetsService {
  private readonly logger = new Logger(FixedAssetsService.name);

  private static readonly DEPRECIATION_SUBELEMENT = '70100';

  private static getMonthEndDate(year: number, month: number): string {
    const lastDay = new Date(year, month, 0).getDate();
    return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  }

  constructor(
    @Inject(forwardRef(() => VoucherService))
    private readonly voucherService: VoucherService,
    @InjectRepository(FixedAsset)
    private readonly assetRepo: Repository<FixedAsset>,
    @InjectRepository(FixedAssetArea)
    private readonly areaRepo: Repository<FixedAssetArea>,
    @InjectRepository(DepreciationHistory)
    private readonly depreciationHistoryRepo: Repository<DepreciationHistory>,
    @InjectRepository(DepreciationCatalog)
    private readonly catalogRepo: Repository<DepreciationCatalog>,
    @InjectRepository(FixedAssetInventory)
    private readonly inventoryRepo: Repository<FixedAssetInventory>,
    @InjectRepository(Employee)
    private readonly employeeRepo: Repository<Employee>,
    @InjectRepository(Supplier)
    private readonly supplierRepo: Repository<Supplier>,
    @InjectRepository(CostCenter)
    private readonly costCenterRepo: Repository<CostCenter>,
    @Inject(forwardRef(() => FinanceService))
    private readonly financeService: FinanceService,
    private readonly accountMappingService: AccountMappingService,
    private readonly auditService: AuditService,
    private readonly exchangeRatesService: ExchangeRatesService,
    private readonly sequenceService: DocumentSequenceService,
    @InjectRepository(FixedAssetDocument)
    private readonly documentRepo: Repository<FixedAssetDocument>,
        @InjectRepository(FixedAssetMovementDocument)
    private readonly movementDocRepo: Repository<FixedAssetMovementDocument>,
    @InjectRepository(FixedAssetMovementDocumentItem)
    private readonly movementDocItemRepo: Repository<FixedAssetMovementDocumentItem>,
    private readonly dataSource: DataSource,
  ) {}

  // ──────────────── CRUD BÁSICO ────────────────

  async findAll(
    companyId: number,
    filters?: { status?: string; group_number?: string; search?: string },
    pagination?: { page?: number; limit?: number },
  ) {
    const qb = this.assetRepo
      .createQueryBuilder('a')
      .where('a.company_id = :companyId', { companyId });

    if (filters?.status) {
      qb.andWhere('a.status = :status', { status: filters.status });
    }
    if (filters?.group_number) {
      qb.andWhere('a.group_number = :gn', {
        gn: parseInt(filters.group_number),
      });
    }
    if (filters?.search) {
      qb.andWhere(
        '(LOWER(a.name) LIKE :s OR LOWER(a.asset_code) LIKE :s OR LOWER(a.description) LIKE :s)',
        { s: `%${filters.search.toLowerCase()}%` },
      );
    }

    qb.orderBy('a.createdAt', 'DESC');

    const page = pagination?.page ? parseInt(String(pagination.page)) : 1;
    const limit = pagination?.limit ? parseInt(String(pagination.limit)) : 50;
    const skip = (page - 1) * limit;

    qb.skip(skip).take(limit);

    const [assets, total] = await qb.getManyAndCount();

    return {
      assets,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(companyId: number, id: number) {
    const asset = await this.assetRepo.findOneBy({ id, companyId });
    if (!asset) throw new NotFoundException(`Activo fijo #${id} no encontrado`);
    return { asset };
  }

  async create(
    companyId: number,
    data: {
      assetCode: string;
      name: string;
      description?: string;
      groupNumber: number;
      subgroup: string;
      subgroupDetail?: string;
      acquisitionValue: number;
      acquisitionDate: string;
      acquisitionType?: 'compra' | 'donacion' | 'sobrante' | 'carga_inicial';
      openingDate?: string;
      openingAccumulatedDepreciation?: number;
      location?: string;
      areaId?: number;
      responsiblePerson?: string;
      employeeId?: string;
      costCenterId?: string;
      supplierId?: string;
      assetAccountCode?: string;
      counterpartAccountCode?: string;
    },
  ) {
    const isOpening = data.acquisitionType === 'carga_inicial';
    const openingDate = isOpening ? data.openingDate || data.acquisitionDate : null;
    const openingAccumulated = isOpening
      ? Math.round(Number(data.openingAccumulatedDepreciation || 0) * 100) / 100
      : 0;
    if (isOpening) {
      if (openingDate! < data.acquisitionDate) {
        throw new BadRequestException(
          'La fecha de la carga inicial no puede ser anterior a la fecha de adquisición del activo',
        );
      }
      if (openingAccumulated > Number(data.acquisitionValue)) {
        throw new BadRequestException(
          'La depreciación acumulada no puede superar el valor de adquisición',
        );
      }
    }

    const depRate = await this.getDepreciationRateFromCatalog(companyId, data.groupNumber, data.subgroup);
    if (depRate == null || depRate <= 0) {
      throw new BadRequestException(
        `El subgrupo ${data.subgroup} del grupo ${data.groupNumber} no tiene una tasa de depreciación válida en el catálogo. Configure el catálogo antes de registrar el activo.`,
      );
    }

    let responsiblePerson = data.responsiblePerson || '';
    if (data.costCenterId) {
      const costCenter = await this.getCostCenterWithExpenseAccount(
        companyId,
        data.costCenterId,
      );
      if (costCenter) {
        responsiblePerson = costCenter.expenseAccountCode || '';
      }
    } else if (data.employeeId) {
      const employee = await this.employeeRepo.findOne({
        where: { id: data.employeeId, companyId },
      });
      if (employee) {
        responsiblePerson = `${employee.firstName} ${employee.lastName}`.trim();
      }
    }

    const acquisitionType = data.acquisitionType || 'compra';

    const area = data.areaId
      ? await this.areaRepo.findOneBy({ id: data.areaId, companyId })
      : null;
    const areaName = area?.name ?? 'N/D';

    let supplierName = 'Proveedor AFT';
    let supplierNit = 'N/D';
    let accountingWarning: string | null = null;
    if (data.supplierId) {
      const supplier = await this.supplierRepo.findOne({
        where: { id: data.supplierId, companyId },
      });
      if (supplier) {
        supplierName = supplier.businessName;
        supplierNit = supplier.nit || '';
      } else {
        accountingWarning = `Proveedor ${data.supplierId} no encontrado; se usará proveedor genérico.`;
      }
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const asset = new FixedAsset();
      asset.companyId = companyId;
      asset.assetCode = data.assetCode;
      asset.name = data.name;
      asset.description = data.description || '';
      asset.groupNumber = data.groupNumber;
      asset.subgroup = data.subgroup;
      asset.subgroupDetail = data.subgroupDetail || '';
      asset.acquisitionValue = data.acquisitionValue;
      asset.acquisitionDate = data.acquisitionDate;
      asset.acquisitionType = acquisitionType;
      asset.areaId = data.areaId || null;
      asset.location = data.location || '';
      asset.responsiblePerson = responsiblePerson;
      asset.employeeId = data.employeeId || null;
      asset.costCenterId = data.costCenterId || null;
      asset.supplierId = data.supplierId || null;
      asset.assetAccountCode = data.assetAccountCode || null;
      asset.counterpartAccountCode = data.counterpartAccountCode || null;
      asset.depreciationRate = depRate;
      asset.openingDate = openingDate;
      asset.openingAccumulatedDepreciation = openingAccumulated;
      asset.accumulatedDepreciation = openingAccumulated;
      asset.currentValue = Math.round((Number(data.acquisitionValue) - openingAccumulated) * 100) / 100;
      asset.status = asset.currentValue <= 0 ? 'fully_depreciated' : 'active';
      if (acquisitionType === 'sobrante') {
        asset.investigationType = 'surplus';
        asset.investigationStatus = 'pending';
        asset.investigationAmount = data.acquisitionValue;
      }
      await manager.getRepository(FixedAsset).save(asset);

      await this.upsertFixedAssetInventory(asset, undefined, manager);

      const acquisitionValue = Number(asset.acquisitionValue);
      if (acquisitionValue > 0) {
        try {
          const assetAccount =
            data.assetAccountCode ||
            (await this.accountMappingService.getAccountForMapping(
              companyId,
              MappingType.FIXED_ASSET_ACQUISITION,
            )) || '240';
          let counterpartAccount: string;
          let counterpartDescription: string;
          if (data.counterpartAccountCode) {
            counterpartAccount = data.counterpartAccountCode;
            counterpartDescription = isOpening
              ? 'Carga inicial de AFT (valor neto)'
              : 'Cuenta seleccionada por el usuario';
          } else if (isOpening) {
            // Igual que la carga inicial de inventarios: contra Inversión Estatal.
            counterpartAccount = '600';
            counterpartDescription = 'Carga inicial de AFT (valor neto)';
          } else if (acquisitionType === 'donacion') {
            counterpartAccount =
              (await this.accountMappingService.getAccountForMapping(
                companyId,
                MappingType.FIXED_ASSET_DONATION_RECEIVED,
              )) || '620';
            counterpartDescription = 'Donación recibida de AFT';
          } else if (acquisitionType === 'sobrante') {
            counterpartAccount =
              (await this.accountMappingService.getAccountForMapping(
                companyId,
                MappingType.INVENTORY_SURPLUS_INVESTIGATION,
              )) || '555';
            counterpartDescription = 'Sobrante de AFT en investigación';
          } else {
            counterpartAccount =
              (await this.accountMappingService.getAccountForMapping(
                companyId,
                MappingType.PURCHASE_ORDER,
              )) || '410';
            counterpartDescription = 'Obligación por compra de AFT';
          }

          // Carga inicial: la depreciación que ya traía el activo va a la 375
          // y la contrapartida recibe solo el valor neto en libros.
          const accumulatedAccount = openingAccumulated > 0
            ? (await this.accountMappingService.getAccountForMapping(
                companyId,
                MappingType.FIXED_ASSET_ACCUMULATED_DEPRECIATION,
              )) || '375'
            : null;
          const counterpartAmount = Math.round((acquisitionValue - openingAccumulated) * 100) / 100;
          const lines: any[] = [
            {
              accountCode: assetAccount,
              debit: acquisitionValue,
              credit: 0,
              areaId: data.areaId || null,
              costCenterId: data.costCenterId || null,
              description: `Alta AFT ${asset.assetCode}`,
            },
          ];
          if (accumulatedAccount) {
            lines.push({
              accountCode: accumulatedAccount,
              debit: 0,
              credit: openingAccumulated,
              areaId: data.areaId || null,
              costCenterId: data.costCenterId || null,
              description: `Dep. acumulada a la carga inicial ${asset.assetCode}`,
            });
          }
          if (counterpartAmount > 0) {
            lines.push({
              accountCode: counterpartAccount,
              debit: 0,
              credit: counterpartAmount,
              areaId: data.areaId || null,
              costCenterId: data.costCenterId || null,
              description: counterpartDescription,
            });
          }

          await this.voucherService.createVoucherFromModule(
            companyId,
            'fixed-assets',
            String(asset.id),
            {
              date: openingDate || asset.acquisitionDate || new Date().toISOString().split('T')[0],
              description: `${this.getAcquisitionTypeLabel(acquisitionType)}: ${asset.name} (${asset.assetCode}) - Área: ${areaName}`,
              type: 'fixed-assets',
              reference: `AFT-${asset.assetCode}`,
              createdBy: 'Sistema',
              lines,
            },
            manager,
          );

          if (acquisitionType === 'compra') {
            const dueDate = new Date(asset.acquisitionDate);
            dueDate.setDate(dueDate.getDate() + 30);

            await this.financeService.createPayable(companyId, {
              purchaseNumber: asset.assetCode,
              supplierName,
              supplierNit,
              supplierId: data.supplierId || undefined,
              originalAmount: acquisitionValue,
              dueDate: dueDate.toISOString().split('T')[0],
              status: 'pending',
              currency: 'CUP',
              notes: `CxP generada por compra de AFT ${asset.assetCode} - ${asset.name}`,
            }, manager);
          }
        } catch (error) {
          this.logger.error(`Error contabilización/finanzas AFT ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
          throw new BadRequestException(`Error al contabilizar adquisición AFT: ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      return { asset, accountingWarning };
    });

    await this.auditService.log({
      companyId,
      userName: 'Sistema',
      action: AuditAction.CREATE,
      resource: AuditResource.FIXED_ASSET,
      resourceId: String(result.asset.id),
      resourceName: `Alta AFT: ${result.asset.assetCode} - ${result.asset.name}`,
      oldValues: undefined,
      newValues: {
        assetCode: result.asset.assetCode,
        name: result.asset.name,
        acquisitionValue: result.asset.acquisitionValue,
        depreciationRate: result.asset.depreciationRate,
      },
    });

    return { ...result, accountingWarning };
  }

  async update(
    companyId: number,
    id: number,
    data: {
      name?: string;
      description?: string;
      subgroupDetail?: string;
      location?: string;
      areaId?: number | null;
      responsiblePerson?: string;
      status?: string;
      costCenterId?: string | null;
      employeeId?: string | null;
    },
  ) {
    const asset = await this.assetRepo.findOneBy({ id, companyId });
    if (!asset) throw new NotFoundException(`Activo fijo #${id} no encontrado`);

    if (data.status === 'disposed' && asset.status !== 'disposed') {
      throw new BadRequestException(
        `Para dar de baja el activo ${asset.assetCode} use el procedimiento de baja, que genera el comprobante contable y el Acta de Baja.`,
      );
    }

    const oldValues = {
      name: asset.name,
      description: asset.description,
      subgroupDetail: asset.subgroupDetail,
      location: asset.location,
      responsiblePerson: asset.responsiblePerson,
      status: asset.status,
      employeeId: asset.employeeId,
    };

    if (data.name !== undefined) asset.name = data.name;
    if (data.description !== undefined) asset.description = data.description;
    if (data.subgroupDetail !== undefined) asset.subgroupDetail = data.subgroupDetail;
    if (data.location !== undefined) asset.location = data.location;
    if (data.areaId !== undefined) asset.areaId = data.areaId;
    if (data.status !== undefined) asset.status = data.status;

    if (data.employeeId !== undefined) {
      if (data.employeeId) {
        const employee = await this.employeeRepo.findOne({
          where: { id: data.employeeId, companyId },
        });
        if (employee) {
          asset.employeeId = data.employeeId;
          asset.responsiblePerson = `${employee.firstName} ${employee.lastName}`.trim();
        }
      } else {
        asset.employeeId = null;
      }
    }

    if (data.costCenterId !== undefined) {
      asset.costCenterId = data.costCenterId || null;
      if (data.costCenterId) {
        const costCenter = await this.getCostCenterWithExpenseAccount(
          companyId,
          data.costCenterId,
        );
        asset.responsiblePerson = costCenter?.expenseAccountCode || '';
      }
    } else if (data.responsiblePerson !== undefined) {
      asset.responsiblePerson = data.responsiblePerson;
    }

    const saved = await this.assetRepo.save(asset);
    await this.upsertFixedAssetInventory(saved);

    await this.auditService.log({
      companyId,
      userName: 'Sistema',
      action: AuditAction.UPDATE,
      resource: AuditResource.FIXED_ASSET,
      resourceId: String(asset.id),
      resourceName: `Actualización AFT: ${asset.assetCode} - ${asset.name}`,
      oldValues,
      newValues: {
        name: saved.name,
        description: saved.description,
        location: saved.location,
        responsiblePerson: saved.responsiblePerson,
        status: saved.status,
        employeeId: saved.employeeId,
      },
    });

    return { asset: saved };
  }

  async remove(companyId: number, id: number) {
    const asset = await this.assetRepo.findOneBy({ id, companyId });
    if (!asset) throw new NotFoundException(`Activo fijo #${id} no encontrado`);

    const vouchers = await this.voucherService.findVouchersBySourceDocumentId(
      companyId,
      String(asset.id),
    );
    if (vouchers.length > 0) {
      throw new BadRequestException(
        `El activo ${asset.assetCode} tiene ${vouchers.length} comprobante(s) contable(s) asociado(s) y no puede eliminarse. Registre la baja del activo para generar el asiento de reversión y el Acta de Baja.`,
      );
    }

    const depreciationCount = await this.depreciationHistoryRepo.count({
      where: { companyId, assetId: asset.id },
    });
    if (depreciationCount > 0) {
      throw new BadRequestException(
        `El activo ${asset.assetCode} tiene ${depreciationCount} período(s) de depreciación registrados y no puede eliminarse. Registre la baja del activo.`,
      );
    }

    if (asset.investigationStatus === 'pending') {
      throw new BadRequestException(
        `El activo ${asset.assetCode} tiene un ${asset.investigationType === 'shortage' ? 'faltante' : 'sobrante'} en investigación pendiente. Resuélvalo antes de eliminar el activo.`,
      );
    }

    await this.auditService.log({
      companyId,
      userName: 'Sistema',
      action: AuditAction.DELETE,
      resource: AuditResource.FIXED_ASSET,
      resourceId: String(asset.id),
      resourceName: `Eliminación AFT: ${asset.assetCode} - ${asset.name}`,
      oldValues: {
        assetCode: asset.assetCode,
        name: asset.name,
        acquisitionValue: asset.acquisitionValue,
        currentValue: asset.currentValue,
        status: asset.status,
      },
      newValues: undefined,
    });

    await this.assetRepo.softRemove(asset);
    return { message: 'Activo fijo eliminado correctamente' };
  }

  // ──────────────── BAJA (DISPOSAL) ────────────────
  // Cambios aplicados: deterioro → 330, venta → 800 y 814
  async disposeAsset(
    companyId: number,
    id: number,
    data: {
      reason: string;
      disposalType:
        | 'faltante'
        | 'deterioro'
        | 'venta'
        | 'devolucion_compra'
        | 'obsolescencia'
        | 'rotura'
        | 'donacion';
      disposalDate?: string;
      bankAccountId?: string;
      saleAmount?: number;
      assetAccountCode?: string;
      counterpartAccountCode?: string;
      proceedsAccountCode?: string;
    },
    userName?: string,
   options?: { skipMovementDocument?: boolean },
  ) {
    const asset = await this.assetRepo.findOne({
      where: { id, companyId },
      relations: ['area'],
    });
    if (!asset) throw new NotFoundException(`Activo fijo #${id} no encontrado`);
    if (asset.status === 'disposed') {
      throw new BadRequestException(`El activo ${asset.assetCode} ya fue dado de baja`);
    }

    const disposalDate = data.disposalDate || new Date().toISOString().split('T')[0];
    const preState = this.buildAssetSnapshot(asset);
    const acquisitionValue = Number(asset.acquisitionValue);
    const currentValue = Number(asset.currentValue);
    const accumulatedDepreciation = Number(asset.accumulatedDepreciation);
    const residualLoss = currentValue;

    const oldStatus = asset.status;
    asset.status = 'disposed';
    asset.currentValue = 0;
    asset.accumulatedDepreciation = acquisitionValue;
    asset.disposalType = data.disposalType;
    asset.disposalDate = disposalDate;
    asset.disposalReason = data.reason;
    if (data.disposalType === 'faltante' && residualLoss > 0) {
      asset.investigationType = 'shortage';
      asset.investigationStatus = 'pending';
      asset.investigationAmount = residualLoss;
    }
    await this.assetRepo.save(asset);

      let returnPayable: { id: string; apNumber: string; balance: number; status?: string | null } | null = null;
    let returnSplit: { pendingPart: number; paidPart: number } | null = null;
    if (data.disposalType === 'devolucion_compra') {
      try {
        const payables = await this.financeService.findAllPayables(companyId);
        const payable = payables.find(
          (p) => p.purchaseNumber === asset.assetCode && p.status !== 'cancelled',
        );
        if (payable) {
                  returnPayable = {
            id: payable.id,
            apNumber: payable.apNumber,
            balance: Number(payable.balanceAmount || 0),
            status: (payable as any).status ?? null,
          };
        }
      } catch (error) {
        this.logger.error(`Error consultando CxP de AFT ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    let disposalVoucher: any = null;
    const financeRefs: Record<string, any> = {};

    if (acquisitionValue > 0) {
      try {
        const assetAccount =
          data.assetAccountCode ||
          (await this.accountMappingService.getAccountForMapping(
            companyId,
            MappingType.FIXED_ASSET_ACQUISITION,
          )) || '240';
        const accumulatedDepreciationAccount =
          (await this.accountMappingService.getAccountForMapping(
            companyId,
            MappingType.FIXED_ASSET_ACCUMULATED_DEPRECIATION,
          )) || '375';

        const lines: Array<{
          accountCode: string;
          debit: number;
          credit: number;
          description: string;
          areaId?: number | null;
          costCenterId?: string | null;
        }> = [];

        if (accumulatedDepreciation > 0) {
          lines.push({
            accountCode: accumulatedDepreciationAccount,
            debit: accumulatedDepreciation,
            credit: 0,
            description: `Dep. acumulada baja AFT ${asset.assetCode}`,
          });
        }

        if (data.disposalType === 'venta') {
          const saleAmount = data.saleAmount ?? currentValue;
          const bookValue = currentValue;

          // Débito a banco/cliente por el precio de venta
          const proceedsAccount = data.proceedsAccountCode
            ? data.proceedsAccountCode
            : data.bankAccountId
              ? (await this.accountMappingService.getAccountForMapping(
                  companyId,
                  MappingType.PAYROLL_CASH,
                )) || '110'
              : (await this.accountMappingService.getAccountForMapping(
                  companyId,
                  MappingType.FIXED_ASSET_SALE_PROCEEDS,
                )) || '135';
          lines.push({
            accountCode: proceedsAccount,
            debit: saleAmount,
            credit: 0,
            description: `Importe venta AFT ${asset.assetCode}`,
          });

          // Crédito a la cuenta de ingreso (por defecto 800)
          const revenueAccount = data.counterpartAccountCode || '800';
          lines.push({
            accountCode: revenueAccount,
            debit: 0,
            credit: saleAmount,
            description: `Ingreso venta AFT ${asset.assetCode}`,
          });

          // Débito a la cuenta de costo de venta (por defecto 814)
          lines.push({
            accountCode: '814',
            debit: bookValue,
            credit: 0,
            description: `Costo de venta AFT ${asset.assetCode}`,
          });
        } else if (data.disposalType === 'faltante') {
          if (residualLoss > 0) {
            const shortageAccount =
              data.counterpartAccountCode ||
              (await this.accountMappingService.getAccountForMapping(
                companyId,
                MappingType.INVENTORY_SHORTAGE_INVESTIGATION,
              )) || '332';
            lines.push({
              accountCode: shortageAccount,
              debit: residualLoss,
              credit: 0,
              description: `Faltante de AFT ${asset.assetCode} en investigación`,
            });
          }
        } else if (data.disposalType === 'devolucion_compra') {
          if (residualLoss > 0) {
            const pendingPart = returnPayable
              ? Math.min(residualLoss, returnPayable.balance)
              : residualLoss;
            const paidPart = Math.max(0, residualLoss - pendingPart);

            if (pendingPart > 0) {
              const payableAccount =
                data.counterpartAccountCode ||
                (await this.accountMappingService.getAccountForMapping(
                  companyId,
                  MappingType.PURCHASE_ORDER,
                )) || '410';
              lines.push({
                accountCode: payableAccount,
                debit: pendingPart,
                credit: 0,
                description: `Devolución de compra de AFT ${asset.assetCode} (obligación pendiente)`,
              });
            }
            if (paidPart > 0) {
              const receivableAccount =
                data.proceedsAccountCode ||
                (await this.accountMappingService.getAccountForMapping(
                  companyId,
                  MappingType.INVENTORY_SHORTAGE_RECEIVABLE,
                )) || '335';
              lines.push({
                accountCode: receivableAccount,
                debit: paidPart,
                credit: 0,
                description: `Cobro al proveedor por devolución de AFT ${asset.assetCode} (importe ya pagado)`,
              });
            }
            returnSplit = { pendingPart, paidPart };
          }
        } else if (data.disposalType === 'donacion') {
          if (residualLoss > 0) {
            const donationAccount =
              data.counterpartAccountCode ||
              (await this.accountMappingService.getAccountForMapping(
                companyId,
                MappingType.FIXED_ASSET_DONATION_DELIVERED,
              )) || '626';
            lines.push({
              accountCode: donationAccount,
              debit: residualLoss,
              credit: 0,
              description: `Donación entregada de AFT ${asset.assetCode}`,
            });
          }
        } else {
          // Deterioro / obsolescencia / rotura → 330
          if (residualLoss > 0) {
            const impairmentAccount =
              data.counterpartAccountCode ||
              (await this.accountMappingService.getAccountForMapping(
                companyId,
                // Se puede agregar un nuevo MappingType o usar fallback
                'FIXED_ASSET_DISPOSAL_IMPAIRMENT' as any,
              )) || '330';
            lines.push({
              accountCode: impairmentAccount,
              debit: residualLoss,
              credit: 0,
              description: `Pérdida por deterioro de AFT ${asset.assetCode} - ${data.reason}`,
            });
          }
        }

        // Crédito a la cuenta de activo fijo por el valor de adquisición
        lines.push({
          accountCode: assetAccount,
          debit: 0,
          credit: acquisitionValue,
          description: `Baja AFT ${asset.assetCode}: ${asset.name}`,
        });

        for (const line of lines) {
          line.areaId = asset.areaId ?? null;
          line.costCenterId = asset.costCenterId ?? null;
        }

      disposalVoucher = await this.voucherService.createVoucherFromModule(
          companyId,
          'fixed-assets',
          String(asset.id),
          {
            date: disposalDate,
            description: `${this.getDisposalTypeLabel(data.disposalType)}: ${asset.name} (${asset.assetCode}) - Área: ${asset.area?.name ?? 'N/D'} - ${data.reason}`,
            type: 'fixed-assets',
            reference: `BAJA-${asset.assetCode}`,
            createdBy: userName || 'Sistema',
            lines,
          },
        );
        this.logger.log(`Comprobante de baja AFT ${asset.assetCode} generado`);
      } catch (error) {
        this.logger.error(`Error contabilización baja AFT ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
        // Revertir cambios
        asset.status = oldStatus;
        asset.currentValue = currentValue;
        asset.accumulatedDepreciation = accumulatedDepreciation;
        asset.disposalType = null;
        asset.disposalDate = null;
        asset.disposalReason = null;
        asset.investigationType = null;
        asset.investigationStatus = null;
        asset.investigationAmount = null;
        await this.assetRepo.save(asset);
        throw new BadRequestException(`Error al generar comprobante contable: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    // ── Devolución de compra: ajustar CxP y, si ya se pagó, generar CxC ──
    if (data.disposalType === 'devolucion_compra' && returnSplit) {
      const { pendingPart, paidPart } = returnSplit;

          if (returnPayable && pendingPart > 0) {
        try {
          financeRefs.payableRestore = {
            payableId: returnPayable.id,
            previousBalanceAmount: returnPayable.balance,
            previousStatus: returnPayable.status ?? 'pending',
            pendingPart,
          };
          const newBalance = Math.max(0, returnPayable.balance - pendingPart);
          await this.financeService.updatePayable(companyId, returnPayable.id, {
            status: newBalance > 0 ? 'partial' : 'cancelled',
            balanceAmount: newBalance,
            notes: `Ajustada por devolución de compra AFT ${asset.assetCode}`,
          });
          this.logger.log(`CxP ${returnPayable.apNumber} ajustada por devolución AFT ${asset.assetCode}`);
        } catch (error) {
          this.logger.error(`Error ajustando CxP por devolución AFT ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      if (paidPart > 0) {
        try {
          const dueDate = new Date(disposalDate);
          dueDate.setDate(dueDate.getDate() + 30);
          let supplierLabel = 'Proveedor AFT';
          if (asset.supplierId) {
            const supplier = await this.supplierRepo.findOne({
              where: { id: asset.supplierId, companyId },
            });
            if (supplier) supplierLabel = supplier.businessName;
          }
const devReceivable = await this.financeService.createReceivable(companyId, {
            invoiceNumber: `AFT-DEVOL-${asset.assetCode}`,
            customerName: supplierLabel,
            originalAmount: paidPart,
            dueDate: dueDate.toISOString().split('T')[0],
            status: 'pending',
            currency: 'CUP',
            notes: `CxC al proveedor por devolución de AFT ${asset.assetCode} ya pagado`,
            });
          financeRefs.devolutionReceivableId = (devReceivable as any)?.id ?? null;
          this.logger.log(`CxC por devolución AFT ${asset.assetCode} generada (${paidPart})`);
        } catch (error) {
          this.logger.error(`Error CxC por devolución AFT ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }

    // ── Registro financiero por venta de AFT ──
    if (data.disposalType === 'venta') {
      const saleAmount = data.saleAmount ?? currentValue;
      const saleDate = new Date(disposalDate);
      const dueDate = new Date(saleDate);
      dueDate.setDate(dueDate.getDate() + 30);

      if (data.bankAccountId) {
        try {
          const saleTx = await this.financeService.createBankTransaction(companyId, {
            bankAccountId: data.bankAccountId,
            transactionNumber: `TXB-AFT-VENTA-${asset.assetCode}-${Date.now()}`,
            transactionDate: disposalDate,
            transactionType: 'credit',
            amount: saleAmount,
            description: `Venta de AFT ${asset.assetCode} - ${asset.name}`,
            referenceNumber: `BAJA-${asset.assetCode}`,
            category: 'fixed-asset-sale',
            sourceModule: 'fixed-assets',
            counterpartyName: asset.responsiblePerson,
         });
          financeRefs.bankTransactionId = (saleTx as any)?.id ?? null;
          this.logger.log(`Transacción bancaria por venta AFT ${asset.assetCode} generada`);
        } catch (error) {
          this.logger.error(`Error transacción bancaria venta AFT ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
        }
      } else {
        try {
        const saleReceivable = await this.financeService.createReceivable(companyId, {
            invoiceNumber: `AFT-VENTA-${asset.assetCode}`,
            customerName: asset.responsiblePerson || 'Cliente AFT',
            originalAmount: saleAmount,
            dueDate: dueDate.toISOString().split('T')[0],
            status: 'pending',
            currency: 'CUP',
            notes: `Cuenta por cobrar generada por venta de AFT ${asset.assetCode} - ${asset.name}`,
          });
          financeRefs.saleReceivableId = (saleReceivable as any)?.id ?? null;
          this.logger.log(`Cuenta por cobrar por venta AFT ${asset.assetCode} generada`);
        } catch (error) {
          this.logger.error(`Error cuenta por cobrar venta AFT ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }

    await this.upsertFixedAssetInventory(asset, 'disposed');

    await this.auditService.log({
      companyId,
      userName: userName || 'System',
      action: AuditAction.DELETE,
      resource: AuditResource.FIXED_ASSET,
      resourceId: String(asset.id),
      resourceName: `Baja AFT: ${asset.assetCode} - ${asset.name}`,
      oldValues: {
        status: oldStatus,
        currentValue: currentValue,
        acquisitionValue: acquisitionValue,
      },
      newValues: {
        status: 'disposed',
        currentValue: 0,
        disposalType: data.disposalType,
        disposalDate,
        reason: data.reason,
        accumulatedDepreciation,
        residualLoss,
      },
      success: true,
    });

    const pendingActions: string[] = [];
    if (data.disposalType === 'venta') {
      pendingActions.push(
        'La venta de AFT no emite factura ni liquida impuestos automáticamente: regístrelos en Facturación/Contabilidad si corresponde.',
      );
    }
    if (data.disposalType === 'faltante' && residualLoss > 0) {
      pendingActions.push(
        'El faltante quedó en investigación (cuenta 332). Debe resolverse indicando si se cobra al responsable o se asume como pérdida.',
      );
    }
    if (data.disposalType === 'devolucion_compra' && returnSplit?.paidPart) {
      pendingActions.push(
        `Se generó una Cuenta por Cobrar al proveedor por ${returnSplit.paidPart.toFixed(2)} correspondiente al importe ya pagado.`,
      );
    }

      if (!options?.skipMovementDocument) {
      await this.recordMovementDocument(companyId, {
        movementType: 'disposal',
        detailType: data.disposalType,
        movementDate: disposalDate,
        reason: data.reason,
        asset,
        voucherId: (disposalVoucher as any)?.id ?? null,
        financeRefs: Object.keys(financeRefs).length ? financeRefs : null,
        snapshot: preState,
      }, userName);
    }

    return {
      asset,
      movementRefs: {
        voucherId: (disposalVoucher as any)?.id ?? null,
        financeRefs: Object.keys(financeRefs).length ? financeRefs : null,
      },
      accounting: {
        accumulatedDepreciation,
        residualLoss,
        acquisitionValue,
        disposalType: data.disposalType,
        disposalDate,
        purchaseReturn: returnSplit || undefined,
      },
      pendingActions,
    };
  }

  // ──────────────── ACTAS OFICIALES ────────────────

  async generateActa(companyId: number, id: number, type: string) {
    const actaType = (type || '').toLowerCase();
    if (!['baja', 'recepcion'].includes(actaType)) {
      throw new BadRequestException(
        `Tipo de acta inválido: use 'baja' o 'recepcion'`,
      );
    }

    const asset = await this.assetRepo.findOne({
      where: { id, companyId },
      relations: ['area', 'costCenter', 'company'],
    });
    if (!asset) throw new NotFoundException(`Activo fijo #${id} no encontrado`);

    if (actaType === 'baja' && asset.status !== 'disposed') {
      throw new BadRequestException(
        `El activo ${asset.assetCode} no está dado de baja: no procede el Acta de Baja`,
      );
    }

    const isBaja = actaType === 'baja';
    const title = isBaja
      ? 'ACTA DE BAJA DE ACTIVO FIJO TANGIBLE'
      : 'ACTA DE ENTREGA/RECEPCIÓN DE ACTIVO FIJO TANGIBLE';

    const acquisitionValue = Number(asset.acquisitionValue);
    const accumulated = Number(asset.accumulatedDepreciation);
    const netValue = acquisitionValue - accumulated;

    const actaSequence = await this.assetRepo.count({
      where: isBaja
        ? { companyId, status: 'disposed' }
        : { companyId },
    });
    const actaNumber = `${isBaja ? 'ACT-BAJA' : 'ACT-REC'}-${String(companyId).padStart(3, '0')}-${String(actaSequence).padStart(5, '0')}`;

    const rows: Array<[string, string]> = [
      ['Acta No.:', actaNumber],
      ['Entidad:', asset.company?.name || `Empresa #${companyId}`],
      ['Código del activo:', asset.assetCode],
      ['Denominación:', asset.name],
      ['Grupo / Subgrupo:', `${asset.groupNumber} / ${asset.subgroup || 'N/D'}`],
      ['Área:', asset.area?.name || asset.location || 'N/D'],
      ['Centro de costo:', asset.costCenter?.name || 'N/D'],
      ['Cuenta de gasto:', asset.responsiblePerson || 'N/D'],
      ['Fecha de adquisición:', asset.acquisitionDate],
      ['Concepto de alta:', this.getAcquisitionTypeLabel(asset.acquisitionType)],
      ['Valor de adquisición:', acquisitionValue.toFixed(2)],
      ['Depreciación acumulada:', accumulated.toFixed(2)],
      ['Valor neto contable:', netValue.toFixed(2)],
      ['Tasa de depreciación:', `${Number(asset.depreciationRate).toFixed(2)} %`],
    ];

    if (isBaja) {
      rows.push(
        ['Concepto de baja:', this.getDisposalTypeLabel(asset.disposalType || '')],
        ['Fecha de la baja:', asset.disposalDate || 'N/D'],
        ['Motivo:', asset.disposalReason || 'N/D'],
      );
      if (asset.investigationStatus === 'pending') {
        rows.push([
          'Faltante en investigación:',
          `${Number(asset.investigationAmount || 0).toFixed(2)} (cuenta 332)`,
        ]);
      }
    } else {
      rows.push(
        ['Estado:', this.getStatusLabel(asset.status)],
        ['Referencia de tasación:', asset.appraisalReference || 'N/D'],
      );
    }

    if (Number(asset.revaluationSurplus || 0) > 0) {
      rows.push([
        'Superávit de revalorización:',
        `${Number(asset.revaluationSurplus).toFixed(2)} (cuenta 613)`,
      ]);
    }

    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([595.28, 841.89]);
    const { width, height } = page.getSize();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    page.drawText(title, { x: 50, y: height - 60, size: 13, font: bold });
    page.drawText(
      `Fecha de emisión: ${new Date().toLocaleDateString('es-CU')}`,
      { x: 50, y: height - 82, size: 9, font },
    );
    page.drawLine({
      start: { x: 50, y: height - 92 },
      end: { x: width - 50, y: height - 92 },
      thickness: 1,
    });

    let y = height - 120;
    for (const [label, value] of rows) {
      page.drawText(label, { x: 50, y, size: 10, font: bold });
      page.drawText(String(value).substring(0, 70), { x: 210, y, size: 10, font });
      y -= 20;
    }

    y -= 20;
    const legalText = isBaja
      ? 'Se hace constar que el activo fijo tangible descrito ha sido dado de baja de los registros contables de la entidad, conforme a las Normas Cubanas de Contabilidad (Res. 235/2005 MFP), quedando registrado el comprobante correspondiente.'
      : 'Se hace constar la entrega y recepción del activo fijo tangible descrito, asumiendo el receptor la responsabilidad material sobre el mismo, conforme a las Normas Cubanas de Contabilidad.';

    const wrap = (text: string, max: number): string[] => {
      const words = text.split(' ');
      const out: string[] = [];
      let line = '';
      for (const w of words) {
        if ((line + w).length > max) {
          out.push(line.trim());
          line = '';
        }
        line += `${w} `;
      }
      if (line.trim()) out.push(line.trim());
      return out;
    };

    for (const line of wrap(legalText, 95)) {
      page.drawText(line, { x: 50, y, size: 9, font });
      y -= 14;
    }

    y -= 50;
    const signWidth = 200;
    page.drawLine({ start: { x: 50, y }, end: { x: 50 + signWidth, y }, thickness: 0.8 });
    page.drawLine({
      start: { x: width - 50 - signWidth, y },
      end: { x: width - 50, y },
      thickness: 0.8,
    });
    page.drawText(isBaja ? 'Entrega (Responsable)' : 'Entrega', {
      x: 50,
      y: y - 14,
      size: 9,
      font,
    });
    page.drawText(isBaja ? 'Aprueba (Director)' : 'Recibe (Responsable)', {
      x: width - 50 - signWidth,
      y: y - 14,
      size: 9,
      font,
    });

    y -= 60;
    page.drawLine({ start: { x: 50, y }, end: { x: 50 + signWidth, y }, thickness: 0.8 });
    page.drawText('Contabilidad', { x: 50, y: y - 14, size: 9, font });

    if (isBaja) {
      page.drawLine({
        start: { x: width - 50 - signWidth, y },
        end: { x: width - 50, y },
        thickness: 0.8,
      });
      page.drawText('Comisión de Peritaje', {
        x: width - 50 - signWidth,
        y: y - 14,
        size: 9,
        font,
      });

      y -= 60;
      page.drawLine({ start: { x: 50, y }, end: { x: 50 + signWidth, y }, thickness: 0.8 });
      page.drawText('Miembro de la Comisión', { x: 50, y: y - 14, size: 9, font });
      page.drawLine({
        start: { x: width - 50 - signWidth, y },
        end: { x: width - 50, y },
        thickness: 0.8,
      });
      page.drawText('Miembro de la Comisión', {
        x: width - 50 - signWidth,
        y: y - 14,
        size: 9,
        font,
      });
    }

    const pdf = await pdfDoc.save();
    const fileName = `${actaNumber}-${asset.assetCode}.pdf`;
    return { pdf, fileName, actaNumber };
  }

  // ──────────────── MEJORA CAPITALIZABLE ────────────────

  async addImprovement(
    companyId: number,
    id: number,
    data: {
      amount: number;
      description: string;
      improvementDate: string;
      supplierId?: string;
      bankAccountId?: string;
    },
    userName?: string,
  ) {
    const asset = await this.assetRepo.findOneBy({ id, companyId });
    if (!asset) throw new NotFoundException(`Activo fijo #${id} no encontrado`);
    if (asset.status !== 'active' && asset.status !== 'fully_depreciated') {
      throw new BadRequestException(
        `No pueden capitalizarse mejoras en un activo con estado "${this.getStatusLabel(asset.status)}" (${asset.assetCode})`,
      );
    }

    const amount = Number(data.amount);
    if (amount <= 0) {
      throw new BadRequestException('El importe de la mejora debe ser mayor que 0');
    }

    const oldAcquisitionValue = Number(asset.acquisitionValue);
    const oldCurrentValue = Number(asset.currentValue);
    const oldStatus = asset.status;

    const assetAccount =
      (await this.accountMappingService.getAccountForMapping(
        companyId,
        MappingType.FIXED_ASSET_ACQUISITION,
      )) || '240';
    const counterpartAccount = data.bankAccountId
      ? (await this.accountMappingService.getAccountForMapping(
          companyId,
          MappingType.TREASURY_BANK,
        )) || '110'
      : (await this.accountMappingService.getAccountForMapping(
          companyId,
          MappingType.PURCHASE_ORDER,
        )) || '410';

    asset.acquisitionValue = oldAcquisitionValue + amount;
    asset.currentValue = oldCurrentValue + amount;
    if (oldStatus === 'fully_depreciated') {
      asset.status = 'active';
    }
    await this.assetRepo.save(asset);

    try {
      await this.voucherService.createVoucherFromModule(
        companyId,
        'fixed-assets',
        String(asset.id),
        {
          date: data.improvementDate,
          description: `Mejora capitalizable AFT: ${asset.name} (${asset.assetCode}) - ${data.description}`,
          type: 'fixed-assets',
          reference: `MEJ-${asset.assetCode}`,
          createdBy: userName || 'Sistema',
          lines: [
            {
              accountCode: assetAccount,
              debit: amount,
              credit: 0,
              areaId: asset.areaId ?? null,
              costCenterId: asset.costCenterId ?? null,
              description: `Capitalización mejora AFT ${asset.assetCode}`,
            },
            {
              accountCode: counterpartAccount,
              debit: 0,
              credit: amount,
              areaId: asset.areaId ?? null,
              costCenterId: asset.costCenterId ?? null,
              description: data.bankAccountId
                ? `Pago de mejora AFT ${asset.assetCode}`
                : `Obligación por mejora AFT ${asset.assetCode}`,
            },
          ],
        },
      );
    } catch (error) {
      this.logger.error(`Error contabilización mejora AFT ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
      asset.acquisitionValue = oldAcquisitionValue;
      asset.currentValue = oldCurrentValue;
      asset.status = oldStatus;
      await this.assetRepo.save(asset);
      throw new BadRequestException(`Error al generar comprobante contable: ${error instanceof Error ? error.message : String(error)}`);
    }

    if (data.bankAccountId) {
      try {
        await this.financeService.createBankTransaction(companyId, {
          bankAccountId: data.bankAccountId,
          transactionNumber: `TXB-AFT-MEJ-${asset.assetCode}-${Date.now()}`,
          transactionDate: data.improvementDate,
          transactionType: 'debit',
          amount,
          description: `Mejora capitalizable AFT ${asset.assetCode}`,
          referenceNumber: `MEJ-${asset.assetCode}`,
          category: 'fixed-asset-improvement',
          sourceModule: 'fixed-assets',
        });
      } catch (error) {
        this.logger.error(`Error transacción bancaria mejora AFT ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    } else {
      try {
        let supplierName = 'Proveedor AFT';
        let supplierNit = 'N/D';
        if (data.supplierId) {
          const supplier = await this.supplierRepo.findOne({
            where: { id: data.supplierId, companyId },
          });
          if (supplier) {
            supplierName = supplier.businessName;
            supplierNit = supplier.nit || '';
          }
        }
        const dueDate = new Date(data.improvementDate);
        dueDate.setDate(dueDate.getDate() + 30);
        await this.financeService.createPayable(companyId, {
          purchaseNumber: `MEJ-${asset.assetCode}`,
          supplierName,
          supplierNit,
          supplierId: data.supplierId || undefined,
          originalAmount: amount,
          dueDate: dueDate.toISOString().split('T')[0],
          status: 'pending',
          currency: 'CUP',
          notes: `CxP por mejora capitalizable de AFT ${asset.assetCode}`,
        });
      } catch (error) {
        this.logger.error(`Error CxP mejora AFT ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    await this.upsertFixedAssetInventory(asset);

    await this.auditService.log({
      companyId,
      userName: userName || 'System',
      action: AuditAction.UPDATE,
      resource: AuditResource.FIXED_ASSET,
      resourceId: String(asset.id),
      resourceName: `Mejora capitalizable AFT: ${asset.assetCode}`,
      oldValues: {
        acquisitionValue: oldAcquisitionValue,
        currentValue: oldCurrentValue,
        status: oldStatus,
      },
      newValues: {
        acquisitionValue: asset.acquisitionValue,
        currentValue: asset.currentValue,
        status: asset.status,
        amount,
        description: data.description,
        improvementDate: data.improvementDate,
      },
    });

    const pendingActions: string[] = [];
    if (oldStatus === 'fully_depreciated') {
      pendingActions.push(
        `El activo estaba totalmente depreciado: la mejora reanuda el cálculo de depreciación sobre el nuevo valor (${Number(asset.acquisitionValue).toFixed(2)}).`,
      );
    }

    return {
      asset,
      improvement: {
        amount,
        newAcquisitionValue: Number(asset.acquisitionValue),
        newCurrentValue: Number(asset.currentValue),
        improvementDate: data.improvementDate,
        reactivated: oldStatus === 'fully_depreciated',
      },
      pendingActions,
    };
  }

  // ──────────────── INVESTIGACIONES ────────────────

  async findPendingInvestigations(companyId: number) {
    const assets = await this.assetRepo.find({
      where: { companyId, investigationStatus: 'pending' },
      order: { updatedAt: 'DESC' },
    });
    return {
      investigations: assets.map((a) => ({
        assetId: a.id,
        assetCode: a.assetCode,
        name: a.name,
        type: a.investigationType,
        amount: Number(a.investigationAmount || 0),
        responsiblePerson: a.responsiblePerson,
        date: a.investigationType === 'shortage' ? a.disposalDate : a.acquisitionDate,
        reason: a.disposalReason,
      })),
    };
  }

  async resolveInvestigation(
    companyId: number,
    id: number,
    data: {
      resolution: 'responsible' | 'loss' | 'income';
      resolutionDate?: string;
      notes?: string;
      responsibleName?: string;
      amount?: number;
    },
    userName?: string,
  ) {
    const asset = await this.assetRepo.findOneBy({ id, companyId });
    if (!asset) throw new NotFoundException(`Activo fijo #${id} no encontrado`);
    if (asset.investigationStatus !== 'pending') {
      throw new BadRequestException(
        `El activo ${asset.assetCode} no tiene una investigación pendiente`,
      );
    }

    const pendingAmount = Number(asset.investigationAmount || 0);
    const amount = data.amount != null ? Number(data.amount) : pendingAmount;
    if (amount <= 0) {
      throw new BadRequestException('El importe a resolver debe ser mayor que 0');
    }
    if (amount > pendingAmount) {
      throw new BadRequestException(
        `El importe a resolver (${amount}) excede el saldo en investigación (${pendingAmount})`,
      );
    }

    const isShortage = asset.investigationType === 'shortage';
    if (isShortage && data.resolution === 'income') {
      throw new BadRequestException(
        'Un faltante solo puede resolverse como cobro al responsable o como pérdida',
      );
    }
    if (!isShortage && data.resolution !== 'income') {
      throw new BadRequestException(
        'Un sobrante solo puede resolverse reconociendo el ingreso',
      );
    }

    const resolutionDate = data.resolutionDate || new Date().toISOString().split('T')[0];
    const preState = this.buildAssetSnapshot(asset);

    const shortageAccount =
      (await this.accountMappingService.getAccountForMapping(
        companyId,
        MappingType.INVENTORY_SHORTAGE_INVESTIGATION,
      )) || '332';
    const surplusAccount =
      (await this.accountMappingService.getAccountForMapping(
        companyId,
        MappingType.INVENTORY_SURPLUS_INVESTIGATION,
      )) || '555';

    const lines: Array<{
      accountCode: string;
      debit: number;
      credit: number;
      description: string;
      areaId?: number | null;
      costCenterId?: string | null;
    }> = [];
    let description: string;

    if (data.resolution === 'responsible') {
      const receivableAccount =
        (await this.accountMappingService.getAccountForMapping(
          companyId,
          MappingType.INVENTORY_SHORTAGE_RECEIVABLE,
        )) || '335';
      lines.push({
        accountCode: receivableAccount,
        debit: amount,
        credit: 0,
        description: `Faltante AFT ${asset.assetCode} a cargo del responsable`,
      });
      lines.push({
        accountCode: shortageAccount,
        debit: 0,
        credit: amount,
        description: `Cierre faltante en investigación AFT ${asset.assetCode}`,
      });
      description = `Resolución faltante AFT ${asset.assetCode}: cobro al responsable`;
    } else if (data.resolution === 'loss') {
      const lossAccount =
        (await this.accountMappingService.getAccountForMapping(
          companyId,
          MappingType.FIXED_ASSET_DISPOSAL_LOSS,
        )) || '845';
      lines.push({
        accountCode: lossAccount,
        debit: amount,
        credit: 0,
        description: `Pérdida definitiva por faltante AFT ${asset.assetCode}`,
      });
      lines.push({
        accountCode: shortageAccount,
        debit: 0,
        credit: amount,
        description: `Cierre faltante en investigación AFT ${asset.assetCode}`,
      });
      description = `Resolución faltante AFT ${asset.assetCode}: pérdida definitiva`;
    } else {
      const incomeAccount =
        (await this.accountMappingService.getAccountForMapping(
          companyId,
          MappingType.INVENTORY_SURPLUS_INCOME,
        )) || '950';
      lines.push({
        accountCode: surplusAccount,
        debit: amount,
        credit: 0,
        description: `Cierre sobrante en investigación AFT ${asset.assetCode}`,
      });
      lines.push({
        accountCode: incomeAccount,
        debit: 0,
        credit: amount,
        description: `Ingreso por sobrante de AFT ${asset.assetCode}`,
      });
      description = `Resolución sobrante AFT ${asset.assetCode}: reconocimiento de ingreso`;
    }

    for (const line of lines) {
      line.areaId = asset.areaId ?? null;
      line.costCenterId = asset.costCenterId ?? null;
    }

   const invVoucher = await this.voucherService.createVoucherFromModule(
      companyId,
      'fixed-assets',
      String(asset.id),
      {
        date: resolutionDate,
        description: `${description}${data.notes ? ` - ${data.notes}` : ''}`,
        type: 'fixed-assets',
        reference: `INV-${asset.assetCode}`,
        createdBy: userName || 'Sistema',
        lines,
      },
    );

    let invReceivable: any = null;
    if (data.resolution === 'responsible') {
      try {
        const dueDate = new Date(resolutionDate);
        dueDate.setDate(dueDate.getDate() + 30);
        invReceivable = await this.financeService.createReceivable(companyId, {
          invoiceNumber: `AFT-FALTANTE-${asset.assetCode}`,
          customerName:
            data.responsibleName || asset.responsiblePerson || 'Responsable AFT',
          originalAmount: amount,
          dueDate: dueDate.toISOString().split('T')[0],
          status: 'pending',
          currency: 'CUP',
          notes: `CxC por faltante de AFT ${asset.assetCode} - ${asset.name}`,
        });
      } catch (error) {
        this.logger.error(`Error CxC por faltante AFT ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    const remaining = pendingAmount - amount;
    asset.investigationAmount = remaining > 0 ? remaining : null;
    asset.investigationStatus = remaining > 0 ? 'pending' : 'resolved';
    asset.investigationResolution = data.resolution;
    asset.investigationResolvedAt = remaining > 0 ? null : resolutionDate;
    await this.assetRepo.save(asset);

    await this.auditService.log({
      companyId,
      userName: userName || 'System',
      action: AuditAction.UPDATE,
      resource: AuditResource.FIXED_ASSET,
      resourceId: String(asset.id),
      resourceName: `Resolución investigación AFT: ${asset.assetCode}`,
      oldValues: { investigationStatus: 'pending', investigationAmount: pendingAmount },
      newValues: {
        investigationStatus: asset.investigationStatus,
        investigationResolution: data.resolution,
        amount,
        resolutionDate,
        notes: data.notes,
      },
    });

    const invFinanceRefs: Record<string, any> = {};
    if ((invReceivable as any)?.id) {
      invFinanceRefs.receivableId = (invReceivable as any).id;
    }
    await this.recordMovementDocument(companyId, {
      movementType: 'investigation',
      detailType: data.resolution,
      movementDate: resolutionDate,
      reason: data.notes || `Investigación AFT ${asset.assetCode}`,
      asset,
      voucherId: (invVoucher as any)?.id ?? null,
      financeRefs: Object.keys(invFinanceRefs).length ? invFinanceRefs : null,
      snapshot: preState,
    }, userName);

    return {
      asset,
      movementRefs: {
        voucherId: (invVoucher as any)?.id ?? null,
      },
      resolution: {
        type: asset.investigationType,
        resolution: data.resolution,
        amount,
        remaining: remaining > 0 ? remaining : 0,
        resolutionDate,
      },
    };
  }

  // ──────────────── REVALORIZACIÓN ────────────────

  async revalueAsset(
    companyId: number,
    id: number,
    data: {
      newValue: number;
      reason: string;
      revaluationDate: string;
      appraisalReference?: string;
    },
    userName?: string,
  ) {
    const asset = await this.assetRepo.findOneBy({ id, companyId });
    if (!asset) throw new NotFoundException(`Activo fijo #${id} no encontrado`);
    if (asset.status === 'disposed') {
      throw new BadRequestException(`El activo ${asset.assetCode} ya fue dado de baja`);
    }

    const oldCurrentValue = Number(asset.currentValue);
    const newCurrentValue = Number(data.newValue);
    const revaluationDifference = newCurrentValue - oldCurrentValue;

    if (revaluationDifference === 0) {
      throw new BadRequestException('El nuevo valor debe ser diferente al valor actual');
    }

    const oldAcquisitionValue = Number(asset.acquisitionValue);
    const oldAccumulatedDepreciation = Number(asset.accumulatedDepreciation);
    const oldRevaluationSurplus = Number(asset.revaluationSurplus || 0);

    const assetAccount =
      (await this.accountMappingService.getAccountForMapping(
        companyId,
        MappingType.FIXED_ASSET_ACQUISITION,
      )) || '240';
    const revaluationAccount =
      (await this.accountMappingService.getAccountForMapping(
        companyId,
        MappingType.FIXED_ASSET_REVALUATION,
      )) || '613';
    const lossAccount =
      (await this.accountMappingService.getAccountForMapping(
        companyId,
        MappingType.FIXED_ASSET_DISPOSAL_LOSS,
      )) || '845';

    const lines: Array<{
      accountCode: string;
      debit: number;
      credit: number;
      description: string;
      areaId?: number | null;
      costCenterId?: string | null;
    }> = [];

    let surplusApplied = 0;
    let deficitToEquity = 0;
    let deficitToExpense = 0;

    if (revaluationDifference > 0) {
      surplusApplied = revaluationDifference;
      lines.push({
        accountCode: assetAccount,
        debit: revaluationDifference,
        credit: 0,
        description: `Revalorización AFT ${asset.assetCode} - ${data.reason}`,
      });
      lines.push({
        accountCode: revaluationAccount,
        debit: 0,
        credit: revaluationDifference,
        description: `Superávit revalorización AFT ${asset.assetCode}`,
      });
    } else {
      const deficit = Math.abs(revaluationDifference);
      deficitToEquity = Math.min(deficit, oldRevaluationSurplus);
      deficitToExpense = deficit - deficitToEquity;

      if (deficitToEquity > 0) {
        lines.push({
          accountCode: revaluationAccount,
          debit: deficitToEquity,
          credit: 0,
          description: `Déficit revalorización AFT ${asset.assetCode} contra superávit previo`,
        });
      }
      if (deficitToExpense > 0) {
        lines.push({
          accountCode: lossAccount,
          debit: deficitToExpense,
          credit: 0,
          description: `Pérdida por desvalorización AFT ${asset.assetCode} - ${data.reason}`,
        });
      }
      lines.push({
        accountCode: assetAccount,
        debit: 0,
        credit: deficit,
        description: `Reducción valor AFT ${asset.assetCode}`,
      });
    }

    for (const line of lines) {
      line.areaId = asset.areaId ?? null;
      line.costCenterId = asset.costCenterId ?? null;
    }

    try {
      await this.dataSource.transaction(async (manager) => {
        const assetRepo = manager.getRepository(FixedAsset);

        asset.acquisitionValue = Math.max(0, oldAcquisitionValue + revaluationDifference);
        asset.currentValue = Math.max(0, newCurrentValue);
        if (asset.currentValue === 0) {
          asset.accumulatedDepreciation = Math.min(
            asset.acquisitionValue,
            oldAccumulatedDepreciation,
          );
        } else {
          asset.accumulatedDepreciation = Math.min(
            asset.acquisitionValue,
            Math.max(0, asset.acquisitionValue - asset.currentValue),
          );
        }
        asset.revaluationSurplus = Math.max(
          0,
          oldRevaluationSurplus + surplusApplied - deficitToEquity,
        );
        if (data.appraisalReference) {
          asset.appraisalReference = data.appraisalReference;
        }
        await assetRepo.save(asset);

        await this.voucherService.createVoucherFromModule(
          companyId,
          'fixed-assets',
          String(asset.id),
          {
            date: data.revaluationDate,
            description: `Revalorización AFT: ${asset.name} (${asset.assetCode}) - ${data.reason}`,
            type: 'fixed-assets',
            reference: `REV-${asset.assetCode}`,
            createdBy: userName || 'Sistema',
            lines,
          },
          manager,
        );
      });
      this.logger.log(`Comprobante de revalorización AFT ${asset.assetCode} generado`);
    } catch (error) {
      this.logger.error(`Error contabilización revalorización AFT ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
      asset.acquisitionValue = oldAcquisitionValue;
      asset.currentValue = oldCurrentValue;
      asset.accumulatedDepreciation = oldAccumulatedDepreciation;
      asset.revaluationSurplus = oldRevaluationSurplus;
      throw new BadRequestException(`Error al generar comprobante contable: ${error instanceof Error ? error.message : String(error)}`);
    }

    await this.upsertFixedAssetInventory(asset);

    await this.auditService.log({
      companyId,
      userName: userName || 'System',
      action: AuditAction.UPDATE,
      resource: AuditResource.FIXED_ASSET,
      resourceId: String(asset.id),
      resourceName: `Revalorización AFT: ${asset.assetCode} - ${asset.name}`,
      oldValues: {
        currentValue: oldCurrentValue,
        acquisitionValue: oldAcquisitionValue,
        accumulatedDepreciation: oldAccumulatedDepreciation,
        revaluationSurplus: oldRevaluationSurplus,
      },
      newValues: {
        currentValue: Number(asset.currentValue),
        acquisitionValue: Number(asset.acquisitionValue),
        accumulatedDepreciation: Number(asset.accumulatedDepreciation),
        revaluationSurplus: Number(asset.revaluationSurplus),
        revaluationDifference,
        deficitToEquity,
        deficitToExpense,
        reason: data.reason,
        appraisalReference: data.appraisalReference,
      },
    });

    const pendingActions: string[] = [];
    if (deficitToExpense > 0) {
      pendingActions.push(
        `El déficit excedió el superávit acumulado en la cuenta ${revaluationAccount}: ${deficitToExpense.toFixed(2)} se reconoció como gasto por pérdidas en la cuenta ${lossAccount}.`,
      );
    }

    return {
      asset,
      revaluation: {
        oldValue: oldCurrentValue,
        newValue: newCurrentValue,
        difference: revaluationDifference,
        type: revaluationDifference > 0 ? 'surplus' : 'deficit',
        deficitToEquity,
        deficitToExpense,
        remainingSurplus: Number(asset.revaluationSurplus),
      },
      pendingActions,
    };
  }

  // ──────────────── TRANSFERENCIA ────────────────

  async transferAsset(
    companyId: number,
    id: number,
    data: {
      targetAreaId?: number;
      targetCostCenterId?: string;
      reason: string;
      transferDate: string;
    },
    userName?: string,
    options?: { skipMovementDocument?: boolean },
  ) {
    const asset = await this.assetRepo.findOne({
      where: { id, companyId },
      relations: ['area'],
    });
    if (!asset) throw new NotFoundException(`Activo fijo #${id} no encontrado`);
    if (asset.status === 'disposed') {
      throw new BadRequestException(`El activo ${asset.assetCode} ya fue dado de baja`);
    }

    const oldAreaId = asset.areaId;
    const oldCostCenterId = asset.costCenterId;
    const oldResponsiblePerson = asset.responsiblePerson;
    const oldAreaName = asset.area?.name ?? 'N/D';

    const targetArea = data.targetAreaId
      ? await this.areaRepo.findOneBy({ id: data.targetAreaId, companyId })
      : null;
    const newAreaName = targetArea?.name ?? 'N/D';

    const preState = this.buildAssetSnapshot(asset);
    let transferVoucher: any = null;

    let assetAccount: string;
    try {
      const acquisitionValue = Number(asset.acquisitionValue);

      assetAccount =
        asset.assetAccountCode ||
        (await this.accountMappingService.getAccountForMapping(
          companyId,
          MappingType.FIXED_ASSET_ACQUISITION,
        )) || '240';

          transferVoucher = await this.voucherService.createVoucherFromModule(
        companyId,
        'fixed-assets',
        String(asset.id),
        {
          date: data.transferDate,
          description: `Traspaso AFT: ${asset.name} (${asset.assetCode}) desde área ${oldAreaName} a ${newAreaName} - ${data.reason}`,
          type: 'fixed-assets',
          reference: `TRN-${asset.assetCode}`,
          createdBy: userName || 'Sistema',
          lines: [
            {
              accountCode: assetAccount,
              debit: acquisitionValue,
              credit: 0,
              areaId: data.targetAreaId ?? null,
              costCenterId: data.targetCostCenterId ?? null,
              description: `Entrada AFT ${asset.assetCode} - ${newAreaName}`,
            },
            {
              accountCode: assetAccount,
              debit: 0,
              credit: acquisitionValue,
              areaId: asset.areaId,
              costCenterId: asset.costCenterId,
              description: `Salida AFT ${asset.assetCode} - ${oldAreaName}`,
            },
          ],
        },
      );
      this.logger.log(`Comprobante de traspaso AFT ${asset.assetCode} generado`);
    } catch (error) {
      this.logger.error(`Error contabilización traspaso AFT ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
      throw new BadRequestException(`Error al generar comprobante de traspaso: ${error instanceof Error ? error.message : String(error)}`);
    }

    asset.areaId = data.targetAreaId ?? null;
    asset.costCenterId = data.targetCostCenterId ?? null;

    if (data.targetCostCenterId) {
      const costCenter = await this.getCostCenterWithExpenseAccount(
        companyId,
        data.targetCostCenterId,
      );
      asset.responsiblePerson = costCenter?.expenseAccountCode || '';
    }

    asset.status = 'transferred';
    await this.assetRepo.save(asset);

    await this.upsertFixedAssetInventory(asset, 'transferred');

    await this.auditService.log({
      companyId,
      userName: userName || 'System',
      action: AuditAction.UPDATE,
      resource: AuditResource.FIXED_ASSET,
      resourceId: String(asset.id),
      resourceName: `Transferencia AFT: ${asset.assetCode} - ${asset.name}`,
      oldValues: {
        areaId: oldAreaId,
        costCenterId: oldCostCenterId,
        responsiblePerson: oldResponsiblePerson,
      },
      newValues: {
        areaId: data.targetAreaId ?? null,
        costCenterId: data.targetCostCenterId ?? null,
        responsiblePerson: asset.responsiblePerson,
        reason: data.reason,
      },
    });

    if (!options?.skipMovementDocument) {
      await this.recordMovementDocument(companyId, {
        movementType: 'transfer',
        detailType: null,
        movementDate: data.transferDate,
        reason: data.reason,
        asset,
        voucherId: (transferVoucher as any)?.id ?? null,
        financeRefs: null,
        snapshot: preState,
      }, userName);
    }

    return {
      asset,
      movementRefs: {
        voucherId: (transferVoucher as any)?.id ?? null,
      },
      transfer: {
        companyId,
        areaId: data.targetAreaId ?? null,
        costCenterId: data.targetCostCenterId ?? null,
        transferDate: data.transferDate,
        reason: data.reason,
      },
    };
  }

  // ──────────────── INVENTARIO (sincronización) ────────────────

  private async upsertFixedAssetInventory(asset: FixedAsset, overrideStatus?: 'active' | 'disposed' | 'transferred' | 'fully_depreciated', manager?: EntityManager) {
    try {
      const inventoryRepo = manager ? manager.getRepository(FixedAssetInventory) : this.inventoryRepo;
      const existing = await inventoryRepo.findOne({
        where: { assetId: asset.id, companyId: asset.companyId },
        order: { createdAt: 'DESC' },
      });

      const acquisitionValue = Number(asset.acquisitionValue);
      const currentValue = Number(asset.currentValue);
      const accumulatedDepreciation = Number(asset.accumulatedDepreciation);
      const usefulLifeYears = asset.depreciationRate > 0 ? 100 / asset.depreciationRate : null;
      const reportDate = new Date();

      const annualDepreciation =
        usefulLifeYears && acquisitionValue > 0
          ? acquisitionValue / usefulLifeYears
          : 0;
      const remainingUsefulLife =
        annualDepreciation > 0
          ? Math.max(0, Math.round(currentValue / annualDepreciation * 12))
          : null;

      const inventoryData = {
        assetId: asset.id,
        companyId: asset.companyId,
        reportDate,
        assetCode: asset.assetCode,
        name: asset.name,
        groupNumber: asset.groupNumber,
        subgroup: asset.subgroup || '',
        subgroupDetail: asset.subgroupDetail || null,
        acquisitionDate: new Date(asset.acquisitionDate),
        acquisitionValue,
        depreciationRate: asset.depreciationRate,
        accumulatedDepreciation,
        currentBookValue: currentValue,
        location: asset.location || null,
        responsiblePerson: asset.responsiblePerson || null,
        status: overrideStatus || (asset.status as any) || 'active',
        usefulLifeYears: usefulLifeYears ? Math.round(usefulLifeYears) : null,
        remainingUsefulLife,
      };

      if (existing) {
        Object.assign(existing, inventoryData);
        await inventoryRepo.save(existing);
      } else {
        const record = inventoryRepo.create(inventoryData);
        await inventoryRepo.save(record);
      }
    } catch (error) {
      this.logger.error(`Error sincronizando inventario AFT ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // ──────────────── CATÁLOGO DE DEPRECIACIÓN ────────────────

  async getDepreciationCatalog(companyId: number) {
    let entries = await this.catalogRepo.find({
      where: { companyId, isActive: true },
      order: { groupNumber: 'ASC', subgroupName: 'ASC' },
    });

    if (entries.length === 0) {
      for (const group of CUBAN_DEPRECIATION_CATALOG) {
        for (const sub of group.subgroups) {
          const entry = this.catalogRepo.create({
            companyId,
            groupNumber: group.groupNumber,
            groupName: group.groupName,
            subgroupName: sub.subgroupName,
            depreciationRate: sub.rate,
            usefulLifeYears: sub.rate > 0 ? Math.round(100 / sub.rate) : null,
            description: sub.detail || null,
            isActive: true,
          });
          await this.catalogRepo.save(entry);
        }
      }
      entries = await this.catalogRepo.find({
        where: { companyId, isActive: true },
        order: { groupNumber: 'ASC', subgroupName: 'ASC' },
      });
    }

    const grouped = new Map<number, { group_number: number; group_name: string; subgroups: any[] }>();
    for (const entry of entries) {
      if (!grouped.has(entry.groupNumber)) {
        grouped.set(entry.groupNumber, {
          group_number: entry.groupNumber,
          group_name: entry.groupName,
          subgroups: [],
        });
      }
      grouped.get(entry.groupNumber)!.subgroups.push({
        name: entry.subgroupName,
        detail: entry.description || '',
        rate: Number(entry.depreciationRate),
      });
    }

    return { catalog: Array.from(grouped.values()) };
  }

  private async getDepreciationRateFromCatalog(
    companyId: number,
    groupNumber: number,
    subgroup: string,
  ): Promise<number> {
    const entry = await this.catalogRepo.findOne({
      where: { companyId, groupNumber, subgroupName: subgroup, isActive: true },
    });
    return entry ? Number(entry.depreciationRate) : 0;
  }

  // ──────────────── ESTADÍSTICAS ────────────────

  async getStatistics(companyId: number) {
    const assets = await this.assetRepo.find({ where: { companyId } });
    const active = assets.filter((a) => a.status === 'active');
    const disposed = assets.filter((a) => a.status === 'disposed');
    const fullyDepreciated = assets.filter((a) => a.status === 'fully_depreciated');
    const transferred = assets.filter((a) => a.status === 'transferred');
    const totalValue = assets.reduce(
      (sum, a) => sum + Number(a.acquisitionValue),
      0,
    );
    const currentValue = assets.reduce(
      (sum, a) => sum + Number(a.currentValue),
      0,
    );
    const accumulatedDepreciation = assets.reduce(
      (sum, a) => sum + Number(a.accumulatedDepreciation || 0),
      0,
    );

    return {
      totalAssets: assets.length,
      activeCount: active.length,
      disposedCount: disposed.length,
      fullyDepreciatedCount: fullyDepreciated.length,
      transferredCount: transferred.length,
      totalAcquisitionValue: totalValue,
      totalCurrentValue: currentValue,
      totalDepreciation: accumulatedDepreciation,
      totalValueVariation: totalValue - currentValue,
    };
  }

  // ──────────────── REPORTE DE DEPRECIACIÓN ACUMULADA ────────────────

  async getAccumulatedDepreciationReport(companyId: number, year: number, month: number) {
    const assets = await this.assetRepo.find({ where: { companyId } });
    const cutoff = new Date(year, month - 1, 1);

    const history = await this.depreciationHistoryRepo.find({
      where: { companyId },
      order: { year: 'ASC', month: 'ASC' },
    });
    const historyByAsset = new Map<
      number,
      { accumulated: number; monthly: number; periods: number; lastPeriod: string }
    >();
    for (const h of history) {
      if (h.year > year || (h.year === year && h.month > month)) continue;
      const entry = historyByAsset.get(h.assetId) || {
        accumulated: 0,
        monthly: 0,
        periods: 0,
        lastPeriod: '',
      };
      entry.accumulated = Number(h.accumulatedDepreciation || 0);
      entry.periods += 1;
      entry.lastPeriod = `${h.year}-${String(h.month).padStart(2, '0')}`;
      if (h.year === year && h.month === month) {
        entry.monthly = Number(h.monthlyDepreciation || 0);
      }
      historyByAsset.set(h.assetId, entry);
    }

    const report: any[] = [];

    for (const asset of assets) {
      // Carga inicial: el activo entra al registro en la fecha de la carga con
      // la depreciación que ya traía; los períodos se cuentan desde ahí.
      const startDate = new Date(asset.openingDate || asset.acquisitionDate);
      if (cutoff < new Date(startDate.getFullYear(), startDate.getMonth(), 1)) {
        continue;
      }

      const acqVal = Number(asset.acquisitionValue);
      const depRate = Number(asset.depreciationRate);
      const theoreticalMonthly = (acqVal * (depRate / 100)) / 12;
      const record = historyByAsset.get(asset.id);

      const expectedPeriods = Math.max(
        0,
        (year - startDate.getFullYear()) * 12 +
          (month - 1 - startDate.getMonth()),
      );
      const processedPeriods = record?.periods ?? 0;
      const accumulatedDepreciation = record?.accumulated ?? Number(asset.openingAccumulatedDepreciation || 0);
      const currentValue = Math.max(acqVal - accumulatedDepreciation, 0);

      report.push({
        assetId: asset.id,
        assetCode: asset.assetCode,
        name: asset.name,
        groupNumber: asset.groupNumber,
        subgroup: asset.subgroup,
        acquisitionDate: asset.acquisitionDate,
        acquisitionValue: acqVal,
        depreciationRate: depRate,
        monthlyDepreciation: record?.monthly ?? 0,
        theoreticalMonthlyDepreciation: theoreticalMonthly,
        expectedPeriods,
        processedPeriods,
        lastProcessedPeriod: record?.lastPeriod || null,
        pendingPeriods: Math.max(0, expectedPeriods - processedPeriods),
        accumulatedDepreciation,
        currentValue,
        status: asset.status,
      });
    }

    const catalogEntries = await this.catalogRepo.find({
      where: { companyId, isActive: true },
      order: { groupNumber: 'ASC' },
    });

    const groupsMap = new Map<number, string>();
    for (const entry of catalogEntries) {
      if (!groupsMap.has(entry.groupNumber)) {
        groupsMap.set(entry.groupNumber, entry.groupName);
      }
    }

    const summary = Array.from(groupsMap.entries()).map(([groupNum, groupName]) => {
      const groupAssets = report.filter((r: any) => r.groupNumber === groupNum);
      const totalAcquisition = groupAssets.reduce((sum: number, a: any) => sum + a.acquisitionValue, 0);
      const totalAccumulated = groupAssets.reduce((sum: number, a: any) => sum + a.accumulatedDepreciation, 0);
      const totalCurrent = groupAssets.reduce((sum: number, a: any) => sum + a.currentValue, 0);

      return {
        groupNumber: groupNum,
        groupName: groupName,
        assetCount: groupAssets.length,
        totalAcquisitionValue: totalAcquisition,
        totalAccumulatedDepreciation: totalAccumulated,
        totalCurrentValue: totalCurrent,
      };
    });

    const assetsWithPending = report.filter((r: any) => r.pendingPeriods > 0);

    return {
      year,
      month,
      reportDate: `${year}-${String(month).padStart(2, '0')}-01`,
      details: report,
      summary,
      totals: {
        totalAssets: report.length,
        totalAcquisitionValue: report.reduce((sum, a) => sum + a.acquisitionValue, 0),
        totalAccumulatedDepreciation: report.reduce((sum, a) => sum + a.accumulatedDepreciation, 0),
        totalCurrentValue: report.reduce((sum, a) => sum + a.currentValue, 0),
      },
      reconciliation: {
        source: 'depreciation_history',
        assetsWithPendingPeriods: assetsWithPending.length,
        warning:
          assetsWithPending.length > 0
            ? `${assetsWithPending.length} activo(s) tienen períodos de depreciación sin procesar hasta ${month}/${year}. Procese la depreciación pendiente antes de emitir el modelo oficial.`
            : null,
      },
    };
  }

  // ──────────────── CÁLCULOS DE DEPRECIACIÓN ────────────────

  async calculateMonthlyDepreciation(
    companyId: number,
    year: number,
    month: number,
    includeProcessed: boolean = false,
  ) {
    const assets = await this.assetRepo.find({
      where: { companyId, status: 'active' },
    });

    const processedIds = includeProcessed
      ? new Set<number>()
      : new Set<number>(
          (
            await this.depreciationHistoryRepo.find({
              where: { companyId, year, month },
              select: ['assetId'],
            })
          ).map((h) => h.assetId),
        );

    const depreciationRecords: any[] = [];

    for (const asset of assets) {
      if (processedIds.has(asset.id)) continue;

      // En la carga inicial la depreciación anterior ya viene acumulada:
      // se procesa desde el mes siguiente a la fecha de la carga.
      const startDate = new Date(asset.openingDate || asset.acquisitionDate);
      const currentDate = new Date(year, month - 1, 1);

      const firstDepreciableMonth = new Date(
        startDate.getFullYear(),
        startDate.getMonth() + 1,
        1,
      );
      if (currentDate < firstDepreciableMonth) continue;

      const acqVal = Number(asset.acquisitionValue);
      const depRate = Number(asset.depreciationRate);
      const monthlyDepreciation = (acqVal * (depRate / 100)) / 12;
      const previousAccumulated = Number(asset.accumulatedDepreciation || 0);
      const newAccumulated = Math.min(
        previousAccumulated + monthlyDepreciation,
        acqVal,
      );
      const realMonthlyDepreciation = Math.min(
        newAccumulated - previousAccumulated,
        acqVal,
      );
      const currentValue = Math.max(acqVal - newAccumulated, 0);

      if (realMonthlyDepreciation <= 0 && currentValue <= 0) continue;

      depreciationRecords.push({
        assetId: asset.id,
        assetCode: asset.assetCode,
        assetName: asset.name,
        month,
        year,
        monthlyDepreciation: realMonthlyDepreciation,
        accumulatedDepreciation: newAccumulated,
        currentValue,
        depreciationRate: depRate,
      });
    }

    return { records: depreciationRecords };
  }

  async calculateAnnualDepreciation(companyId: number, year: number) {
    const records: any[] = [];
    for (let month = 1; month <= 12; month++) {
      const monthResult = await this.calculateMonthlyDepreciation(
        companyId,
        year,
        month,
      );
      records.push(...monthResult.records);
    }
    return { records };
  }

  async processMonthlyDepreciation(
    companyId: number,
    year: number,
    month: number,
  ) {
        // La depreciación de un mes solo puede procesarse el último día de ese mes.
    const today = new Date();
    const isLastDayOfTargetMonth =
      today.getFullYear() === year &&
      today.getMonth() + 1 === month &&
      today.getDate() === new Date(year, month, 0).getDate();
    if (!isLastDayOfTargetMonth) {
      const lastDay = new Date(year, month, 0).toISOString().split('T')[0];
      throw new BadRequestException(
        `La depreciación de ${month}/${year} solo puede procesarse el último día del mes (${lastDay}).`,
      );
    }
    const result = await this.calculateMonthlyDepreciation(companyId, year, month);
    const newRecords = result.records;

    if (newRecords.length === 0) {
      return { message: `Depreciación ${month}/${year} ya fue procesada o no aplica`, voucher: null };
    }

    const totalDepreciation = newRecords.reduce(
      (sum, r) => sum + Number(r.monthlyDepreciation),
      0,
    );

    const assetsWithCostCenter = await this.assetRepo.find({
      where: { id: In(newRecords.map((r) => r.assetId)), companyId },
      relations: ['costCenter'],
    });
    const assetCostCenterMap = new Map(
      assetsWithCostCenter.map((a) => [a.id, a]),
    );

    let voucher: any = null;
    const fullyDepreciated: string[] = [];

    if (totalDepreciation > 0) {
      try {
        const accumulatedDepreciationAccount =
          (await this.accountMappingService.getAccountForMapping(
            companyId,
            MappingType.FIXED_ASSET_ACCUMULATED_DEPRECIATION,
          )) || '375';

        const [prodDepAccount, assocDepAccount, adminDepAccount] =
          await Promise.all([
            this.accountMappingService.getAccountForMapping(
              companyId,
              MappingType.FIXED_ASSET_DEPRECIATION_PRODUCTION,
            ),
            this.accountMappingService.getAccountForMapping(
              companyId,
              MappingType.FIXED_ASSET_DEPRECIATION_ASSOCIATED,
            ),
            this.accountMappingService.getAccountForMapping(
              companyId,
              MappingType.FIXED_ASSET_DEPRECIATION_ADMINISTRATIVE,
            ),
          ]);

        const expenseByAccountAndCC = new Map<string, { amount: number; costCenterId?: string }>();
        for (const record of newRecords) {
          const asset = assetCostCenterMap.get(record.assetId);
          const costCenterType = asset?.costCenter?.type;
          let accountCode: string;
          if (costCenterType === 'production') {
            accountCode = prodDepAccount || '700-0020';
          } else if (costCenterType === 'associated') {
            accountCode = assocDepAccount || '731';
          } else {
            accountCode = adminDepAccount || '822';
          }
          const costCenterId = asset?.costCenterId || undefined;
          const key = `${accountCode}#${costCenterId || ''}`;
          const existing = expenseByAccountAndCC.get(key) || { amount: 0, costCenterId };
          existing.amount += Number(record.monthlyDepreciation);
          expenseByAccountAndCC.set(key, existing);
        }

        const lines: any[] = [];
        for (const [key, { amount, costCenterId }] of expenseByAccountAndCC.entries()) {
          lines.push({
            accountCode: key.split('#')[0],
            debit: amount,
            credit: 0,
            description: `Depreciación ${month}/${year}`,
            costCenterId,
            subelement: FixedAssetsService.DEPRECIATION_SUBELEMENT,
          });
        }

        lines.push({
          accountCode: accumulatedDepreciationAccount,
          debit: 0,
          credit: totalDepreciation,
          description: `Dep. acumulada ${month}/${year}`,
        });

        voucher = await this.voucherService.createVoucherFromModule(
          companyId,
          'fixed-assets',
          `DEP-${year}-${String(month).padStart(2, '0')}`,
          {
            date: FixedAssetsService.getMonthEndDate(year, month),
            description: `Depreciación mensual ${month}/${year} (${newRecords.length} activos)`,
            type: 'fixed-assets',
            reference: `DEP-${year}-${String(month).padStart(2, '0')}`,
            createdBy: 'Sistema',
            lines,
          },
        );
        this.logger.log(`Comprobante depreciación ${month}/${year} generado`);
      } catch (error) {
        this.logger.error(`Error contabilización depreciación: ${error instanceof Error ? error.message : String(error)}`);
        throw new BadRequestException(
          `Error al generar comprobante contable de depreciación: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    for (const record of newRecords) {
      const asset = await this.assetRepo.findOneBy({
        id: record.assetId,
        companyId,
      });
      if (asset) {
        asset.currentValue = record.currentValue;
        asset.accumulatedDepreciation = record.accumulatedDepreciation;
        if (
          asset.status === 'active' &&
          Number(asset.accumulatedDepreciation) >= Number(asset.acquisitionValue)
        ) {
          asset.status = 'fully_depreciated';
          fullyDepreciated.push(asset.assetCode);
        }
        await this.assetRepo.save(asset);

        const history = new DepreciationHistory();
        history.companyId = companyId;
        history.assetId = asset.id;
        history.year = year;
        history.month = month;
        history.monthlyDepreciation = record.monthlyDepreciation;
        history.accumulatedDepreciation = record.accumulatedDepreciation;
        history.currentValue = record.currentValue;
        history.depreciationRate = record.depreciationRate;
        history.voucherReference = voucher?.reference ?? `DEP-${year}-${String(month).padStart(2, '0')}`;
        history.status = 'processed';
        await this.depreciationHistoryRepo.save(history);

        await this.upsertFixedAssetInventory(asset);
      }
    }

    return {
      message: `Depreciación procesada para ${newRecords.length} activos`,
      totalDepreciation,
      voucher,
      fullyDepreciated,
    };
  }

    /**
   * Reporte de depreciación de un mes: detalle por activo + comprobante
   * DEP-YYYY-MM generado (si el período fue procesado).
   */
  async getDepreciationReport(companyId: number, year: number, month: number) {
    const records = await this.depreciationHistoryRepo.find({
      where: { companyId, year, month, status: 'processed' },
      relations: ['asset'],
    });

    const items = records
      .map((r) => ({
        assetId: r.assetId,
        assetCode: r.asset?.assetCode ?? `#${r.assetId}`,
        name: r.asset?.name ?? '',
        groupNumber: r.asset?.groupNumber ?? null,
        monthlyDepreciation: Number(r.monthlyDepreciation),
        accumulatedDepreciation: Number(r.accumulatedDepreciation),
        currentValue: Number(r.currentValue),
        depreciationRate: Number(r.depreciationRate),
        voucherReference: r.voucherReference,
      }))
      .sort((a, b) => a.assetCode.localeCompare(b.assetCode));

    const totalDepreciation = items.reduce((s, i) => s + i.monthlyDepreciation, 0);

    // Localizar el comprobante del período (reference = 'DEP-YYYY-MM')
    const reference = `DEP-${year}-${String(month).padStart(2, '0')}`;
    let voucher: any = null;
    if (items.length > 0) {
      const vouchers = await this.voucherService.findAllVouchers(companyId, {
        sourceModule: 'fixed-assets',
        search: reference,
      });
      const v = vouchers?.[0];
      if (v) {
        voucher = {
          voucherNumber: v.voucherNumber,
          date: v.date,
          status: v.status,
          reference: v.reference,
        };
      }
    }

    return {
      year,
      month,
      processed: items.length > 0,
      assetCount: items.length,
      totalDepreciation,
      voucher,
      items,
    };
  }

  // ──────────────── ÁREAS ────────────────

  async findAllAreas(companyId: number) {
    return this.areaRepo.find({
      where: { companyId },
      order: { name: 'ASC' },
    });
  }

  async createArea(companyId: number, data: { name: string; description?: string }) {
    const area = this.areaRepo.create({
      ...data,
      companyId,
      isActive: true,
    });
    return this.areaRepo.save(area);
  }

  async updateArea(companyId: number, id: number, data: { name?: string; description?: string; isActive?: boolean }) {
    const area = await this.areaRepo.findOneBy({ id, companyId });
    if (!area) throw new NotFoundException(`Área #${id} no encontrada`);
    Object.assign(area, data);
    return this.areaRepo.save(area);
  }

  async deleteArea(companyId: number, id: number) {
    const area = await this.areaRepo.findOneBy({ id, companyId });
    if (!area) throw new NotFoundException(`Área #${id} no encontrada`);
    return this.areaRepo.remove(area);
  }

  // ──────────────── DOCUMENTOS DE COMPRA DE AFT ────────────────

  private static r2(n: number) {
    return Math.round(n * 100) / 100;
  }

  /**
   * Crea un documento de alta de AFT: encabezado (entidad, documento,
   * moneda, contrapartida) + N activos. Genera UN solo comprobante
   * (débito 240 por activo / crédito contrapartida por el total en CUP)
   * y, para 'compra', UNA sola CxP por el total del documento.
   */
  async createDocument(
    companyId: number,
    data: CreateAssetDocumentDto,
    userName?: string,
  ) {
    if (!data.items?.length) {
      throw new BadRequestException('El documento debe tener al menos un activo');
    }

    const currency = data.currency || 'CUP';
    let exchangeRate = 1;
    if (currency === 'USD') {
      exchangeRate = data.exchangeRate ?? 0;
      if (!exchangeRate) {
        const rates = await this.exchangeRatesService.getUsdRates();
        exchangeRate = rates.segmentoIII ?? 0;
      }
      if (!exchangeRate) {
        throw new BadRequestException(
          'No se pudo obtener la tasa USD→CUP (segmento III del BCC). Intente más tarde.',
        );
      }
    }

    // Validaciones y preparación por item (fuera de la transacción)
    const prepared: {
      item: AssetDocumentItemDto;
      depRate: number;
      responsiblePerson: string;
      areaName: string;
      openingAccumulated: number;
    }[] = [];
    for (const item of data.items) {
      const depRate = await this.getDepreciationRateFromCatalog(
        companyId, item.groupNumber, item.subgroup,
      );
      if (depRate == null || depRate <= 0) {
        throw new BadRequestException(
          `El subgrupo ${item.subgroup} del grupo ${item.groupNumber} no tiene tasa de depreciación válida`,
        );
      }
      let responsiblePerson = item.responsiblePerson || '';
      if (item.costCenterId) {
        const cc = await this.getCostCenterWithExpenseAccount(companyId, item.costCenterId);
        if (cc) responsiblePerson = cc.expenseAccountCode || '';
      } else if (item.employeeId) {
        const emp = await this.employeeRepo.findOneBy({ id: item.employeeId, companyId });
        if (emp) responsiblePerson = `${emp.firstName} ${emp.lastName}`.trim();
      }
      const area = item.areaId
        ? await this.areaRepo.findOneBy({ id: item.areaId, companyId })
        : null;
      const isOpening = data.acquisitionType === 'carga_inicial';
      const openingAccumulated = isOpening
        ? FixedAssetsService.r2(Number(item.openingAccumulatedDepreciation || 0) * exchangeRate)
        : 0;
      if (openingAccumulated > FixedAssetsService.r2(item.acquisitionValue * exchangeRate)) {
        throw new BadRequestException(
          `La depreciación acumulada de ${item.assetCode} no puede superar su valor`,
        );
      }
      prepared.push({
        item, depRate, responsiblePerson,
        areaName: area?.name ?? 'N/D', openingAccumulated,
      });
    }

    // Proveedor del encabezado
    let supplierName = 'Proveedor AFT';
    let supplierNit = 'N/D';
    if (data.supplierId) {
      const supplier = await this.supplierRepo.findOneBy({ id: data.supplierId, companyId });
      if (supplier) {
        supplierName = supplier.businessName;
        supplierNit = supplier.nit || '';
      }
    }

    const docNumber = await this.sequenceService.nextFormatted(
      companyId, 'fixed-asset-document', 'AFD',
    );

    const result = await this.dataSource.transaction(async (manager) => {
      const docRepo = manager.getRepository(FixedAssetDocument);
      const assetRepoTx = manager.getRepository(FixedAsset);

      const totalForeign = FixedAssetsService.r2(
        data.items.reduce((s, i) => s + Number(i.acquisitionValue), 0),
      );
      const totalCup = FixedAssetsService.r2(
        data.items.reduce((s, i) => s + Number(i.acquisitionValue) * exchangeRate, 0),
      );

      const doc = docRepo.create({
        companyId,
        documentNumber: docNumber,
        acquisitionType: data.acquisitionType,
        supplierId: data.supplierId || null,
        supplierName: data.supplierId ? supplierName : null,
        supplierNit: data.supplierId ? supplierNit : null,
        documentRef: data.documentRef || null,
        comment: data.comment || null,
        currency,
        exchangeRate,
        totalAmount: totalForeign,
        totalAmountCup: totalCup,
        counterpartAccountCode: data.counterpartAccountCode || null,
        status: 'active',
        createdBy: userName || 'Sistema',
      });
      const savedDoc = await docRepo.save(doc);

      // ── Crear cada activo (sin voucher propio) ──
      const assets: FixedAsset[] = [];
      for (const p of prepared) {
        const valueCup = FixedAssetsService.r2(p.item.acquisitionValue * exchangeRate);
        const asset = new FixedAsset();
        asset.companyId = companyId;
        asset.documentId = savedDoc.id;
        asset.assetCode = p.item.assetCode;
        asset.name = p.item.name;
        asset.description = p.item.description || '';
        asset.groupNumber = p.item.groupNumber;
        asset.subgroup = p.item.subgroup;
        asset.subgroupDetail = p.item.subgroupDetail || '';
        asset.acquisitionValue = valueCup;
        asset.acquisitionDate = p.item.acquisitionDate;
        asset.acquisitionType = data.acquisitionType;
        asset.areaId = p.item.areaId || null;
        asset.location = p.item.location || '';
        asset.responsiblePerson = p.responsiblePerson;
        asset.employeeId = p.item.employeeId || null;
        asset.costCenterId = p.item.costCenterId || null;
        asset.supplierId = data.supplierId || null;
        asset.assetAccountCode = p.item.assetAccountCode || null;
        asset.depreciationRate = p.depRate;
        asset.openingDate = data.acquisitionType === 'carga_inicial'
          ? p.item.openingDate || p.item.acquisitionDate : null;
        asset.openingAccumulatedDepreciation = p.openingAccumulated;
        asset.accumulatedDepreciation = p.openingAccumulated;
        asset.currentValue = FixedAssetsService.r2(valueCup - p.openingAccumulated);
        asset.status = asset.currentValue <= 0 ? 'fully_depreciated' : 'active';
        if (data.acquisitionType === 'sobrante') {
          asset.investigationType = 'surplus';
          asset.investigationStatus = 'pending';
          asset.investigationAmount = valueCup;
        }
        const saved = await assetRepoTx.save(asset);
        await this.upsertFixedAssetInventory(saved, undefined, manager);
        assets.push(saved);
      }

      // ── UN comprobante para todo el documento ──
      const isOpening = data.acquisitionType === 'carga_inicial';
      const assetAccountDefault =
        (await this.accountMappingService.getAccountForMapping(
          companyId, MappingType.FIXED_ASSET_ACQUISITION,
        )) || '240';
      const accumulatedAccount = isOpening
        ? (await this.accountMappingService.getAccountForMapping(
            companyId, MappingType.FIXED_ASSET_ACCUMULATED_DEPRECIATION,
          )) || '375'
        : null;

      let counterpartAccount: string;
      let counterpartDescription: string;
      if (data.counterpartAccountCode) {
        counterpartAccount = data.counterpartAccountCode;
        counterpartDescription = 'Cuenta seleccionada por el usuario';
      } else if (isOpening) {
        counterpartAccount = '600';
        counterpartDescription = 'Carga inicial de AFT (valor neto)';
      } else if (data.acquisitionType === 'donacion') {
        counterpartAccount =
          (await this.accountMappingService.getAccountForMapping(
            companyId, MappingType.FIXED_ASSET_DONATION_RECEIVED,
          )) || '620';
        counterpartDescription = 'Donación recibida de AFT';
      } else if (data.acquisitionType === 'sobrante') {
        counterpartAccount =
          (await this.accountMappingService.getAccountForMapping(
            companyId, MappingType.INVENTORY_SURPLUS_INVESTIGATION,
          )) || '555';
        counterpartDescription = 'Sobrante de AFT en investigación';
          } else {
        counterpartAccount =
          (await this.accountMappingService.getAccountForMapping(
            companyId, MappingType.PURCHASE_ORDER,
          )) || '405';
        counterpartDescription = 'Obligación por compra de AFT';
      }

      if (data.acquisitionType === 'compra' && !counterpartAccount.startsWith('405')) {
        throw new BadRequestException(
          'La cuenta de contrapartida de una compra de AFT debe ser una subcuenta de la 405 (Cuentas por Pagar)',
        );
      }

      const transitAccount =
        data.acquisitionType === 'compra'
          ? (await this.accountMappingService.getAccountForMapping(
              companyId, MappingType.INVENTORY_TRANSIT,
            )) || '699'
          : null;

      const lines: any[] = [];
      let counterpartCredit = 0;
      for (const p of prepared) {
        const asset = assets[prepared.indexOf(p)];
        const valueCup = asset.acquisitionValue;
        const accCup = p.openingAccumulated;
              lines.push({
          accountCode: p.item.assetAccountCode || assetAccountDefault,
          debit: valueCup,
          credit: 0,
          areaId: p.item.areaId || null,
          costCenterId: p.item.costCenterId || null,
          element: `Grupo ${p.item.groupNumber}`,
          subelement: (p.item.subgroup || '').slice(0, 50) || null,
          description: `Alta AFT ${asset.assetCode} - ${asset.name} - Doc ${docNumber}`,
        });
        if (accCup > 0 && accumulatedAccount) {
          lines.push({
            accountCode: accumulatedAccount,
            debit: 0,
            credit: accCup,
            areaId: p.item.areaId || null,
            costCenterId: p.item.costCenterId || null,
            element: `Grupo ${p.item.groupNumber}`,
            subelement: (p.item.subgroup || '').slice(0, 50) || null,
            description: `Dep. acumulada carga inicial ${asset.assetCode}`,
          });
        }
        counterpartCredit += valueCup - accCup;
      }
      counterpartCredit = FixedAssetsService.r2(counterpartCredit);
           if (counterpartCredit > 0) {
        lines.push({
          accountCode: data.acquisitionType === 'compra' ? transitAccount : counterpartAccount,
          debit: 0,
          credit: counterpartCredit,
          description:
            data.acquisitionType === 'compra'
              ? `Transitoria compra AFT Doc ${docNumber}`
              : counterpartDescription,
        });
      }

      const voucher = await this.voucherService.createVoucherFromModule(
        companyId, 'fixed-assets', `AFD-${savedDoc.id}`,
        {
          date: data.items[0].acquisitionDate || new Date().toISOString().split('T')[0],
          description: `${this.getAcquisitionTypeLabel(data.acquisitionType)}: Documento ${docNumber} - ${assets.length} activo(s) - ${supplierName}`,
          type: 'fixed-assets',
          reference: data.documentRef || docNumber,
          createdBy: userName || 'Sistema',
          lines,
        },
        manager,
      );

      // ── UNA sola CxP para 'compra' ──
      let payableId: string | null = null;
      if (data.acquisitionType === 'compra' && counterpartCredit > 0) {
        const dueDate = new Date(data.items[0].acquisitionDate || Date.now());
        dueDate.setDate(dueDate.getDate() + 30);
        const payable = await this.financeService.createPayable(companyId, {
          purchaseNumber: docNumber,
          supplierName,
          supplierNit,
          supplierId: data.supplierId || undefined,
          thirdPartyType: 'supplier',
          transitAccountCode: transitAccount,
          accountCode: counterpartAccount,
          originalAmount: totalForeign,
          currency,
          exchangeRate,
          invoiceNumber: data.documentRef || undefined,
          invoiceDate: data.items[0].acquisitionDate,
          dueDate: dueDate.toISOString().split('T')[0],
          status: 'pending',
          notes: `CxP documento AFT ${docNumber} — ${totalForeign} ${currency} (equiv. ${totalCup} CUP)`,
        }, manager);
        payableId = (payable as any)?.id ?? null;
      }

      savedDoc.voucherId = (voucher as any)?.id ?? null;
      savedDoc.payableId = payableId;
      savedDoc.counterpartAccountCode = counterpartAccount;
      await docRepo.save(savedDoc);

      return { document: savedDoc, assets, voucherNumber: (voucher as any)?.voucherNumber };
    });

    await this.auditService.log({
      companyId,
      userName: userName || 'Sistema',
      action: AuditAction.CREATE,
      resource: AuditResource.FIXED_ASSET,
      resourceId: String(result.document.id),
      resourceName: result.document.documentNumber,
      newValues: { documentNumber: result.document.documentNumber, assets: result.assets.length },
    });

    return result;
  }

  async findDocuments(companyId: number, status?: string) {
    const where: any = { companyId };
    if (status) where.status = status;
    const documents = await this.documentRepo.find({
      where,
      order: { createdAt: 'DESC' },
    });
    return { documents };
  }

  async findDocument(companyId: number, id: number) {
    const document = await this.documentRepo.findOneBy({ id, companyId });
    if (!document) throw new NotFoundException(`Documento AFT #${id} no encontrado`);
    const assets = await this.assetRepo.find({
      where: { documentId: id, companyId },
      order: { assetCode: 'ASC' },
    });
    return { document, assets };
  }

  /**
   * Anula un documento de AFT: revierte el comprobante, anula la CxP
   * (si existe y no tiene pagos) y marca los activos como 'annulled'
   * conservándolos en el historial. Solo permitido si ningún activo
   * tiene depreciación procesada ni movimientos posteriores.
   */
  async annulDocument(companyId: number, id: number, reason: string | undefined, userName?: string) {
    const document = await this.documentRepo.findOneBy({ id, companyId });
    if (!document) throw new NotFoundException(`Documento AFT #${id} no encontrado`);
    if (document.status === 'annulled') {
      throw new BadRequestException(`El documento ${document.documentNumber} ya está anulado`);
    }

    const assets = await this.assetRepo.find({ where: { documentId: id, companyId } });
    if (assets.length === 0) {
      throw new BadRequestException('El documento no tiene activos asociados');
    }
    const moved = assets.filter(
      (a) => !['active', 'fully_depreciated'].includes(a.status),
    );
    if (moved.length > 0) {
      throw new BadRequestException(
        `No se puede anular: el activo ${moved[0].assetCode} tiene movimientos posteriores (baja/traspaso)`,
      );
    }
    const depCount = await this.depreciationHistoryRepo.count({
      where: { assetId: In(assets.map((a) => a.id)) },
    });
    if (depCount > 0) {
      throw new BadRequestException(
        'No se puede anular: los activos del documento ya tienen depreciación procesada',
      );
    }

    // La CxP se anula en su propia transacción (FinanceService maneja la suya).
    if (document.payableId) {
      await this.financeService.annulPayable(companyId, document.payableId);
    }

    await this.dataSource.transaction(async (manager) => {
      if (document.voucherId) {
        await this.voucherService.updateVoucherStatus(
          companyId, document.voucherId, 'cancelled', manager,
        );
      }
      const assetRepoTx = manager.getRepository(FixedAsset);
      const inventoryRepoTx = manager.getRepository(FixedAssetInventory);
      const today = new Date().toISOString().split('T')[0];
      for (const asset of assets) {
        asset.status = 'annulled';
        asset.disposalType = 'anulacion_documento';
        asset.disposalDate = today;
        asset.disposalReason = `Documento ${document.documentNumber} anulado${reason ? `: ${reason}` : ''}`;
        await assetRepoTx.save(asset);
        await inventoryRepoTx.update(
          { assetId: asset.id },
          { status: 'disposed', disposalType: 'anulacion_documento', disposalDate: new Date(today) },
        );
      }
      document.status = 'annulled';
      document.annulledAt = new Date();
      document.annulmentReason = reason || null;
      await manager.getRepository(FixedAssetDocument).save(document);
    });

    return { annulled: true, documentNumber: document.documentNumber };
  }

  /**
   * Editar = anular el documento actual y crear uno nuevo con los datos
   * corregidos (los comprobantes de origen son inmutables por diseño).
   */
  async updateDocument(
    companyId: number,
    id: number,
    data: CreateAssetDocumentDto,
    userName?: string,
  ) {
    const existing = await this.documentRepo.findOneBy({ id, companyId });
    if (!existing) throw new NotFoundException(`Documento AFT #${id} no encontrado`);
    await this.annulDocument(companyId, id, 'Edición de documento', userName);
    return this.createDocument(companyId, data, userName);
  }

  // ──────────────── DOCUMENTOS DE MOVIMIENTOS ────────────────

  private buildAssetSnapshot(asset: FixedAsset): Record<string, any> {
    return {
      status: asset.status,
      currentValue: Number(asset.currentValue),
      accumulatedDepreciation: Number(asset.accumulatedDepreciation),
      acquisitionValue: Number(asset.acquisitionValue),
      areaId: asset.areaId ?? null,
      costCenterId: asset.costCenterId ?? null,
      responsiblePerson: asset.responsiblePerson ?? null,
      employeeId: asset.employeeId ?? null,
      disposalType: asset.disposalType ?? null,
      disposalDate: asset.disposalDate ?? null,
      disposalReason: asset.disposalReason ?? null,
      investigationType: asset.investigationType ?? null,
      investigationStatus: asset.investigationStatus ?? null,
      investigationAmount: asset.investigationAmount ?? null,
      investigationResolution: asset.investigationResolution ?? null,
      investigationResolvedAt: asset.investigationResolvedAt ?? null,
    };
  }

  private async createMovementDocumentHeader(
    companyId: number,
    params: {
      movementType: 'disposal' | 'transfer' | 'investigation';
      detailType?: string | null;
      movementDate: string;
      reason?: string | null;
      comment?: string | null;
      totalAmount?: number;
    },
    userName?: string,
  ) {
    const docNumber = await this.sequenceService.nextFormatted(
      companyId, 'fixed-asset-movement-document', 'MVD',
    );
    return this.movementDocRepo.save(
      this.movementDocRepo.create({
        companyId,
        documentNumber: docNumber,
        movementType: params.movementType,
        detailType: params.detailType ?? null,
        movementDate: params.movementDate,
        reason: params.reason ?? null,
        comment: params.comment ?? null,
        totalAmount: params.totalAmount ?? 0,
        status: 'active',
        createdBy: userName || 'Sistema',
      }),
    );
  }

  private async addMovementDocumentItem(
    companyId: number,
    documentId: number,
    params: {
      assetId: number;
      assetCode: string;
      assetName: string;
      snapshot: Record<string, any>;
      voucherId?: string | null;
      financeRefs?: Record<string, any> | null;
    },
  ) {
    return this.movementDocItemRepo.save(
      this.movementDocItemRepo.create({
        documentId,
        assetId: params.assetId,
        assetCode: params.assetCode,
        assetName: params.assetName,
        snapshot: params.snapshot,
        voucherId: params.voucherId ?? null,
        financeRefs: params.financeRefs ?? null,
      }),
    );
  }

  /** Auto-registro de documento para operaciones de un solo activo. */
  private async recordMovementDocument(
    companyId: number,
    params: {
      movementType: 'disposal' | 'transfer' | 'investigation';
      detailType?: string | null;
      movementDate: string;
      reason?: string | null;
      comment?: string | null;
      asset: FixedAsset;
      voucherId?: string | null;
      financeRefs?: Record<string, any> | null;
      snapshot: Record<string, any>;
    },
    userName?: string,
  ) {
    const doc = await this.createMovementDocumentHeader(companyId, {
      movementType: params.movementType,
      detailType: params.detailType ?? null,
      movementDate: params.movementDate,
      reason: params.reason ?? null,
      comment: params.comment ?? null,
      totalAmount: Number(params.asset.currentValue ?? 0),
    }, userName);
    await this.addMovementDocumentItem(companyId, doc.id, {
      assetId: params.asset.id,
      assetCode: params.asset.assetCode,
      assetName: params.asset.name,
      snapshot: params.snapshot,
      voucherId: params.voucherId ?? null,
      financeRefs: params.financeRefs ?? null,
    });
    return doc;
  }

  async createDisposalDocument(companyId: number, data: CreateDisposalDocumentDto, userName?: string) {
    const assetIds = data.items.map((i) => i.assetId);
    const assets = await this.assetRepo.find({ where: { id: In(assetIds), companyId } });
    if (assets.length !== assetIds.length) {
      throw new BadRequestException('Uno o más activos no existen');
    }
    const disposed = assets.filter((a) => a.status === 'disposed');
    if (disposed.length > 0) {
      throw new BadRequestException(`El activo ${disposed[0].assetCode} ya fue dado de baja`);
    }
    const byId = new Map(assets.map((a) => [a.id, a]));
    const totalAmount = assets.reduce((s, a) => s + Number(a.currentValue), 0);
    const movementDate = data.disposalDate || new Date().toISOString().split('T')[0];

    const doc = await this.createMovementDocumentHeader(companyId, {
      movementType: 'disposal',
      detailType: data.disposalType,
      movementDate,
      reason: data.reason,
      comment: data.comment ?? null,
      totalAmount,
    }, userName);

    const results: any[] = [];
    for (const item of data.items) {
      const asset = byId.get(item.assetId)!;
      const preState = this.buildAssetSnapshot(asset);
      const result: any = await this.disposeAsset(companyId, item.assetId, {
        reason: data.reason,
        disposalType: data.disposalType,
        disposalDate: data.disposalDate,
        bankAccountId: item.bankAccountId,
        saleAmount: item.saleAmount,
        assetAccountCode: item.assetAccountCode,
        counterpartAccountCode: item.counterpartAccountCode,
        proceedsAccountCode: item.proceedsAccountCode,
      }, userName, { skipMovementDocument: true });

      await this.addMovementDocumentItem(companyId, doc.id, {
        assetId: item.assetId,
        assetCode: asset.assetCode,
        assetName: asset.name,
        snapshot: preState,
        voucherId: result.movementRefs?.voucherId ?? null,
        financeRefs: result.movementRefs?.financeRefs ?? null,
      });
      results.push(result);
    }

    await this.auditService.log({
      companyId, userName: userName || 'Sistema',
      action: AuditAction.CREATE, resource: AuditResource.FIXED_ASSET,
      resourceId: String(doc.id), resourceName: doc.documentNumber,
      newValues: { movementType: 'disposal', detailType: data.disposalType, assets: results.length },
    });
    return { document: doc, results };
  }

  async createTransferDocument(companyId: number, data: CreateTransferDocumentDto, userName?: string) {
    const uniqueIds = [...new Set(data.assetIds)];
    const assets = await this.assetRepo.find({ where: { id: In(uniqueIds), companyId } });
    if (assets.length !== uniqueIds.length) {
      throw new BadRequestException('Uno o más activos no existen');
    }
    const disposed = assets.filter((a) => a.status === 'disposed');
    if (disposed.length > 0) {
      throw new BadRequestException(`El activo ${disposed[0].assetCode} ya fue dado de baja`);
    }
    const totalAmount = assets.reduce((s, a) => s + Number(a.acquisitionValue), 0);

    const doc = await this.createMovementDocumentHeader(companyId, {
      movementType: 'transfer',
      movementDate: data.transferDate,
      reason: data.reason,
      comment: data.comment ?? null,
      totalAmount,
    }, userName);

    const results: any[] = [];
    for (const asset of assets) {
      const preState = this.buildAssetSnapshot(asset);
      const result: any = await this.transferAsset(companyId, asset.id, {
        targetAreaId: data.targetAreaId,
        targetCostCenterId: data.targetCostCenterId,
        reason: data.reason,
        transferDate: data.transferDate,
      }, userName, { skipMovementDocument: true });

      await this.addMovementDocumentItem(companyId, doc.id, {
        assetId: asset.id,
        assetCode: asset.assetCode,
        assetName: asset.name,
        snapshot: preState,
        voucherId: result.movementRefs?.voucherId ?? null,
        financeRefs: null,
      });
      results.push(result);
    }

    await this.auditService.log({
      companyId, userName: userName || 'Sistema',
      action: AuditAction.CREATE, resource: AuditResource.FIXED_ASSET,
      resourceId: String(doc.id), resourceName: doc.documentNumber,
      newValues: { movementType: 'transfer', assets: results.length },
    });
    return { document: doc, results };
  }

  async findMovementDocuments(companyId: number, movementType?: string, status?: string) {
    const where: any = { companyId };
    if (movementType) where.movementType = movementType;
    if (status) where.status = status;
    const documents = await this.movementDocRepo.find({
      where,
      relations: ['items'],
      order: { createdAt: 'DESC' },
    });
    return { documents };
  }

  async findMovementDocument(companyId: number, id: number) {
    const document = await this.movementDocRepo.findOne({
      where: { id, companyId },
      relations: ['items'],
    });
    if (!document) {
      throw new NotFoundException(`Documento de movimiento #${id} no encontrado`);
    }
    return { document };
  }

  /**
   * Anulación con reversión completa: cancela los comprobantes, revierte
   * los efectos financieros (CxC, transacción bancaria, ajuste de CxP) y
   * restaura cada activo desde el snapshot guardado en el documento.
   */
  async annulMovementDocument(companyId: number, id: number, reason: string | undefined, userName?: string) {
    const document = await this.movementDocRepo.findOne({
      where: { id, companyId },
      relations: ['items'],
    });
    if (!document) throw new NotFoundException(`Documento de movimiento #${id} no encontrado`);
    if (document.status === 'annulled') {
      throw new BadRequestException(`El documento ${document.documentNumber} ya está anulado`);
    }
    if (!document.items?.length) {
      throw new BadRequestException('El documento no tiene activos asociados');
    }

    for (const item of document.items) {
      const asset = await this.assetRepo.findOneBy({ id: item.assetId, companyId });
      if (!asset) throw new NotFoundException(`Activo #${item.assetId} no encontrado`);
      if (document.movementType === 'disposal' && asset.status !== 'disposed') {
        throw new BadRequestException(
          `No se puede anular: el activo ${asset.assetCode} ya no está en estado de baja`,
        );
      }
      if (document.movementType === 'transfer' && asset.status !== 'transferred') {
        throw new BadRequestException(
          `No se puede anular: el activo ${asset.assetCode} ya no está en estado de traspasado`,
        );
      }
    }

    for (const item of document.items) {
      const refs = item.financeRefs || {};

      for (const rid of [refs.receivableId, refs.saleReceivableId, refs.devolutionReceivableId]) {
        if (rid) {
          try {
            await this.financeService.annulReceivable(companyId, rid);
          } catch (error) {
            this.logger.error(`Error anulando CxC ${rid}: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
      }
      if (refs.bankTransactionId) {
        try {
          await this.financeService.cancelBankTransaction(companyId, refs.bankTransactionId);
        } catch (error) {
          this.logger.error(`Error cancelando transacción bancaria ${refs.bankTransactionId}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      if (refs.payableRestore?.payableId) {
        try {
          await this.financeService.updatePayable(companyId, refs.payableRestore.payableId, {
            balanceAmount: refs.payableRestore.previousBalanceAmount,
            status: refs.payableRestore.previousStatus || 'pending',
          });
        } catch (error) {
          this.logger.error(`Error restaurando CxP ${refs.payableRestore.payableId}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      if (item.voucherId) {
        await this.voucherService.updateVoucherStatus(companyId, item.voucherId, 'cancelled');
      }

      const snap = item.snapshot || {};
      const asset = await this.assetRepo.findOneBy({ id: item.assetId, companyId });
      if (asset) {
        asset.status = snap.status ?? 'active';
        asset.currentValue = snap.currentValue ?? asset.currentValue;
        asset.accumulatedDepreciation = snap.accumulatedDepreciation ?? asset.accumulatedDepreciation;
        asset.areaId = snap.areaId ?? null;
        asset.costCenterId = snap.costCenterId ?? null;
        asset.responsiblePerson = snap.responsiblePerson ?? null;
        asset.employeeId = snap.employeeId ?? null;
        asset.disposalType = snap.disposalType ?? null;
        asset.disposalDate = snap.disposalDate ?? null;
        asset.disposalReason = snap.disposalReason ?? null;
        asset.investigationType = snap.investigationType ?? null;
        asset.investigationStatus = snap.investigationStatus ?? null;
        asset.investigationAmount = snap.investigationAmount ?? null;
        asset.investigationResolution = snap.investigationResolution ?? null;
        asset.investigationResolvedAt = snap.investigationResolvedAt ?? null;
        await this.assetRepo.save(asset);
        const invStatus =
          asset.status === 'disposed' ? 'disposed'
          : asset.status === 'transferred' ? 'transferred'
          : asset.status === 'fully_depreciated' ? 'fully_depreciated'
          : 'active';
        await this.upsertFixedAssetInventory(asset, invStatus as any);
      }
    }

    document.status = 'annulled';
    document.annulledAt = new Date();
    document.annulmentReason = reason || null;
    await this.movementDocRepo.save(document);

    await this.auditService.log({
      companyId,
      userName: userName || 'Sistema',
      action: AuditAction.UPDATE,
      resource: AuditResource.FIXED_ASSET,
      resourceId: String(document.id),
      resourceName: document.documentNumber,
      newValues: { status: 'annulled', reason },
    });

    return { annulled: true, documentNumber: document.documentNumber };
  }


  // ──────────────── MÉTODOS AUXILIARES ────────────────

  private getAcquisitionTypeLabel(type: string): string {
    const labels: Record<string, string> = {
      compra: 'Compra de AFT',
      donacion: 'Alta de AFT por donación',
      sobrante: 'Alta de AFT por sobrante',
      carga_inicial: 'Carga inicial de AFT',
    };
    return labels[type] || 'Alta de AFT';
  }

  private getStatusLabel(status: string): string {
    const labels: Record<string, string> = {
      active: 'Activo',
      disposed: 'Dado de baja',
      annulled: 'Anulado',
      fully_depreciated: 'Totalmente depreciado',
      transferred: 'Trasladado',
    };
    return labels[status] || status;
  }

  private getDisposalTypeLabel(type: string): string {
    const labels: Record<string, string> = {
      faltante: 'Baja de AFT por faltante',
      deterioro: 'Baja de AFT por deterioro',
      venta: 'Venta de AFT',
      devolucion_compra: 'Devolución de compra de AFT',
      obsolescencia: 'Baja de AFT por obsolescencia',
      rotura: 'Baja de AFT por rotura',
      donacion: 'Baja de AFT por donación entregada',
    };
    return labels[type] || 'Baja de AFT';
  }

  private async getCostCenterWithExpenseAccount(
    companyId: number,
    costCenterId: string,
  ): Promise<CostCenter | null> {
    return this.costCenterRepo.findOneBy({ id: costCenterId, companyId });
  }

    /**
   * Conciliación de saldos de activos fijos: para cada cuenta contable que
   * usa el módulo (cuentas de activo, depreciación acumulada 375 y
   * superávit de revalorización 613) compara el saldo del submayor de AFT
   * con el saldo del libro mayor. Misma lógica que los reportes de
   * Finanzas, Inventario y Nómina: saldo final por cuenta + includeDrafts.
   */
  async getBalanceCheckReport(companyId: number, includeDrafts = true) {
    const r2 = (n: number) => Math.round(n * 100) / 100;

    const defaultAssetAccount =
      (await this.accountMappingService.getAccountForMapping(
        companyId,
        MappingType.FIXED_ASSET_ACQUISITION,
      )) || '240';
    const accumulatedAccount =
      (await this.accountMappingService.getAccountForMapping(
        companyId,
        MappingType.FIXED_ASSET_ACCUMULATED_DEPRECIATION,
      )) || '375';
    const revaluationAccount =
      (await this.accountMappingService.getAccountForMapping(
        companyId,
        MappingType.FIXED_ASSET_REVALUATION,
      )) || '613';

    // Solo activos vigentes: la baja revierte el comprobante, así que el
    // activo dispuesto sale de ambos lados de la conciliación.
    const assets = await this.assetRepo.find({ where: { companyId } });
   const live = assets.filter((a) => !['disposed', 'annulled'].includes(a.status));

    interface Group {
      code: string;
      kind: string;
      aftRaw: number;
    }
    const groups = new Map<string, Group>();
    const add = (code: string, kind: string, aftRaw: number) => {
      const key = (code || '').trim();
      if (!key) return;
      const g = groups.get(key) || { code: key, kind, aftRaw: 0 };
      g.aftRaw = r2(g.aftRaw + aftRaw);
      groups.set(key, g);
    };

    // Cuentas de activo: cada activo puede usar su propia cuenta
    // (assetAccountCode) o la cuenta configurada por la empresa.
    const assetCodeOf = (a: FixedAsset) =>
      (a.assetAccountCode || '').trim() || defaultAssetAccount;
    for (const code of [...new Set(live.map(assetCodeOf))]) {
      const total = live
        .filter((a) => assetCodeOf(a) === code)
        .reduce((s, a) => s + Number(a.acquisitionValue || 0), 0);
      add(code, 'Activo fijo', total);
    }

    // Depreciación acumulada y superávit de revalorización son cuentas
    // acreedoras: se registran en negativo (convención débito−crédito) y el
    // signo por naturaleza las muestra positivas.
    add(
      accumulatedAccount,
      'Depreciación acumulada',
      -r2(live.reduce((s, a) => s + Number(a.accumulatedDepreciation || 0), 0)),
    );
    add(
      revaluationAccount,
      'Revalorización',
      -r2(live.reduce((s, a) => s + Number(a.revaluationSurplus || 0), 0)),
    );

    // ── Saldos contables: TODAS las partidas de la empresa ──
    const statusFilter = includeDrafts
      ? "v.status <> 'cancelled'"
      : "v.status = 'posted'";
    const voucherLines: { code: string; debit: number; credit: number }[] =
      await this.dataSource.query(
        `SELECT COALESCE(NULLIF(vl.subaccount_code, ''), vl.account_code) AS code,
                vl.debit, vl.credit
           FROM voucher_lines vl
           INNER JOIN vouchers v ON v.id = vl.voucher_id
          WHERE v.company_id = $1
            AND ${statusFilter}`,
        [companyId],
      );

    // Cada partida se imputa al grupo de cuenta más específico.
    const groupCodes = [...groups.keys()].sort((a, b) => b.length - a.length);
    const accByCode = new Map<string, number>();
    for (const l of voucherLines) {
      const code = String(l.code || '');
      const match = groupCodes.find(
        (c) => code === c || code.startsWith(`${c}-`),
      );
      if (match) {
        accByCode.set(
          match,
          (accByCode.get(match) || 0) +
            (Number(l.debit) || 0) -
            (Number(l.credit) || 0),
        );
      }
    }

    // Nombre y naturaleza del nomenclador para cada cuenta del reporte.
    const nameByCode = new Map<string, string>();
    const natureByCode = new Map<string, string>();
    const kindByCode = new Map<string, string>();
    for (const g of groups.values()) kindByCode.set(g.code, g.kind);
    if (groupCodes.length) {
      const accounts = await this.dataSource.getRepository(Account).find({
        where: { companyId, code: In(groupCodes) },
      });
      for (const a of accounts) {
        nameByCode.set(a.code, a.name);
        natureByCode.set(a.code, a.nature);
      }
    }

    const TYPE_ORDER = ['Activo fijo', 'Depreciación acumulada', 'Revalorización'];

    const result = [...groups.values()].map((g) => {
      const accounting = r2(accByCode.get(g.code) || 0);
      // Signo según la naturaleza: acreedora muestra positivo el saldo
      // acreedor; deudora el saldo deudor.
      const nature =
        natureByCode.get(g.code) ||
        natureByCode.get(g.code.split('-')[0]) ||
        'deudora';
      const s = nature === 'acreedora' ? -1 : 1;
      return {
        accountCode: g.code,
        description:
          nameByCode.get(g.code) || kindByCode.get(g.code) || g.code,
        kind: g.kind,
        aftBalance: r2(g.aftRaw * s),
        accountingBalance: r2(accounting * s),
        difference: r2((g.aftRaw - accounting) * s),
      };
    });

    result.sort(
      (a, b) =>
        TYPE_ORDER.indexOf(a.kind) - TYPE_ORDER.indexOf(b.kind) ||
        a.accountCode.localeCompare(b.accountCode),
    );
    return result.map(({ kind, ...row }) => row);
  }
}