import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { CurrencyRevaluation } from '../entities/currency-revaluation.entity';
import { CurrencyRevaluationItem } from '../entities/currency-revaluation-item.entity';
import { BankAccount } from '../entities/bank-account.entity';
import { BankTransaction } from '../entities/bank-transaction.entity';
import { AccountReceivable } from '../entities/account-receivable.entity';
import { AccountPayable } from '../entities/account-payable.entity';
import { Company } from '../entities/company.entity';
import { VoucherService } from '../accounting/voucher.service';
import { ExchangeRatesService } from '../exchange-rates/exchange-rates.service';
import { DocumentSequenceService } from '../common/sequence/document-sequence.service';

type RateSource = 'bcc_segmentoI' | 'bcc_segmentoII' | 'bcc_segmentoIII' | 'informal' | 'manual';

interface BalanceCandidate {
  itemType: 'bank' | 'receivable' | 'payable';
  itemId: string;
  accountCode: string | null;
  subaccountCode: string | null;
  description: string;
  foreignBalance: number;
  entityRate: number | null;
}

@Injectable()
export class CurrencyRevaluationService {
  private readonly logger = new Logger(CurrencyRevaluationService.name);

  constructor(
    @InjectRepository(CurrencyRevaluation)
    private readonly revalRepo: Repository<CurrencyRevaluation>,
    @InjectRepository(CurrencyRevaluationItem)
    private readonly itemRepo: Repository<CurrencyRevaluationItem>,
    @InjectRepository(BankAccount)
    private readonly bankRepo: Repository<BankAccount>,
    @InjectRepository(BankTransaction)
    private readonly bankTxRepo: Repository<BankTransaction>,
    @InjectRepository(AccountReceivable)
    private readonly arRepo: Repository<AccountReceivable>,
    @InjectRepository(AccountPayable)
    private readonly apRepo: Repository<AccountPayable>,
    private readonly dataSource: DataSource,
    private readonly voucherService: VoucherService,
    private readonly exchangeRatesService: ExchangeRatesService,
    private readonly sequenceService: DocumentSequenceService,
  ) {}

  // ─────────── Tasa de cierre ───────────

  private async resolveRate(opts?: { rateSource?: RateSource; rate?: number }) {
    const source = opts?.rateSource || 'bcc_segmentoIII';
    if (source === 'manual') {
      const rate = Number(opts?.rate);
      if (!(rate > 0)) throw new BadRequestException('Debe indicar la tasa manual');
      return { rate, source: 'manual', segment: null as string | null };
    }
    const rates = await this.exchangeRatesService.getUsdRates();
    const pick = (v: number | null, name: string) => {
      if (v === null || !(v > 0)) {
        throw new BadRequestException(`No se pudo obtener la tasa ${name} del BCC/elToque`);
      }
      return v;
    };
    switch (source) {
      case 'bcc_segmentoII':
        return { rate: pick(rates.segmentoII, 'Segmento II'), source, segment: 'segmentoII' };
      case 'bcc_segmentoIII':
        return { rate: pick(rates.segmentoIII, 'Segmento III'), source, segment: 'segmentoIII' };
      case 'informal':
        return { rate: pick(rates.informal, 'informal (elToque)'), source, segment: 'informal' };
          default:
        return { rate: pick(rates.segmentoIII, 'Segmento III'), source: 'bcc_segmentoIII', segment: 'segmentoIII' };
    }
  }

  // ─────────── Recolección de saldos USD ───────────

  private async collectUsdBalances(companyId: number): Promise<BalanceCandidate[]> {
    const out: BalanceCandidate[] = [];

    const banks = await this.bankRepo.find({
      where: { companyId, currency: 'USD', status: 'active' },
    });
    for (const b of banks) {
      const balance = Number(b.balance || 0);
      if (Math.abs(balance) < 0.005) continue;
      if (!b.accountingAccount) {
        this.logger.warn(`Cuenta bancaria ${b.accountNumber} sin cuenta contable — omitida`);
        continue;
      }
      // Tasa base: la del último movimiento en USD de la cuenta
      const lastTx = await this.bankTxRepo.findOne({
        where: { companyId, bankAccountId: b.id, currency: 'USD' },
        order: { transactionDate: 'DESC', createdAt: 'DESC' },
      });
      out.push({
        itemType: 'bank', itemId: b.id,
        accountCode: b.accountingAccount,
        subaccountCode: null,
        description: `Banco ${b.bankName} ${b.accountNumber} (${b.accountName})`,
        foreignBalance: balance,
        entityRate: lastTx ? Number(lastTx.exchangeRate) || null : null,
      });
    }

    const ars = await this.arRepo.find({
      where: { companyId, currency: 'USD', status: In(['pending', 'partial', 'overdue']) },
    });
    for (const ar of ars) {
      const balance = Number(ar.balanceAmount || 0);
      if (Math.abs(balance) < 0.005) continue;
            out.push({
        itemType: 'receivable', itemId: ar.id,
        accountCode: ar.thirdPartyType === 'worker' ? '334' : '135',
        subaccountCode: ar.receivableSubaccount || null,
        description: `CxC ${ar.arNumber} - ${ar.customerName}`,
        foreignBalance: balance,
        entityRate: Number(ar.exchangeRate) || null,
      });
    }

    const aps = await this.apRepo.find({
      where: { companyId, currency: 'USD', status: In(['pending', 'partial', 'overdue']) },
    });
    for (const ap of aps) {
      const balance = Number(ap.balanceAmount || 0);
      if (Math.abs(balance) < 0.005) continue;
          out.push({
        itemType: 'payable', itemId: ap.id,
        accountCode: ap.accountCode || '410',
        subaccountCode: ap.counterpartSubaccount || null,
        description: `CxP ${ap.apNumber || ap.invoiceNumber || ap.id} - ${ap.supplierName || ''}`,
        foreignBalance: balance,
        entityRate: Number(ap.exchangeRate) || null,
      });
    }

    return out;
  }

  /** Tasa base: la última revaluación del mismo saldo, o la tasa registrada en la entidad. */
  private async resolveBaseRate(item: BalanceCandidate): Promise<number | null> {
    const last = await this.itemRepo
      .createQueryBuilder('i')
      .innerJoin(CurrencyRevaluation, 'r', 'r.id = i.revaluation_id')
      .where('i.item_type = :t AND i.item_id = :id', { t: item.itemType, id: item.itemId })
      .andWhere('r.status = :st', { st: 'active' })
      .orderBy('r.revaluation_date', 'DESC')
      .addOrderBy('i.id', 'DESC')
      .getOne();
    if (last) return Number(last.newRate);
    return item.entityRate && item.entityRate > 0 ? item.entityRate : null;
  }

  // ─────────── Ejecución ───────────

  async runRevaluation(
    companyId: number,
    opts?: { rateSource?: RateSource; rate?: number; date?: string; userName?: string },
  ) {
    const { rate, source, segment } = await this.resolveRate(opts);
    const revaluationDate = opts?.date || new Date().toISOString().split('T')[0];

    const balances = await this.collectUsdBalances(companyId);
    if (!balances.length) {
      throw new BadRequestException('No hay saldos en USD pendientes de revaluar');
    }

    const r2 = (n: number) => Math.round(n * 100) / 100;
    const lines: any[] = [];
    const lineKey = new Map<string, any>();
    const itemsData: any[] = [];
    let totalGain = 0;
    let totalLoss = 0;

    const pushLine = (
      accountCode: string,
      debit: number,
      credit: number,
      description: string,
      subaccountCode: string | null = null,
    ) => {
      const key = `${accountCode}|${subaccountCode || ''}|${debit > 0 ? 'd' : 'c'}`;
      const existing = lineKey.get(key);
      if (existing) {
        if (debit > 0) existing.debit = r2(existing.debit + debit);
        else existing.credit = r2(existing.credit + credit);
        return;
      }
      const line = {
        accountCode,
        ...(subaccountCode ? { subaccountCode } : {}),
        debit: r2(debit), credit: r2(credit),
        description, areaId: null, costCenterId: null,
      };
      lines.push(line);
      lineKey.set(key, line);
    };

    for (const b of balances) {
      const baseRate = await this.resolveBaseRate(b);
      if (baseRate === null) {
        this.logger.warn(`Saldo ${b.description} sin tasa base — se omite`);
        continue;
      }
      const diff = r2(b.foreignBalance * (rate - baseRate));
      itemsData.push({
        itemType: b.itemType, itemId: b.itemId,
        accountCode: b.accountCode, subaccountCode: b.subaccountCode,
        description: b.description,
        currency: 'USD', foreignBalance: b.foreignBalance,
        baseRate, newRate: rate, differenceCup: diff,
      });

      if (Math.abs(diff) < 0.01) continue;

      const isLiability = b.itemType === 'payable';
      const account = b.accountCode!;
      const gainLossAccount = '698';
      // Activo (banco/CxC): sube la tasa → ganancia (Dr cuenta / Cr 698).
      // Pasivo (CxP): sube la tasa → pérdida (Dr 698 / Cr cuenta).
      if (!isLiability) {
        if (diff > 0) {
          pushLine(account, diff, 0, `Revalorización ${b.description}`, b.subaccountCode);   // ← agregar
          pushLine(gainLossAccount, 0, diff, `Ganancia no realizada ${b.description}`);
          totalGain = r2(totalGain + diff);
        } else {
          pushLine(gainLossAccount, Math.abs(diff), 0, `Pérdida no realizada ${b.description}`);
          pushLine(account, 0, Math.abs(diff), `Revalorización ${b.description}`, b.subaccountCode);  // ← agregar
          totalLoss = r2(totalLoss + Math.abs(diff));
        }
      } else {
        if (diff > 0) {
          pushLine(gainLossAccount, diff, 0, `Pérdida no realizada ${b.description}`);
          pushLine(account, 0, diff, `Revalorización ${b.description}`, b.subaccountCode);   // ← agregar
          totalLoss = r2(totalLoss + diff);
        } else {
          pushLine(account, Math.abs(diff), 0, `Revalorización ${b.description}`, b.subaccountCode);  // ← agregar
          pushLine(gainLossAccount, 0, Math.abs(diff), `Ganancia no realizada ${b.description}`);
          totalGain = r2(totalGain + Math.abs(diff));
        }
      }
    }

    if (!lines.length) {
      throw new BadRequestException(
        'La tasa de cierre es igual a la tasa base de todos los saldos — no hay diferencia que registrar',
      );
    }

    const docNumber = await this.sequenceService.nextFormatted(
      companyId, 'currency-revaluation', 'REV',
    );

    const voucher = await this.voucherService.createVoucherFromModule(
      companyId,
      'finance',
      docNumber,
      {
        date: revaluationDate,
        description: `Revaluación de moneda USD a tasa ${rate} (${source}) - ${docNumber}`,
        type: 'otro',
        reference: docNumber,
        createdBy: opts?.userName || 'Sistema',
        lines,
      },
    );

    const doc = await this.revalRepo.save(this.revalRepo.create({
      companyId,
      documentNumber: docNumber,
      revaluationDate,
      rateSource: source,
      rateUsed: rate,
      rateSegment: segment,
      totalGain,
      totalLoss,
      voucherId: (voucher as any)?.id ?? null,
      status: 'active',
      createdBy: opts?.userName || 'Sistema',
    }));

    for (const it of itemsData) {
      await this.itemRepo.save(this.itemRepo.create({ ...it, revaluationId: doc.id }));
    }

    this.logger.log(`Revaluación ${docNumber} generada: ganancia ${totalGain}, pérdida ${totalLoss}`);
    return { document: doc, items: itemsData, voucherId: doc.voucherId };
  }

  // ─────────── Consulta y anulación ───────────

  async findAll(companyId: number, status?: string) {
    const where: any = { companyId };
    if (status) where.status = status;
    const documents = await this.revalRepo.find({
      where,
      relations: ['items'],
      order: { createdAt: 'DESC' },
    });
    return { documents };
  }

  async findOne(companyId: number, id: number) {
    const document = await this.revalRepo.findOne({
      where: { id, companyId },
      relations: ['items'],
      order: { items: { id: 'ASC' } } as any,
    });
    if (!document) throw new NotFoundException(`Revaluación #${id} no encontrada`);
    return { document };
  }

  async annul(companyId: number, id: number, reason: string | undefined, userName?: string) {
    const document = await this.revalRepo.findOne({
      where: { id, companyId },
      relations: ['items'],
    });
    if (!document) throw new NotFoundException(`Revaluación #${id} no encontrada`);
    if (document.status === 'annulled') {
      throw new BadRequestException(`La revaluación ${document.documentNumber} ya está anulada`);
    }

    if (document.voucherId) {
      await this.voucherService.updateVoucherStatus(companyId, document.voucherId, 'cancelled');
    }

    document.status = 'annulled';
    document.annulledAt = new Date();
    document.annulmentReason = reason || null;
    await this.revalRepo.save(document);

    this.logger.log(`Revaluación ${document.documentNumber} anulada`);
    return { annulled: true, documentNumber: document.documentNumber };
  }

  // ─────────── Automatización mensual ───────────

  /** Último día de cada mes: revalúa todas las empresas con la tasa Segmento I del BCC. */
  @Cron(CronExpression.EVERY_DAY_AT_11PM)
  async monthlyRevaluation(): Promise<void> {
    const now = new Date();
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    if (now.getDate() !== lastDay) return;

    const companies = await this.dataSource.getRepository(Company).find();
    for (const company of companies) {
      try {
        await this.runRevaluation(company.id, { rateSource: 'bcc_segmentoIII' });
        this.logger.log(`Revaluación mensual ejecutada para empresa ${company.id}`);
      } catch (error) {
        this.logger.error(
          `Revaluación mensual falló para empresa ${company.id}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
}