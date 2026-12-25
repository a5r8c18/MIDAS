import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Not, Repository } from 'typeorm';
import { Invoice } from '../entities/invoice.entity';
import { AccountReceivable } from '../entities/account-receivable.entity';
import { AccountPayable } from '../entities/account-payable.entity';
import { BankAccount } from '../entities/bank-account.entity';
import { BankTransaction } from '../entities/bank-transaction.entity';
import { Payment } from '../entities/payment.entity';
import { PaymentAllocation } from '../entities/payment-allocation.entity';
import { CashRegister } from '../entities/cash-register.entity';
import { CashMovement } from '../entities/cash-movement.entity';
import { BankReconciliation } from '../entities/bank-reconciliation.entity';
import { Customer } from '../entities/customer.entity';
import { CounterpartConcept } from '../entities/counterpart-concept.entity';
import { Account } from '../entities/account.entity';
import { VoucherService } from '../accounting/voucher.service';
import { AccountMappingService } from '../accounting/account-mapping.service';
import { MappingType } from '../entities/account-mapping.entity';
import { DocumentSequenceService } from '../common/sequence/document-sequence.service';
import { CashRegisterAuthorization } from '../entities/cash-register-authorization.entity';

/**
 * Campos que el cliente puede escribir en cada recurso. Todo lo demás
 * (saldos, estados, numeradores, companyId, vínculos de origen) lo calcula
 * el backend — jamás se acepta del body.
 */
const RECEIVABLE_THIRD_PARTY_TYPES = ['customer', 'worker'] as const;
type ReceivableThirdPartyType = typeof RECEIVABLE_THIRD_PARTY_TYPES[number];

const PAYABLE_THIRD_PARTY_TYPES = ['supplier', 'worker'] as const;
type PayableThirdPartyType = typeof PAYABLE_THIRD_PARTY_TYPES[number];

const RECEIVABLE_FIELDS = [
  'invoiceId',
  'invoiceNumber', 'customerName', 'customerId', 'customerAddress',
  'customerPhone', 'customerEmail', 'customerNit', 'originalAmount',
  'dueDate', 'priority', 'creditLimit', 'availableCredit',
    'collectionNotes', 'disputeReason', 'disputeDate',
  // Solo CxC manual: tercero (cliente/trabajador) y cuenta de contrapartida.
  'thirdPartyType', 'counterpartAccount', 'counterpartSubaccount', 'receivableSubaccount',
  'currency', 'exchangeRate', 'createdBy',
] as const;

const PAYABLE_FIELDS = [
  'purchaseId', 'purchaseNumber', 'supplierId', 'supplierName', 'supplierNit',
  'supplierAddress', 'supplierPhone', 'supplierEmail', 'invoiceNumber',
  'invoiceDate', 'originalAmount', 'dueDate', 'accountCode',
  // Tipo de tercero y subcuenta de la cuenta por pagar (solo CxP manual).
  'thirdPartyType', 'counterpartSubaccount',
  // Cuenta de contrapartida (origen del gasto/activo) — solo CxP manual.
  'counterpartAccount',
  // Clasificador de gasto y centro de costo (solo aplican a cuentas de gasto).
  'subelement', 'costCenterId',
  'priority',
  'paymentTerms', 'earlyPaymentDiscount', 'latePaymentPenalty', 'paymentNotes',
  'disputeReason', 'disputeDate', 'currency', 'exchangeRate', 'notes',
  'createdBy',
] as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAYABLE_UPDATE_FIELDS = PAYABLE_FIELDS.filter(
  (f) => f !== 'purchaseId' && f !== 'purchaseNumber' && f !== 'createdBy',
);

const BANK_ACCOUNT_FIELDS = [
  'accountNumber', 'accountName', 'bankName', 'bankCode', 'accountType',
  'fondo', 'accountingAccount',
  'currency', 'balance', 'overdraftLimit', 'creditLimit', 'interestRate',
  'openingDate', 'holderName', 'holderDocument', 'contactPhone',
  'contactEmail', 'branchName', 'branchAddress', 'isDefault', 'notes',
] as const;

const BANK_ACCOUNT_UPDATE_FIELDS = [
  'accountNumber', 'accountName', 'bankName', 'bankCode', 'accountType',
  'fondo', 'accountingAccount',
  'currency', 'overdraftLimit', 'creditLimit', 'interestRate', 'openingDate',
  'closingDate', 'status', 'isDefault', 'holderName', 'holderDocument',
  'contactPhone', 'contactEmail', 'branchName', 'branchAddress', 'notes',
] as const;

const BANK_TRANSACTION_FIELDS = [
  'transactionNumber', 'transactionDate', 'transactionType', 'amount',
  'currency', 'exchangeRate', 'description', 'referenceNumber',
  'counterpartyName', 'counterpartyAccount', 'category', 'transactionCode', 'notes',
  'cashRegisterId',
] as const;

const PAYMENT_FIELDS = [
  'paymentDate', 'paymentType', 'paymentMethod', 'amount', 'currency',
  'exchangeRate', 'description', 'referenceNumber', 'checkNumber',
  'checkDate', 'bankName', 'bankAccountId', 'authorizationCode',
  'cardLastFour', 'paidBy', 'receivedBy', 'notes', 'accountReceivableId',
  'accountPayableId', 'performedBy',
] as const;

const CASH_REGISTER_FIELDS = [
  'registerName', 'responsibleName', 'responsibleId', 'location', 'currency',
  'maxRetentionLimit', 'isDefault', 'notes', 'fondo', 'accountingAccount',
  'exchangeRate', 'openingDate', 'cashBalanceCup', 'bookOpeningBalance', 'bookBalance',
  'authorizedAmount', 'bankAccountId', 'authorizationReference',
] as const;

/** La moneda y el saldo de caja definen la apertura; no se cambian después. */
const CASH_REGISTER_UPDATE_FIELDS = CASH_REGISTER_FIELDS.filter(
  (f) => !['currency', 'cashBalanceCup', 'openingDate', 'authorizedAmount', 'bankAccountId', 'authorizationReference'].includes(f),
);

const CASH_FUND_TYPES = ['apertura'];
const CASH_CURRENCIES = ['CUP', 'USD'];

/** Campos de documento de los comprobantes de caja (Recibo de ingreso, Otros cobros, Liquidación de cobro). */
const CASH_RECEIPT_FIELDS = [
  'exchangeRate', 'receiptNumber', 'deliveredBy', 'issueDate', 'receivedBy',
  'performedBy', 'counterpartAccount', 'counterpartSubaccount',
] as const;

/** Comprobantes de caja con asiento propio (débito a la caja, crédito a la contrapartida). */
const CASH_OWN_VOUCHER_TYPES = new Set(['recibo_ingreso', 'otros_cobros', 'otros_pagos']);

type CashDocumentKind = 'recibo_ingreso' | 'otros_cobros' | 'otros_pagos' | 'liquidacion_cobro' | 'liquidacion_pago';

/** Liquidaciones de documentos desde Caja (su asiento es el del pago). */
const CASH_SETTLEMENT_TYPES = new Set(['liquidacion_cobro', 'liquidacion_pago']);

/** Serie (prefijo) del Nro. de documento automático de cada comprobante de caja. */
const CASH_DOCUMENT_PREFIX: Record<string, string> = {
  recibo_ingreso: 'RI',
  liquidacion_cobro: 'LC',
  otros_cobros: 'OC',
  otros_pagos: 'OP',
  liquidacion_pago: 'LP',
  transferencia_fondos: 'TF',
};

/** Código del comprobante que usa cuenta contable en vez de concepto. */
const OPENING_ENTRY_CODE = 'Carga Inicial';

/** Concepto de contrapartida: Ingresos por Pago en Línea (ingreso bruto - comisión = neto al banco). */
const ONLINE_PAYMENT_CONCEPT = '19';

/** Cuenta fija del concepto 19 (Pago en Línea): el usuario elige su subcuenta. */
const ONLINE_PAYMENT_INCOME_ACCOUNT = '900';
const ONLINE_PAYMENT_FEE_ACCOUNT = '835';

/** Subcuenta de la 835 para la comisión bancaria cuando no se elige otra. */
const ONLINE_PAYMENT_DEFAULT_FEE_SUBACCOUNT = '835-0010';

/** Conceptos que piden una cuenta de ingreso del nomenclador: 19 (con comisión), 22, 23 y 33 (sin comisión). */
const INCOME_ACCOUNT_CONCEPTS = new Set([ONLINE_PAYMENT_CONCEPT, '22', '23', '33']);

/**
 * Cuentas de ingreso FIJAS del nomenclador: el usuario solo elige la
 * subcuenta. Si un concepto no está aquí, se usa `DEFAULT_INCOME_ACCOUNT`
 * (cuenta propuesta pero modificable) o se pide la cuenta al usuario.
 *
 *   19 → 900 (Ingresos por Pago en Línea, con comisión 835)
 *   33 → 920 (Ingresos financieros)
 */
const FIXED_INCOME_ACCOUNT: Record<string, string> = {
  [ONLINE_PAYMENT_CONCEPT]: ONLINE_PAYMENT_INCOME_ACCOUNT, // '900'
  '33': '920',
};

/** Cuenta de ingreso por defecto de cada concepto sin cuenta fija (22 Ingresos de comedores → 950). */
const DEFAULT_INCOME_ACCOUNT: Record<string, string> = { '22': '950' };

/** Concepto 38: transferencias entre cuentas bancarias propias. */
const BANK_TRANSFER_CONCEPT = '38';
/** 26 Cobros anticipados (acredita la contrapartida, p. ej. 430) y 27 Pagos anticipados (la debita). */
const ADVANCE_CONCEPTS = new Set(['26', '27']);

/**
 * Conceptos que exigen el cliente/proveedor: liquidaciones de CxC/CxP (20/21)
 * y anticipos (26/27), cuyo tercero vincula el movimiento con la obligación.
 */
const THIRD_PARTY_REQUIRED_CONCEPTS = new Set(['20', '21', '26', '27']);

/**
 * Concepto 36 (Liquidaciones de nóminas): el banco paga la nómina más la
 * comisión que cobra aparte. El comprobante debita la 455 (Nóminas por
 * Pagar, o el mapping PAYROLL_PAYMENT) por el neto y la 835 por la comisión.
 */
const PAYROLL_SETTLEMENT_CONCEPT = '36';
const EXPENSE_FEE_ACCOUNT = '835';
const PAYROLL_PAYABLE_FALLBACK = '455';
const EXPENSE_FEE_CONCEPTS = new Set([PAYROLL_SETTLEMENT_CONCEPT]);

/**
 * Concepto 30 (Intereses y Comisiones Bancarias): el banco carga su comisión
 * dentro del mismo egreso, por lo que el comprobante debita la 835-0010
 * (Gastos por comisiones bancarias) y acredita la cuenta del banco.
 */
const BANK_CHARGE_CONCEPT = '30';
const BANK_CHARGE_ACCOUNT = '835-0010';
const BANK_CHARGE_FALLBACK_ACCOUNT = '835';
const BANK_CHARGE_CONCEPTS = new Set([BANK_CHARGE_CONCEPT]);

/**
 * Concepto 35 (Creación de fondo pagos menores): el banco financia el fondo
 * de caja; el asiento debita la cuenta del fondo y en Caja entra como
 * "Otros cobros".
 */
const PETTY_FUND_CONCEPT = '35';
/** 35 Fondeo del fondo y 37 Reembolso del fondo fijo: mismo efecto (banco → fondo). */
const PETTY_FUND_CONCEPTS = new Set([PETTY_FUND_CONCEPT, '37', '40']);

 /** Concepto bancario que usa cada tipo de recibo de fondo (banco → fondo). */
const FUND_RECEIPT_CONCEPT: Record<'apertura' | 'reposición', string> = {
  apertura: PETTY_FUND_CONCEPT,   // 35
  reposición: '37',
};
/**
 * Concepto 94 (Anticipo de dietas): el banco paga las dietas del trabajador;
 * el asiento debita una subcuenta de la 161 (Anticipos a Justificar) que el
 * usuario elige y acredita la cuenta contable del banco.
 */
const DIET_ADVANCE_CONCEPT = '94';
const DIET_ADVANCE_ACCOUNT = '161';
const DIET_ADVANCE_CONCEPTS = new Set([DIET_ADVANCE_CONCEPT]);

/**
 * Conceptos de ingreso que no se registran en Banco: 28 (los cobros
 * anticipados se liquidan desde su vista) y 80/81 (efectivo, va por Caja).
 */
const BANK_INCOME_EXCLUDED_CONCEPTS = new Set(['28', '80', '81']);

/** Conceptos de caja que no se registran en Banco ni como ingreso ni como egreso. */
const BANK_EXCLUDED_CONCEPTS = new Set(['29', '34', '98', '100']);

/** Conceptos disponibles en Caja - Ingreso. */
export const CASH_INCOME_CONCEPTS = ['24', '80', '81'];

/** Concepto del comprobante Banco - Ingreso que genera un depósito desde Caja. */
const CASH_DEPOSIT_CONCEPT = '24';

/** Tipos de comprobante de caja que el usuario puede registrar, por sentido. */
export const CASH_DOCUMENT_TYPES: Record<'income' | 'expense', Record<string, string>> = {
  income: {
    carga_inicial: 'Carga inicial',
    recibo_ingreso: 'Recibo de ingresos',
    liquidacion_cobro: 'Liquidación de documentos de cobro',
    otros_cobros: 'Otros cobros',
  },
  expense: {
    liquidacion_pago: 'Liquidación de documento de pago',
    deposito_cuenta: 'Modelo de depósito en cuenta',
    modelo_dieta: 'Modelo de dieta',
    otros_pagos: 'Otros pagos',
  },
};

/** Valores válidos de `source_module` en comprobantes bancarios. */
const BANK_TX_SOURCE_MODULES = new Set<string>([
  'manual',
  'payment',
  'payroll',
  'fixed-assets',
  'transfer',
  'reversal',
  'cash',
  'finance',
]);

/**
 * Datos internos del asiento de un pago (nunca vienen del body): cuenta de
 * efectivo de la caja, contrapartida con subcuenta y tasa para pasar a CUP.
 */
interface PaymentVoucherExtras {
  cashAccountCode?: string;
  counterpartAccount?: string;
  counterpartSubaccount?: string;
  counterpartSubaccountName?: string;
  voucherRate?: number;
  /** Una línea de contrapartida por obligación (multi-liquidación). */
  counterpartAllocations?: {
    accountCode?: string;
    subaccountCode?: string | null;
    subaccountName?: string | null;
    amount: number;
    reference?: string | null;
  }[];
}

/** Devuelve solo las propiedades permitidas presentes en `data`. */
function pick(data: any, fields: readonly string[]): Record<string, any> {
  const out: Record<string, any> = {};
  for (const field of fields) {
    if (data?.[field] !== undefined) out[field] = data[field];
  }
  return out;
}

@Injectable()
export class FinanceService {
  private readonly logger = new Logger(FinanceService.name);

  constructor(
    @InjectRepository(AccountReceivable)
    private readonly arRepo: Repository<AccountReceivable>,
    @InjectRepository(AccountPayable)
    private readonly apRepo: Repository<AccountPayable>,
    @InjectRepository(BankAccount)
    private readonly bankRepo: Repository<BankAccount>,
    @InjectRepository(BankTransaction)
    private readonly txRepo: Repository<BankTransaction>,
    @InjectRepository(Payment)
    private readonly paymentRepo: Repository<Payment>,
    @InjectRepository(CashRegister)
    private readonly cashRegisterRepo: Repository<CashRegister>,
    @InjectRepository(CashMovement)
    private readonly cashMovementRepo: Repository<CashMovement>,
    @InjectRepository(BankReconciliation)
    private readonly reconciliationRepo: Repository<BankReconciliation>,
    @InjectRepository(Customer)
    private readonly customerRepo: Repository<Customer>,
    @InjectRepository(Invoice)
    private readonly invoiceRepo: Repository<Invoice>,
    @InjectRepository(CounterpartConcept)
    private readonly counterpartConceptRepo: Repository<CounterpartConcept>,
    private readonly voucherService: VoucherService,
    private readonly accountMappingService: AccountMappingService,
    private readonly sequenceService: DocumentSequenceService,
    private readonly entityManager: EntityManager,
    private readonly dataSource: DataSource,
  ) {}

  // ════════════════════════════════════════════════════════
  // ── ANTIGÜEDAD DE SALDOS ──
  // ════════════════════════════════════════════════════════

  private static agingCategoryFor(
    days: number,
  ): 'current' | '1-30' | '31-60' | '61-90' | '91-120' | 'over-120' {
    if (days <= 0) return 'current';
    if (days <= 30) return '1-30';
    if (days <= 60) return '31-60';
    if (days <= 90) return '61-90';
    if (days <= 120) return '91-120';
    return 'over-120';
  }

  async recalculateAging(companyId?: number) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dayMs = 24 * 60 * 60 * 1000;

    let updated = 0;

    for (const repo of [this.arRepo, this.apRepo] as Array<
      Repository<AccountReceivable | AccountPayable>
    >) {
      const where: any = { };
      if (companyId) where.companyId = companyId;
      const records = await repo.find({ where });

      for (const record of records as Array<AccountReceivable | AccountPayable>) {
        if (['paid', 'written_off'].includes(record.status)) continue;
        if (Number(record.balanceAmount) <= 0) continue;
        if (!record.dueDate) continue;

        const due = new Date(record.dueDate);
        due.setHours(0, 0, 0, 0);
        const days = Math.floor((today.getTime() - due.getTime()) / dayMs);
        const agingDays = days > 0 ? days : 0;
        const agingCategory = FinanceService.agingCategoryFor(days);
        const status =
          days > 0 && record.status === 'pending' ? 'overdue' : record.status;

        if (
          record.agingDays !== agingDays ||
          record.agingCategory !== agingCategory ||
          record.status !== status
        ) {
          record.agingDays = agingDays;
          record.agingCategory = agingCategory as any;
          record.status = status as any;
          await repo.save(record as any);
          updated++;
        }
      }
    }

    this.logger.log(`Antigüedad de saldos recalculada: ${updated} documento(s)`);
    return { updated };
  }

  // ══════════════════════════════════════════════════════════
  // ── CUENTAS POR COBRAR (CxC) ──
  // ══════════════════════════════════════════════════════════

  async findAllReceivables(companyId: number, filters?: any) {
    const qb = this.arRepo
      .createQueryBuilder('ar')
      .where('ar.company_id = :companyId', { companyId })
      .leftJoinAndSelect('ar.payments', 'payments')
      .orderBy('ar.created_at', 'DESC')
      .addOrderBy('ar.ar_number', 'DESC');

    if (filters?.status) qb.andWhere('ar.status = :status', { status: filters.status });
    if (filters?.customerName) qb.andWhere('ar.customer_name ILIKE :name', { name: `%${filters.customerName}%` });
    if (filters?.agingCategory) qb.andWhere('ar.aging_category = :aging', { aging: filters.agingCategory });

    return qb.getMany();
  }

  async findOneReceivable(companyId: number, id: string) {
    const ar = await this.arRepo.findOne({
      where: { id, companyId },
      relations: ['payments', 'invoice'],
    });
    if (!ar) throw new NotFoundException(`CxC ${id} no encontrada`);

    const vouchers = await this.voucherService.findVouchersBySourceDocumentId(
      companyId,
      `AR-${ar.id}`,
      'finance',
    );

    return {
      ...ar,
      vouchers: vouchers.sort((a, b) => (a.createdAt > b.createdAt ? 1 : -1)),
    };
  }

    async createReceivable(companyId: number, data: any) {
    const arNumber = await this.sequenceService.nextFormatted(
      companyId, 'account-receivable-manual', 'CXC',
    );
    const fields = pick(data, RECEIVABLE_FIELDS);
    const isManual = !fields.invoiceId;

    let thirdPartyType: ReceivableThirdPartyType | undefined;
    let counterpartAccount: string | undefined;
    let counterpartSubaccount: string | null = null;
    let counterpartSubaccountName: string | null = null;

    // CAMBIAR A — solo si el campo viene (UI manual); si no, flujo de sistema:
    if (isManual && String(fields.thirdPartyType ?? '').trim()) {
      thirdPartyType = String(fields.thirdPartyType).trim() as ReceivableThirdPartyType;
      if (!RECEIVABLE_THIRD_PARTY_TYPES.includes(thirdPartyType)) {
        throw new BadRequestException(
          'Debe indicar si la CxC es de un cliente o de un trabajador',
        );
      }

      counterpartAccount = String(fields.counterpartAccount ?? '').trim();
      if (!counterpartAccount) {
        throw new BadRequestException('Seleccione la cuenta de contrapartida');
      }

      const accountRepo = this.dataSource.getRepository(Account);
      const counterpart = await accountRepo.findOneBy({ companyId, code: counterpartAccount });
      if (!counterpart) {
        throw new BadRequestException(
          `La cuenta contable ${counterpartAccount} no existe en el nomenclador de la empresa`,
        );
      }

      if (String(fields.counterpartSubaccount ?? '').trim()) {
        counterpartSubaccount = String(fields.counterpartSubaccount).trim();
        const sub = await accountRepo.findOneBy({ companyId, code: counterpartSubaccount });
        if (!sub || sub.parentCode !== counterpartAccount) {
          throw new BadRequestException(
            `La subcuenta ${counterpartSubaccount} no existe o no pertenece a la ${counterpartAccount}`,
          );
        }
        counterpartSubaccountName = sub.name;
      }
    }

    if (!String(fields.customerName ?? '').trim()) {
      throw new BadRequestException(
        thirdPartyType === 'worker' ? 'El trabajador es obligatorio' : 'El cliente es obligatorio',
      );
    }
    if (!(Number(fields.originalAmount) > 0)) {
      throw new BadRequestException('El monto debe ser mayor que cero');
    }

      const arCurrency = String(fields.currency || 'CUP').toUpperCase();
    const arRate = arCurrency === 'USD' ? Number(fields.exchangeRate) || 0 : 1;
    if (!['CUP', 'USD'].includes(arCurrency)) {
      throw new BadRequestException('Moneda no soportada: use CUP o USD');
    }
    if (arCurrency === 'USD' && !(arRate > 1)) {
      throw new BadRequestException('La tasa de cambio es obligatoria para CxC en USD');
    }
    const cupAmount = arCurrency === 'USD'
      ? Math.round(Number(fields.originalAmount) * arRate * 100) / 100
      : Number(fields.originalAmount);  

    const ar = this.arRepo.create({
      ...fields,
      ...(thirdPartyType ? { thirdPartyType } : {}),
      ...(counterpartAccount ? { counterpartAccount } : {}),
      ...(counterpartSubaccount ? { counterpartSubaccount } : {}),
      invoiceNumber: fields.invoiceNumber || '',
      collectionNotes: fields.collectionNotes ?? data.description ?? null,
      companyId,
      arNumber,
      balanceAmount: fields.originalAmount,
    });
    const saved = await this.arRepo.save(ar);

        // CxC manual: reconocimiento contable (135 al debe, contrapartida al haber).
    if (isManual && counterpartAccount) {
      const amount = Number(fields.originalAmount);
      const reference = fields.customerNit || fields.customerId || fields.customerName;
      
       // CxC manual: el padre de la cuenta por cobrar depende del tercero:
      // cliente → 135 (CxC a corto plazo), trabajador → 334 (CxC diversas).
      const receivableParent = thirdPartyType === 'worker' ? '334' : '135';

      let receivableSubaccountName: string | null = null;
      const receivableSubaccount = String(fields.receivableSubaccount ?? '').trim();
      if (receivableSubaccount) {
        const sub = await this.dataSource.getRepository(Account).findOneBy({ 
          companyId, 
          code: receivableSubaccount 
        });
        if (sub && sub.parentCode === receivableParent) {
          receivableSubaccountName = sub.name;
        }
      }

      await this.voucherService.createVoucherFromModule(
        companyId,
        'finance',
        `AR-${saved.id}`,
        {
          date: new Date().toISOString().split('T')[0],
          description: `CxC ${saved.arNumber} - ${fields.customerName}`,
          type: 'otro',
          reference: saved.arNumber,
          createdBy: fields.createdBy || 'Sistema',
          lines: [
            {
              accountCode: receivableParent,   // antes: '135'
              ...(receivableSubaccount ? { 
                subaccountCode: receivableSubaccount, 
                subaccountName: receivableSubaccountName 
              } : {}),
              debit: cupAmount,
              credit: 0,
              description: `Cuenta por cobrar ${saved.arNumber}`,
              reference,
            },
            {
              accountCode: counterpartAccount,
              ...(counterpartSubaccount
                ? { subaccountCode: counterpartSubaccount, subaccountName: counterpartSubaccountName }
                : {}),
              debit: 0,
              credit: cupAmount,
              description: `Contrapartida CxC ${saved.arNumber}`,
            },
          ],
        },
      );

        // Si la contrapartida está vinculada a una cuenta bancaria, registrar el
      // egreso en sus operaciones (el haber de la CxC es salida de dinero).
      const bankCandidates = [
        counterpartSubaccount,
        counterpartAccount,
        counterpartSubaccount?.split('-')[0],
      ].filter(Boolean) as string[];
 
      const linkedBank = bankCandidates.length
        ? await this.bankRepo
            .createQueryBuilder('ba')
            .where('ba.companyId = :companyId', { companyId })
            .andWhere('ba.accountingAccount IN (:...bankCandidates)', { bankCandidates })
            .getOne()
        : null;
 
      if (linkedBank) {
        const txNumber = await this.sequenceService.nextFormatted(
          companyId, 'bank-transaction', 'TXB',
        );
        const txRepo = this.dataSource.getRepository(BankTransaction);
        await txRepo.save(
          txRepo.create({
            transactionNumber: txNumber,
            transactionDate: new Date().toISOString().split('T')[0],
            transactionType: 'debit',
            amount,
            currency: arCurrency,
            exchangeRate: arRate,
            description: `CxC ${saved.arNumber} - ${fields.customerName}`,
            referenceNumber: saved.arNumber,
            counterpartyName: fields.customerName,
            counterpartyAccount: counterpartSubaccount || counterpartAccount,
            bankAccountId: linkedBank.id,
            companyId,
            sourceModule: 'finance',
          }),
        );
        await this.applyBankBalanceDelta(companyId, linkedBank.id, -amount);
      }
    }

    return saved;
  }

    async updateReceivable(companyId: number, id: string, data: any) {
    const ar = await this.findOneReceivable(companyId, id);
    if (ar.status === 'cancelled') {
      throw new BadRequestException(`La CxC ${ar.arNumber} está anulada`);
    }
    const fields = pick(data, RECEIVABLE_FIELDS);
    const wasManual = !ar.invoiceId;

    Object.assign(ar, fields);
    if (fields.originalAmount !== undefined) {
      ar.balanceAmount =
        Math.round(
          (Number(fields.originalAmount) - Number(ar.paidAmount)) * 100,
        ) / 100;
    }
    const saved = await this.arRepo.save(ar);
    

    // CxC manual: si cambió algo contable, regenerar el comprobante del
    // reconocimiento (los cobros siguen su propio asiento contra la 135).
    const accountingChanged =
      fields.originalAmount !== undefined ||
      fields.counterpartAccount !== undefined ||
      fields.counterpartSubaccount !== undefined ||
      fields.receivableSubaccount !== undefined;

    if (wasManual && saved.counterpartAccount && accountingChanged) {
      const existing = await this.voucherService.findVouchersBySourceDocumentId(
        companyId, `AR-${saved.id}`, 'finance',
      );
      for (const v of existing) {
        if (v.status !== 'cancelled') {
          await this.voucherService.updateVoucherStatus(companyId, v.id, 'cancelled');
        }
      }

      const sub = saved.counterpartSubaccount
        ? await this.dataSource.getRepository(Account).findOneBy({
            companyId, code: saved.counterpartSubaccount,
          })
        : null;
      const receivableSub = saved.receivableSubaccount
        ? await this.dataSource.getRepository(Account).findOneBy({
            companyId, code: saved.receivableSubaccount,
          })
        : null;
      const amount = Number(saved.originalAmount);
      await this.voucherService.createVoucherFromModule(
        companyId,
        'finance',
        `AR-${saved.id}`,
        {
          date: new Date().toISOString().split('T')[0],
          description: `CxC ${saved.arNumber} - ${saved.customerName}`,
          type: 'otro',
          reference: saved.arNumber,
          createdBy: 'Sistema',
          lines: [
            {
              accountCode: saved.thirdPartyType === 'worker' ? '334' : '135',
              ...(saved.receivableSubaccount
                ? {
                    subaccountCode: saved.receivableSubaccount,
                    subaccountName: receivableSub?.name || saved.receivableSubaccount,
                  }
                : {}),
              debit: amount,
              credit: 0,
              description: `Cuenta por cobrar ${saved.arNumber}`,
              reference: saved.customerNit || saved.customerId || saved.customerName,
            },
            {
              accountCode: saved.counterpartAccount,
              ...(sub ? { subaccountCode: sub.code, subaccountName: sub.name } : {}),
              debit: 0,
              credit: amount,
              description: `Contrapartida CxC ${saved.arNumber}`,
            },
          ],
        },
      );
    }

    return saved;
  }
  
  async getReceivableStatistics(companyId: number) {
    const all = await this.arRepo.find({ where: { companyId } });
    const totalPending = all.filter(a => a.status !== 'paid').reduce((s, a) => s + Number(a.balanceAmount), 0);
    const totalOverdue = all.filter(a => a.status === 'overdue').reduce((s, a) => s + Number(a.balanceAmount), 0);
    const agingBreakdown = {
      current: all.filter(a => a.agingCategory === 'current').reduce((s, a) => s + Number(a.balanceAmount), 0),
      '1-30': all.filter(a => a.agingCategory === '1-30').reduce((s, a) => s + Number(a.balanceAmount), 0),
      '31-60': all.filter(a => a.agingCategory === '31-60').reduce((s, a) => s + Number(a.balanceAmount), 0),
      '61-90': all.filter(a => a.agingCategory === '61-90').reduce((s, a) => s + Number(a.balanceAmount), 0),
      '91-120': all.filter(a => a.agingCategory === '91-120').reduce((s, a) => s + Number(a.balanceAmount), 0),
      'over-120': all.filter(a => a.agingCategory === 'over-120').reduce((s, a) => s + Number(a.balanceAmount), 0),
    };
    return { total: all.length, totalPending, totalOverdue, agingBreakdown };
  }

  // ══════════════════════════════════════════════════════════
  // ── CUENTAS POR PAGAR (CxP) ──
  // ══════════════════════════════════════════════════════════

  async findAllPayables(companyId: number, filters?: any) {
    const qb = this.apRepo
      .createQueryBuilder('ap')
      .where('ap.company_id = :companyId', { companyId })
      .leftJoinAndSelect('ap.payments', 'payments')
      .orderBy('ap.created_at', 'DESC')
      .addOrderBy('ap.ap_number', 'DESC');

    if (filters?.status) qb.andWhere('ap.status = :status', { status: filters.status });
    if (filters?.supplierName) qb.andWhere('ap.supplier_name ILIKE :name', { name: `%${filters.supplierName}%` });

    return qb.getMany();
  }

  async findOnePayable(companyId: number, id: string) {
    const ap = await this.apRepo.findOne({
      where: { id, companyId },
      relations: ['payments'],
    });
    if (!ap) throw new NotFoundException(`CxP ${id} no encontrada`);

    const vouchersByObligation =
      await this.voucherService.findVouchersBySourceDocumentId(
        companyId,
        `AP-${ap.id}`,
      );
    const vouchersByPurchase = ap.purchaseId
      ? await this.voucherService.findVouchersBySourceDocumentId(
          companyId,
          ap.purchaseId,
          'inventory',
        )
      : [];

    const seen = new Set<string>();
    const vouchers = [...vouchersByObligation, ...vouchersByPurchase]
      .filter((v) => {
        if (seen.has(v.id)) return false;
        seen.add(v.id);
        return true;
      })
      .sort((a, b) => (a.createdAt > b.createdAt ? 1 : -1));

    return { ...ap, vouchers };
  }

    async createPayable(companyId: number, data: any, manager?: EntityManager) {
    const { transitAccountCode } = data;
    const payableData = pick(data, PAYABLE_FIELDS);
    
    // Validar tipo de tercero para CxP manual
    const isManual = !payableData.purchaseId;
    let thirdPartyType: PayableThirdPartyType | undefined;
    if (isManual && String(payableData.thirdPartyType ?? '').trim()) {
      thirdPartyType = String(payableData.thirdPartyType).trim() as PayableThirdPartyType;
      if (!PAYABLE_THIRD_PARTY_TYPES.includes(thirdPartyType)) {
        throw new BadRequestException(
          'Debe indicar si la CxP es de un proveedor o de un trabajador',
        );
      }

      const expectedParent = thirdPartyType === 'worker' ? '565' : '405';
      const payableParentCode = String(payableData.accountCode ?? '').split('-')[0];
      if (payableParentCode && payableParentCode !== expectedParent) {
        throw new BadRequestException(
          thirdPartyType === 'worker'
            ? 'La cuenta por pagar del trabajador debe ser una subcuenta de la 565'
            : 'La cuenta por pagar del proveedor debe ser una subcuenta de la 405',
        );
      }
    }
    
    if (!String(payableData.supplierName ?? '').trim()) {
      throw new BadRequestException(
        thirdPartyType === 'worker' ? 'El trabajador es obligatorio' : 'El proveedor es obligatorio'
      );
    }
    if (!(Number(payableData.originalAmount) > 0)) {
      throw new BadRequestException('El monto debe ser mayor que cero');
    }
    // El NIT del proveedor es opcional en el catálogo, pero la columna de la
    // CxP es obligatoria; `supplier_id` es uuid, así que un código no vale.
    payableData.supplierNit = payableData.supplierNit || '';
    if (payableData.supplierId && !UUID_RE.test(String(payableData.supplierId))) {
      payableData.supplierId = null;
    }
    if (payableData.notes == null && data.description) {
      payableData.notes = data.description;
    }
    const apNumber = await this.sequenceService.nextFormatted(
      companyId,
      'account-payable',
      'CXP',
      { manager },
    );
    const apRepo = manager ? manager.getRepository(AccountPayable) : this.apRepo;
    const ap = apRepo.create({
      ...payableData,
      companyId,
      apNumber,
      balanceAmount: payableData.originalAmount,
    });
    const saved = (await apRepo.save(ap)) as unknown as AccountPayable;

        const amount = Number(payableData.originalAmount);
    // La cuenta a debitar al reconocer la CxP es:
    //   1) `transitAccountCode` cuando viene de un flujo interno (p. ej.
    //      obligaciones tributarias de nómina: 699 → 440).
    //   2) `counterpartAccount` cuando la CxP se crea manualmente en Finanzas
    //      (el usuario elige la cuenta de origen: gasto, inventario, etc.).
    // En ambos casos, la cuenta por pagar (`accountCode` = 405/410/406) va al
    // crédito: es la que se debitará después al pagar la obligación.
    const debitAccount =
      transitAccountCode || payableData.counterpartAccount || null;

        if (debitAccount && payableData.accountCode && amount > 0) {
      const description =
        `Obligación por pagar ${saved.apNumber} — ` +
        `${payableData.notes || payableData.supplierName || ''}`.trim();

      // El subelemento y el centro de costo se asocian SOLO a la línea del
      // débito (cuenta de contrapartida), que es donde tiene sentido el
      // clasificador de gasto. La línea del pasivo (405/410/406) no los lleva.
      // `VoucherService.deriveElementFromSubelement` deriva el elemento
      // automáticamente del subelemento ('50100' → '500').
      const debitLine: any = {
        accountCode: debitAccount,
        debit: amount,
        credit: 0,
        description: transitAccountCode
          ? `Cancelación de transitoria ${saved.apNumber}`
          : `Reconocimiento CxP ${saved.apNumber}`,
      };
      if (payableData.subelement) {
        debitLine.subelement = payableData.subelement;
      }
      if (payableData.costCenterId) {
        debitLine.costCenterId = payableData.costCenterId;
      }

      await this.voucherService.createVoucherFromModule(
        companyId,
        'finance',
        `AP-${saved.id}`,
        {
          date: payableData.invoiceDate || new Date().toISOString().split('T')[0],
          description,
          type: 'otro',
          reference: payableData.invoiceNumber || saved.apNumber,
          createdBy: payableData.createdBy || 'Sistema',
                    lines: [
            debitLine,
            {
              accountCode: payableData.accountCode,
              ...(payableData.counterpartSubaccount ? { 
                subaccountCode: payableData.counterpartSubaccount,
                subaccountName: payableData.counterpartSubaccount 
              } : {}),
              debit: 0,
              credit: amount,
              description,
              reference: payableData.supplierName || null,
            },
          ],
        },
        manager,
      );
      this.logger.log(
        `Voucher de obligación generado para CxP ${saved.apNumber} ` +
          `(D: ${debitAccount} / C: ${payableData.accountCode})`,
      );
      // Si la cuenta de contrapartida (débito) está vinculada a un banco,
      // registrar el ingreso en sus operaciones.
      const payableBank = await this.bankRepo
        .createQueryBuilder('ba')
        .where('ba.companyId = :companyId', { companyId })
        .andWhere(
          '(ba.accountingAccount = :code OR ba.accountingAccount LIKE :prefix)',
          { code: debitAccount, prefix: `${debitAccount}-%` },
        )
        .getOne();
 
      if (payableBank) {
        const txNumber = await this.sequenceService.nextFormatted(
          companyId, 'bank-transaction', 'TXB', { manager },
        );
        const txRepo = manager ? manager.getRepository(BankTransaction) : this.dataSource.getRepository(BankTransaction);
        await txRepo.save(
          txRepo.create({
            transactionNumber: txNumber,
            transactionDate: payableData.invoiceDate || new Date().toISOString().split('T')[0],
            transactionType: 'credit',
            amount,
            currency: 'CUP',
            exchangeRate: 1,
            description: `CxP ${saved.apNumber} - ${payableData.supplierName}`,
            referenceNumber: saved.apNumber,
            counterpartyName: payableData.supplierName,
            counterpartyAccount: debitAccount,
            bankAccountId: payableBank.id,
            companyId,
            sourceModule: 'finance',
          }),
        );
        await this.applyBankBalanceDelta(companyId, payableBank.id, amount, manager);
      }

    }
    return saved;
  }

  async cancelPayablesByInvoiceNumber(
    companyId: number,
    invoiceNumber: string,
    reason?: string,
    manager?: EntityManager,
  ) {
    const apRepo = manager
      ? manager.getRepository(AccountPayable)
      : this.apRepo;
    const payables = await apRepo.find({
      where: { companyId, invoiceNumber },
    });
    let cancelled = 0;
    const blocked: string[] = [];
    for (const ap of payables) {
      if (ap.status === 'cancelled') continue;
      if (ap.status === 'paid' || Number(ap.paidAmount) > 0) {
        this.logger.warn(
          `CxP ${ap.apNumber} está ${ap.status === 'paid' ? 'saldada' : 'parcialmente pagada'}; no se anula automáticamente`,
        );
        blocked.push(ap.apNumber);
        continue;
      }
      ap.status = 'cancelled';
      ap.balanceAmount = 0;
      ap.notes = reason ? `${ap.notes ? ap.notes + ' | ' : ''}${reason}` : ap.notes;
      await apRepo.save(ap);
      cancelled++;

      const vouchers = await this.voucherService.findVouchersBySourceDocumentId(
        companyId,
        `AP-${ap.id}`,
      );
      for (const voucher of vouchers) {
        if (voucher.status === 'cancelled') continue;
        await this.voucherService.updateVoucherStatus(
          companyId,
          voucher.id,
          'cancelled',
          manager,
        );
      }
    }
    return { cancelled, blocked };
  }

    // ══════════════════════════════════════════════════════════
  // ── ANULACIÓN DE CxC / CxP MANUALES ──
  // ══════════════════════════════════════════════════════════

  /**
   * Anula una CxC manual: cancela su comprobante de reconocimiento y el
   * movimiento bancario automático si la contrapartida estaba vinculada a
   * banco. Solo aplica a CxC sin factura y sin cobros aplicados.
   */
  async annulReceivable(companyId: number, id: string) {
    return this.dataSource.transaction((manager) =>
      this.annulReceivableInTx(companyId, id, manager),
    );
  }

  private async annulReceivableInTx(
    companyId: number,
    id: string,
    manager: EntityManager,
  ) {
    const arRepo = manager.getRepository(AccountReceivable);
    const ar = await arRepo.findOneBy({ id, companyId });
    if (!ar) throw new NotFoundException('Cuenta por cobrar no encontrada');
     if (!ar.thirdPartyType && !ar.counterpartAccount) {
      throw new BadRequestException(
        'Solo se pueden anular las cuentas por cobrar creadas manualmente',
      );
    }
    if (ar.status === 'cancelled') {
      throw new BadRequestException(`La CxC ${ar.arNumber} ya está anulada`);
    }
    if (Number(ar.paidAmount) > 0.009) {
      throw new BadRequestException(
        `La CxC ${ar.arNumber} tiene cobros aplicados; anúlelos primero`,
      );
    }

    const snapshot = {
      prevStatus: ar.status,
      prevBalanceAmount: Number(ar.balanceAmount),
      vouchers: [] as { id: string; status: string }[],
      bankTransactions: [] as string[],
    };

    snapshot.vouchers = await this.cancelFinanceVouchers(
      companyId, `AR-${ar.id}`, manager, `CxC ${ar.arNumber}`,
    );

    // Movimiento bancario automático generado al reconocer la CxC
    // (sourceModule 'finance', referenceNumber = número de la CxC).
    const txRepo = manager.getRepository(BankTransaction);
    const bankTxs = await txRepo.find({
      where: { companyId, referenceNumber: ar.arNumber, sourceModule: 'finance' },
    });
    for (const btx of bankTxs) {
      if (btx.operationStatus === 'cancelled') continue;
      await this.cancelBankTransactionInTx(companyId, btx, manager);
      snapshot.bankTransactions.push(btx.id);
    }

    ar.status = 'cancelled';
    ar.balanceAmount = 0;
    ar.annulmentSnapshot = snapshot;
    await arRepo.save(ar);
    return { cancelled: true };
  }

  /** Deshace la anulación de una CxC: restaura vouchers y movimiento bancario. */
  async restoreReceivableAnnulment(companyId: number, id: string) {
    return this.dataSource.transaction(async (manager) => {
      const arRepo = manager.getRepository(AccountReceivable);
      const ar = await arRepo.findOneBy({ id, companyId });
      if (!ar) throw new NotFoundException('Cuenta por cobrar no encontrada');
      if (ar.status !== 'cancelled' || !ar.annulmentSnapshot) {
        throw new BadRequestException(
          `Solo se puede deshacer la anulación de una CxC anulada desde Finanzas (${ar.arNumber})`,
        );
      }
      const snap = ar.annulmentSnapshot;
      const txRepo = manager.getRepository(BankTransaction);
      for (const txId of snap.bankTransactions || []) {
        const btx = await txRepo.findOneBy({ id: txId, companyId });
        if (btx && btx.operationStatus === 'cancelled') {
          await this.restoreBankTransactionInTx(companyId, btx, manager);
        }
      }
      for (const v of snap.vouchers || []) {
        await this.voucherService.updateVoucherStatus(companyId, v.id, v.status, manager);
      }
      ar.status = snap.prevStatus || 'pending';
      ar.balanceAmount =
        snap.prevBalanceAmount ?? Number(ar.originalAmount) - Number(ar.paidAmount);
      ar.annulmentSnapshot = null;
      await arRepo.save(ar);
      return { restored: true };
    });
  }

    async annulPayable(companyId: number, id: string) {
    return this.dataSource.transaction((manager) =>
      this.annulPayableInTx(companyId, id, manager),
    );
  }

  private async annulPayableInTx(
    companyId: number,
    id: string,
    manager: EntityManager,
  ) {
    const apRepo = manager.getRepository(AccountPayable);
    const ap = await apRepo.findOneBy({ id, companyId });
    if (!ap) throw new NotFoundException('Cuenta por pagar no encontrada');
    if (!ap.thirdPartyType) {
      throw new BadRequestException(
        'Solo se pueden anular las cuentas por pagar creadas manualmente',
      );
    }
    if (ap.status === 'cancelled') {
      throw new BadRequestException(`La CxP ${ap.apNumber} ya está anulada`);
    }
    if (Number(ap.paidAmount) > 0.009) {
      throw new BadRequestException(
        `La CxP ${ap.apNumber} tiene pagos aplicados; anúlelos primero`,
      );
    }

    const snapshot = {
      prevStatus: ap.status,
      prevBalanceAmount: Number(ap.balanceAmount),
      vouchers: [] as { id: string; status: string }[],
      bankTransactions: [] as string[],
    };

    snapshot.vouchers = await this.cancelFinanceVouchers(
      companyId, `AP-${ap.id}`, manager, `CxP ${ap.apNumber}`,
    );

    const txRepo = manager.getRepository(BankTransaction);
    const bankTxs = await txRepo.find({
      where: { companyId, referenceNumber: ap.apNumber, sourceModule: 'finance' },
    });
    for (const btx of bankTxs) {
      if (btx.operationStatus === 'cancelled') continue;
      await this.cancelBankTransactionInTx(companyId, btx, manager);
      snapshot.bankTransactions.push(btx.id);
    }

    ap.status = 'cancelled';
    ap.balanceAmount = 0;
    ap.annulmentSnapshot = snapshot;
    await apRepo.save(ap);
    return { cancelled: true };
  }

  async restorePayableAnnulment(companyId: number, id: string) {
    return this.dataSource.transaction(async (manager) => {
      const apRepo = manager.getRepository(AccountPayable);
      const ap = await apRepo.findOneBy({ id, companyId });
      if (!ap) throw new NotFoundException('Cuenta por pagar no encontrada');
      if (ap.status !== 'cancelled' || !ap.annulmentSnapshot) {
        throw new BadRequestException(
          `Solo se puede deshacer la anulación de una CxP anulada desde Finanzas (${ap.apNumber})`,
        );
      }
      const snap = ap.annulmentSnapshot;
      const txRepo = manager.getRepository(BankTransaction);
      for (const txId of snap.bankTransactions || []) {
        const btx = await txRepo.findOneBy({ id: txId, companyId });
        if (btx && btx.operationStatus === 'cancelled') {
          await this.restoreBankTransactionInTx(companyId, btx, manager);
        }
      }
      for (const v of snap.vouchers || []) {
        await this.voucherService.updateVoucherStatus(companyId, v.id, v.status, manager);
      }
      ap.status = snap.prevStatus || 'pending';
      ap.balanceAmount =
        snap.prevBalanceAmount ?? Number(ap.originalAmount) - Number(ap.paidAmount);
      ap.annulmentSnapshot = null;
      await apRepo.save(ap);
      return { restored: true };
    });
  }

  async updatePayable(companyId: number, id: string, data: any) {
    const ap = await this.findOnePayable(companyId, id);
    if (ap.status === 'cancelled') {
      throw new BadRequestException(`La CxP ${ap.apNumber} está anulada`);
    }
    const fields = pick(data, PAYABLE_UPDATE_FIELDS);
    Object.assign(ap, fields);
    if (fields.originalAmount !== undefined) {
      ap.balanceAmount =
        Math.round(
          (Number(fields.originalAmount) - Number(ap.paidAmount)) * 100,
        ) / 100;
    }
    return this.apRepo.save(ap);
  }

  async getPayableStatistics(companyId: number) {
    const all = await this.apRepo.find({ where: { companyId } });
    const totalPending = all.filter(a => a.status !== 'paid').reduce((s, a) => s + Number(a.balanceAmount), 0);
    const totalOverdue = all.filter(a => a.status === 'overdue').reduce((s, a) => s + Number(a.balanceAmount), 0);
    return { total: all.length, totalPending, totalOverdue };
  }

  // ══════════════════════════════════════════════════════════
  // ── CUENTAS BANCARIAS ──
  // ══════════════════════════════════════════════════════════

  async findAllBankAccounts(companyId: number, filters?: any) {
    const qb = this.bankRepo
      .createQueryBuilder('ba')
      .where('ba.company_id = :companyId', { companyId })
      .orderBy('ba.account_name', 'ASC');

    if (filters?.status) qb.andWhere('ba.status = :status', { status: filters.status });
    if (filters?.accountType) qb.andWhere('ba.account_type = :type', { type: filters.accountType });

    return qb.getMany();
  }

  /**
   * La cuenta contable de un banco la elige siempre el usuario: debe venir
   * informada y existir en el nomenclador de la empresa.
   */
  private async validateBankAccountingAccount(companyId: number, code: string | null | undefined) {
    const value = String(code ?? '').trim();
    if (!value) {
      throw new BadRequestException('Seleccione la cuenta contable a la que se vincula la cuenta bancaria');
    }
    const exists = await this.dataSource.getRepository(Account).findOneBy({ companyId, code: value });
    if (!exists) {
      throw new BadRequestException(`La cuenta contable ${value} no existe en el nomenclador de la empresa`);
    }
    return value;
  }

  /** Cuenta contable vinculada por el usuario al banco; sin cuenta por defecto. */
  private bankAccountingCode(ba: BankAccount): string {
    if (!ba.accountingAccount?.trim()) {
      throw new BadRequestException(
        `La cuenta bancaria ${ba.bankName} - ${ba.accountNumber} no tiene cuenta contable vinculada. ` +
          'Asígnela en Finanzas > Bancos antes de registrar operaciones.',
      );
    }
    return ba.accountingAccount.trim();
  }

  async findOneBankAccount(companyId: number, id: string, manager?: EntityManager) {
    const bankRepo = manager ? manager.getRepository(BankAccount) : this.bankRepo;
    const ba = await bankRepo.findOne({
      where: { id, companyId },
      relations: ['transactions'],
    });
    if (!ba) throw new NotFoundException(`Cuenta bancaria ${id} no encontrada`);
    return ba;
  }

  async createBankAccount(companyId: number, data: any) {
    const fields = pick(data, BANK_ACCOUNT_FIELDS);
    fields.accountingAccount = await this.validateBankAccountingAccount(companyId, fields.accountingAccount);
    const ba = this.bankRepo.create({
      ...fields,
      accountName: (fields.accountName ?? fields.bankName ?? '').trim(),
      openingDate: fields.openingDate ?? new Date().toISOString().split('T')[0],
      companyId,
      availableBalance: Number(fields.balance ?? 0),
    });
    return this.bankRepo.save(ba);
  }

  async updateBankAccount(companyId: number, id: string, data: any) {
    const ba = await this.findOneBankAccount(companyId, id);
    Object.assign(ba, pick(data, BANK_ACCOUNT_UPDATE_FIELDS));
    ba.accountingAccount = await this.validateBankAccountingAccount(companyId, ba.accountingAccount);
    if (!ba.accountName?.trim()) ba.accountName = ba.bankName;
    if (!ba.openingDate) ba.openingDate = new Date().toISOString().split('T')[0];
    return this.bankRepo.save(ba);
  }

  async getBankStatistics(companyId: number) {
    const all = await this.bankRepo.find({ where: { companyId } });
    const totalBalance = all.reduce((s, a) => s + Number(a.balance), 0);
    const totalAvailable = all.reduce((s, a) => s + Number(a.availableBalance), 0);
    const activeAccounts = all.filter(a => a.status === 'active').length;
    return { total: all.length, activeAccounts, totalBalance, totalAvailable };
  }

  // ══════════════════════════════════════════════════════════
  // ── TRANSACCIONES BANCARIAS ──
  // ══════════════════════════════════════════════════════════

  async findBankTransactions(companyId: number, bankAccountId: string, filters?: any) {
    const qb = this.txRepo
      .createQueryBuilder('tx')
      .innerJoin('tx.bankAccount', 'ba')
      .where('ba.company_id = :companyId', { companyId })
      .andWhere('tx.bank_account_id = :bankAccountId', { bankAccountId })
      .orderBy('tx.transaction_date', 'DESC');

    if (filters?.fromDate) qb.andWhere('tx.transaction_date >= :from', { from: filters.fromDate });
    if (filters?.toDate) qb.andWhere('tx.transaction_date <= :to', { to: filters.toDate });
    if (filters?.type) qb.andWhere('tx.transaction_type = :type', { type: filters.type });

    return qb.getMany();
  }

  async findAllBankTransactions(companyId: number, type?: string) {
    const qb = this.txRepo
      .createQueryBuilder('tx')
      .innerJoin('tx.bankAccount', 'ba')
      .addSelect(['ba.accountNumber', 'ba.bankName'])
      .where('ba.company_id = :companyId', { companyId })
      .orderBy('tx.transaction_date', 'DESC');
    if (type) qb.andWhere('tx.transaction_type = :type', { type });
    return qb.getMany();
  }

  private async applyBankBalanceDelta(
    companyId: number,
    bankAccountId: string,
    delta: number,
    manager?: EntityManager,
  ): Promise<void> {
    if (manager) {
      await manager.query(
        `UPDATE bank_accounts
          SET balance = balance + $1,
              available_balance = balance + $1
        WHERE id = $2 AND company_id = $3`,
        [delta, bankAccountId, companyId],
      );
      return;
    }
    await this.bankRepo.query(
      `UPDATE bank_accounts
          SET balance = balance + $1,
              available_balance = balance + $1
        WHERE id = $2 AND company_id = $3`,
      [delta, bankAccountId, companyId],
    );
  }

  /**
   * Concepto 38: cuenta contraria de la transferencia en la misma moneda.
   * Con dos cuentas en esa moneda es la otra; con más de dos, el movimiento
   * solo corre entre la corriente (`checking`) y la de gastos mayorista
   * (`expenses`). Devuelve null si no hay contraria válida.
   */
  private async findTransferCounterpart(
    companyId: number,
    bank: BankAccount,
    manager?: EntityManager,
  ): Promise<BankAccount | null> {
    const bankRepo = manager ? manager.getRepository(BankAccount) : this.bankRepo;
    const sameCurrency = await bankRepo.find({
      where: { companyId, currency: bank.currency, status: 'active' },
      order: { isDefault: 'DESC', createdAt: 'ASC' },
    });
    const others = sameCurrency.filter((b) => b.id !== bank.id);
    if (!others.length) return null;
    if (sameCurrency.length <= 2) return others[0];

    const target =
      bank.accountType === 'checking'
        ? 'expenses'
        : bank.accountType === 'expenses'
          ? 'checking'
          : null;
    if (!target) return null;
    return others.find((b) => b.accountType === target) ?? null;
  }

  /**
   * Resuelve la cuenta contraria de una transferencia ya registrada: primero
   * por `counterpartyBank` (número de cuenta guardado al crearla) y, si ya no
   * existe, por la regla corriente ↔ gastos vigente.
   */
  private async resolveStoredTransferCounterpart(
    companyId: number,
    counterpartyBank: string | null,
    bankAccountId: string,
    manager?: EntityManager,
  ): Promise<BankAccount | null> {
    const bankRepo = manager ? manager.getRepository(BankAccount) : this.bankRepo;
    if (counterpartyBank) {
      const stored = await bankRepo.findOneBy({
        companyId,
        accountNumber: counterpartyBank,
      });
      if (stored) return stored;
    }
    const bank = await bankRepo.findOneBy({ id: bankAccountId, companyId });
    return bank ? this.findTransferCounterpart(companyId, bank, manager) : null;
  }

  /** Tipo de comprobante del espejo: el equivalente de sentido opuesto. */
  private mirrorTransactionCode(code: string | null): string {
    const map: Record<string, string> = {
      'Transferencia Electrónica Recibida': 'Transferencia Electrónica Emitida',
      'Otros cobros': 'Otros pagos',
      'Transferencia Electrónica Emitida': 'Transferencia Electrónica Recibida',
      'Otros pagos': 'Otros cobros',
    };
    return map[code ?? ''] ?? 'Transferencia entre cuentas';
  }

  /** Busca el comprobante espejo vinculado a `tx` (concepto 38), en cualquier sentido. */
  private async findTransferLinked(
    companyId: number,
    tx: BankTransaction,
    manager?: EntityManager,
  ): Promise<BankTransaction | null> {
    const txRepo = manager ? manager.getRepository(BankTransaction) : this.txRepo;
    if (tx.linkedTransactionId) {
      const linked = await txRepo.findOneBy({ id: tx.linkedTransactionId, companyId });
      if (linked) return linked;
    }
    return txRepo.findOneBy({ linkedTransactionId: tx.id, companyId });
  }

  /**
   * Crea el comprobante espejo del concepto 38 en la cuenta contraria:
   * mismo monto, tipo opuesto y enlace mutuo con el original.
   */
  private async createTransferMirror(
    companyId: number,
    tx: BankTransaction,
    txBank: BankAccount,
    counterpart: BankAccount,
    manager?: EntityManager,
  ): Promise<BankTransaction> {
    const txRepo = manager ? manager.getRepository(BankTransaction) : this.txRepo;
    const prefix = tx.transactionType === 'credit' ? 'TEE' : 'TER';
    const transactionNumber = await this.sequenceService.nextFormatted(
      companyId,
      `bank-transaction-${prefix}`,
      prefix,
      { manager },
    );
    const mirror = txRepo.create({
      companyId,
      bankAccountId: counterpart.id,
      transactionNumber,
      transactionDate: tx.transactionDate,
      transactionType: tx.transactionType === 'credit' ? 'debit' : 'credit',
      amount: tx.amount,
      currency: tx.currency,
      exchangeRate: tx.exchangeRate,
      description: `Transferencia ${tx.transactionNumber}`,
      referenceNumber: tx.transactionNumber,
      transactionCode: this.mirrorTransactionCode(tx.transactionCode),
      counterpartConceptCode: BANK_TRANSFER_CONCEPT,
      counterpartyBank: txBank.accountNumber,
      counterpartyName: tx.counterpartyName,
      notes: tx.notes,
      linkedTransactionId: tx.id,
      sourceModule: 'transfer',
    });
    return txRepo.save(mirror);
  }

  /** Alinea el espejo con los datos vigentes del comprobante original. */
  private async updateTransferMirror(
    mirror: BankTransaction,
    tx: BankTransaction,
    txBank: BankAccount,
    counterpart: BankAccount,
    manager: EntityManager,
  ): Promise<void> {
    const txRepo = manager.getRepository(BankTransaction);
    mirror.bankAccountId = counterpart.id;
    mirror.transactionType = tx.transactionType === 'credit' ? 'debit' : 'credit';
    mirror.transactionCode = this.mirrorTransactionCode(tx.transactionCode);
    mirror.transactionDate = tx.transactionDate;
    mirror.amount = tx.amount;
    mirror.currency = tx.currency;
    mirror.exchangeRate = tx.exchangeRate;
    mirror.description = `Transferencia ${tx.transactionNumber}`;
    mirror.referenceNumber = tx.transactionNumber;
    mirror.counterpartyBank = txBank.accountNumber;
    mirror.counterpartyName = tx.counterpartyName;
    mirror.notes = tx.notes;
    mirror.operationStatus = 'edited';
    await txRepo.save(mirror);
  }

  /**
   * Crea una transacción bancaria.
   *
   * Dependiendo del `transactionCode`:
   *   - 'Carga Inicial' → exige `counterpartyAccount` (cuenta contable del
   *     nomenclador) y no usa conceptos.
   *   - Otros (TER, OC, TEE, OP) → exigen `counterpartConceptCode` del
   *     catálogo de conceptos y validan la dirección contra `transactionType`.
   *
   * Si llega `accountReceivableId`, además se liquida la obligación de cobro
   * (se crea el `Payment` y se actualiza la CxC + la factura origen) dentro de
   * la misma transacción de BD.
   */
  /**
   * Los conceptos 28, 80 y 81 no se usan en ingresos bancarios y el 100 no
   * se usa en Banco en absoluto. Solo se valida al elegir el concepto, así
   * los comprobantes antiguos que ya lo tienen siguen pudiéndose editar.
   */
  private assertConceptAllowedInBank(
    concept: CounterpartConcept,
    transactionType: string,
  ): void {
    if (BANK_EXCLUDED_CONCEPTS.has(concept.code)) {
      throw new BadRequestException(
        `El concepto ${concept.code} — ${concept.name} no se registra en Banco; regístrelo en Caja.`,
      );
    }
    if (transactionType === 'credit' && BANK_INCOME_EXCLUDED_CONCEPTS.has(concept.code)) {
      throw new BadRequestException(
        `El concepto ${concept.code} — ${concept.name} no se registra en Banco - Ingreso` +
          (concept.code === '28' ? '; liquide el anticipo desde Cobros anticipados.' : '; regístrelo en Caja.'),
      );
    }
  }

  /**
   * Si el tercero es obligatorio: siempre en liquidaciones/anticipos
   * (20/21/26/27) y en "Otros cobros" cuando el concepto pide cliente o
   * trabajador.
   */
  private thirdPartyRequiredFor(
    concept: CounterpartConcept,
    transactionCode?: string | null,
  ): boolean {
    return (
      THIRD_PARTY_REQUIRED_CONCEPTS.has(concept.code) ||
      (transactionCode === 'Otros cobros' &&
        (concept.requiresCustomer || concept.requiresEmployee))
    );
  }

  private thirdPartyLabelFor(
    concept: CounterpartConcept,
    transactionCode?: string | null,
  ): string {
    if (concept.requiresSupplier) return 'proveedor';
    if (concept.requiresEmployee) return 'trabajador';
    return transactionCode === 'Otros cobros' ? 'cliente o trabajador' : 'cliente';
  }

  async createBankTransaction(companyId: number, data: any, manager?: EntityManager) {
    if (manager) {
      return this.createBankTransactionInTx(companyId, data, manager);
    }
    return this.dataSource.transaction((mgr) =>
      this.createBankTransactionInTx(companyId, data, mgr),
    );
  }

  private async createBankTransactionInTx(
    companyId: number,
    data: any,
    manager: EntityManager,
  ) {
    const ba = await this.findOneBankAccount(companyId, data.bankAccountId, manager);

    const transactionCode = data.transactionCode as string | undefined;
    const isOpeningEntry = transactionCode === OPENING_ENTRY_CODE;

    let concept: CounterpartConcept | null = null;

    if (isOpeningEntry) {
      // Carga Inicial: se elige cuenta contable del nomenclador.
      if (!data.counterpartyAccount || !String(data.counterpartyAccount).trim()) {
        throw new BadRequestException(
          'Seleccione una cuenta contable para la Carga Inicial',
        );
      }
    } else {
      // Otros comprobantes: se elige concepto de contrapartida.
      const conceptCode: string | undefined = data.counterpartConceptCode;
      if (!conceptCode) {
        throw new BadRequestException('Debe seleccionar un concepto de contrapartida');
      }
      concept = await this.findOneCounterpartConcept(conceptCode);
      if (!concept) {
        throw new BadRequestException(
          `El concepto de contrapartida "${conceptCode}" no existe o no está activo`,
        );
      }
      const expectedDirection = data.transactionType === 'credit' ? 'income' : 'expense';
      if (concept.direction !== 'both' && concept.direction !== expectedDirection) {
        throw new BadRequestException(
          `El concepto "${concept.name}" no aplica a este tipo de comprobante`,
        );
      }
      this.assertConceptAllowedInBank(concept, data.transactionType);
      if (
        this.thirdPartyRequiredFor(concept, transactionCode) &&
        !String(data.counterpartyName ?? '').trim()
      ) {
        throw new BadRequestException(
          `El concepto "${concept.name}" requiere indicar el ${this.thirdPartyLabelFor(concept, transactionCode)}`,
        );
      }
    }

    const VOUCHER_PREFIXES: Record<string, string> = {
      'Carga Inicial': 'CI',
      'Transferencia Electrónica Recibida': 'TER',
      'Otros cobros': 'OC',
      'Transferencia Electrónica Emitida': 'TEE',
      'Otros pagos': 'OP',
    };
    const prefix = VOUCHER_PREFIXES[transactionCode || ''] || 'TXB';
    const transactionNumber =
      data.transactionNumber ||
      (await this.sequenceService.nextFormatted(
        companyId,
        `bank-transaction-${prefix}`,
        prefix,
        { manager },
      ));

    const isIncomeAccount = INCOME_ACCOUNT_CONCEPTS.has(concept?.code ?? '');
    const online = isIncomeAccount
      ? await this.validateOnlinePayment(companyId, data, concept?.code ?? '')
      : { incomeAccount: null, incomeAmount: null, feeAccount: null, feeAmount: null, incomeSubaccount: null, feeSubaccount: null };
    // El monto que entra al banco es el neto: ingreso menos comisión (concepto 19).
    if (isIncomeAccount) {
      data.amount = Math.round((Number(online.incomeAmount) - Number(online.feeAmount)) * 100) / 100;
    }
    
    // Conceptos de egreso con comisión (36 Liquidaciones de nómina): la
    // cuenta de gasto queda fijada en la 835 y el usuario elige la subcuenta.
    const expenseFee = EXPENSE_FEE_CONCEPTS.has(concept?.code ?? '')
      ? await this.validateExpenseCommission(companyId, data)
      : null;

          // Concepto 30: la cuenta de contrapartida queda fijada en la 835-0010
    // (o la 835 si la empresa no creó la subcuenta).
    if (concept?.code === BANK_CHARGE_CONCEPT) {
      data.counterpartyAccount = await this.bankChargeAccountCode(companyId);
    }

    // Concepto 38: la cuenta contraria en la misma moneda se mueve en
    // sentido opuesto (corriente ↔ gastos cuando hay más de dos cuentas).
    let transferCounterpart: BankAccount | null = null;
    if (concept?.code === BANK_TRANSFER_CONCEPT) {
      transferCounterpart = await this.findTransferCounterpart(companyId, ba, manager);
      if (!transferCounterpart) {
        throw new BadRequestException(
          'El concepto 38 transfiere entre cuentas propias en la misma moneda; si hay más de dos, solo entre la corriente y la de gastos',
        );
      }
    }

        // Concepto 94 (Anticipo de dietas): la cuenta deudora es la 161 o una de
    // sus subcuentas; el usuario la envía en `counterpartyAccount`.
    if (concept?.code === DIET_ADVANCE_CONCEPT) {
      await this.assertDietAdvanceAccount(companyId, data.counterpartyAccount, manager);
    }

        // ── Depósito desde Caja (concepto 24) ──
    // El comprobante bancario debe mostrar en Descripción el tipo de documento
    // usado en Caja (p. ej. "Modelo de depósito en cuenta") y en Comentario el
    // comentario que escribió el usuario. Sin este ajuste el comentario del
    // usuario termina en Descripción y la columna Comentario queda vacía.
    let cashDepositDescription: string | null = null;
    let cashDepositComment: string | null = null;
    if (
      data.sourceModule === 'cash' &&
      concept?.code === CASH_DEPOSIT_CONCEPT &&
      data.referenceNumber
    ) {
      const cm = await manager.getRepository(CashMovement).findOne({
        where: { companyId, movementNumber: data.referenceNumber },
      });
      if (cm) {
        const labels: Record<string, string> = {
          deposito_cuenta: 'Modelo de depósito en cuenta',
          otros_pagos: 'Otros pagos',
          liquidacion_pago: 'Liquidación de documento de pago',
          modelo_dieta: 'Modelo de dieta',
          transferencia_fondos: 'Transferencia entre fondos',
          recibo_ingreso: 'Recibo de ingresos',
          liquidacion_cobro: 'Liquidación de documentos de cobro',
          otros_cobros: 'Otros cobros',
          carga_inicial: 'Carga inicial',
          apertura: 'Apertura',
        };
        cashDepositDescription =
          labels[cm.documentType || ''] || cm.documentType || null;
        // El comentario del usuario: primero `notes`, luego `description`
        // (lo que el modal de Caja envía como `description`) y, por último,
        // la descripción completa del movimiento en Caja como fallback.
        cashDepositComment =
          String(data.notes ?? data.description ?? cm.description ?? '').trim() ||
          null;
      }
    }

    const txRepo = manager.getRepository(BankTransaction);
    const tx = txRepo.create({
      ...pick(data, BANK_TRANSACTION_FIELDS),
      ...online,
      ...(expenseFee ?? {}),
      counterpartConceptCode: concept?.code ?? null,
      counterpartyAccount: data.counterpartyAccount ?? null,
      counterpartyName: data.counterpartyName ?? null,
      counterpartyBank: transferCounterpart?.accountNumber ?? null,
      transactionNumber,
      description:
        cashDepositDescription ||
        data.description ||
        transactionCode ||
        data.transactionType,
      notes: cashDepositComment ?? data.notes ?? null,
      transactionDate: data.transactionDate || new Date().toISOString().split('T')[0],
      currency: data.currency || 'CUP',
      exchangeRate: data.exchangeRate ?? 1,
      companyId,
      bankAccountId: ba.id,
      sourceModule: BANK_TX_SOURCE_MODULES.has(data.sourceModule)
        ? data.sourceModule
        : 'manual',
    });
    const saved = await txRepo.save(tx);

    await this.applyBankBalanceDelta(
      companyId,
      ba.id,
      data.transactionType === 'credit'
        ? Number(data.amount)
        : -Number(data.amount),
      manager,
    );

    if (transferCounterpart) {
      await this.applyBankBalanceDelta(
        companyId,
        transferCounterpart.id,
        data.transactionType === 'credit'
          ? -Number(data.amount)
          : Number(data.amount),
        manager,
      );
      const mirror = await this.createTransferMirror(
        companyId,
        saved,
        ba,
        transferCounterpart,
        manager,
      );
      saved.linkedTransactionId = mirror.id;
      await txRepo.save(saved);
      await this.createBankTransferVoucher(companyId, saved, ba, transferCounterpart, manager);
    }

    if (isOpeningEntry) {
      await this.createOpeningEntryVoucher(companyId, saved, manager);
    }
    if (isIncomeAccount) {
      await this.createOnlinePaymentVoucher(companyId, saved, manager);
    }
        if (saved.counterpartConceptCode && ADVANCE_CONCEPTS.has(saved.counterpartConceptCode)) {
      await this.createAdvanceVoucher(companyId, saved, manager);
    }
    if (saved.counterpartConceptCode === PAYROLL_SETTLEMENT_CONCEPT) {
      await this.createPayrollSettlementVoucher(companyId, saved, manager);
    }
        if (saved.counterpartConceptCode === BANK_CHARGE_CONCEPT) {
      await this.createBankChargeVoucher(companyId, saved, manager);
    }
    if (saved.counterpartConceptCode === DIET_ADVANCE_CONCEPT) {
      await this.createDietAdvanceVoucher(companyId, saved, manager);
    }
    if (data.accountReceivableId || (Array.isArray(data.accountReceivableIds) && data.accountReceivableIds.length)) {
      await this.settleReceivableFromBankTransaction(companyId, saved, data, manager);
    }
    if (data.accountPayableId || (Array.isArray(data.accountPayableIds) && data.accountPayableIds.length)) {
      await this.settlePayableFromBankTransaction(companyId, saved, data, manager);
    }

    // Concepto 24 (Depósito de efectivo en cuenta): el fondo de caja de donde
    // sale el efectivo. El asiento (débito banco / crédito fondo) se genera en
    // ambos sentidos; cuando el depósito se registra desde Banco también se
    // crea el comprobante de egreso en Caja.
    if (concept?.code === CASH_DEPOSIT_CONCEPT && saved.transactionType === 'credit') {
      const depositFund = await this.cashDepositFund(companyId, saved, data, ba, manager);
      if (!saved.cashRegisterId) {
        saved.cashRegisterId = depositFund.id;
        await txRepo.save(saved);
      }
      await this.createCashDepositVoucher(companyId, saved, ba, depositFund, manager);
      if (data.cashRegisterId && data.sourceModule !== 'cash') {
        await this.createCashDepositMovement(companyId, saved, ba, depositFund, manager);
      }
    }

    // Conceptos 35/37/40 (fondo de pagos menores): el banco financia el
    // fondo de caja; en Caja entra como "Otros cobros". Los comprobantes
    // generados desde Caja (sourceModule 'cash') ya traen su movimiento.
    if (
      PETTY_FUND_CONCEPTS.has(concept?.code ?? '') &&
      saved.transactionType === 'debit' &&
      data.sourceModule !== 'cash'
    ) {
      const fund = await this.pettyFundTarget(companyId, saved, data, ba, manager);
      const pettyConcept = saved.counterpartConceptCode ?? '';
      if (pettyConcept === '40') {
        // Ampliación del fondo fijo: exige referencia de la autorización.
        if (!String(data.authorizationReference ?? '').trim()) {
          throw new BadRequestException(
            'El concepto 40 requiere la referencia de la autorización del nuevo importe del fondo',
          );
        }
      } else {
        // Tope: no se puede fondear por encima del importe autorizado.
        const headroom =
          Math.round((Number(fund.authorizedAmount) - Number(fund.currentBalance)) * 100) / 100;
        if (Number(saved.amount) - headroom > 0.009) {
          throw new BadRequestException(
            `El importe supera lo disponible para fondear el fondo ${fund.registerCode}: ` +
              `autorizado ${Number(fund.authorizedAmount).toFixed(2)} - saldo ${Number(fund.currentBalance).toFixed(2)} = ${headroom.toFixed(2)}`,
          );
        }
      }
      if (!saved.cashRegisterId) {
        saved.cashRegisterId = fund.id;
        await txRepo.save(saved);
      }
      await this.createPettyFundVoucher(companyId, saved, ba, fund, manager);
      await this.createPettyFundMovement(companyId, saved, ba, fund, manager);
      if (pettyConcept === '40') {
        // La ampliación sube el importe autorizado y queda en el historial.
        await this.adjustFundAuthorized(
          companyId,
          fund,
          Number(saved.amount),
          {
            reference: String(data.authorizationReference).trim(),
            reason: `Ampliación del fondo (comprobante ${saved.transactionNumber})`,
            changedBy: 'Sistema',
          },
          manager,
        );
      }
    }    

    return saved;
  }

  /**
   * Fondo de caja de donde sale el efectivo de un depósito (concepto 24):
   * el elegido en el formulario de Banco o —cuando el depósito se registró
   * desde Caja— el fondo del movimiento origen, enlazado por `referenceNumber`.
   */
  private async cashDepositFund(
    companyId: number,
    tx: BankTransaction,
    data: any,
    ba: BankAccount,
    manager: EntityManager,
  ): Promise<CashRegister> {
    if (data.cashRegisterId) {
      const cr = await this.findOpenCashRegisterFor(
        companyId,
        data.cashRegisterId,
        Number(tx.amount),
        manager,
      );
      if ((cr.currency || 'CUP') !== (ba.currency || 'CUP')) {
        throw new BadRequestException(
          `El fondo ${cr.registerCode} es en ${cr.currency} y la cuenta ${ba.accountNumber} en ${ba.currency}; deposite desde un fondo de la misma moneda`,
        );
      }
      return cr;
    }
    if (data.sourceModule === 'cash' && data.referenceNumber) {
      const cm = await manager.getRepository(CashMovement).findOne({
        where: { companyId, movementNumber: data.referenceNumber },
      });
      const cr = cm
        ? await manager.getRepository(CashRegister).findOne({
            where: { id: cm.cashRegisterId, companyId },
          })
        : null;
      if (cr) return cr;
    }
    throw new BadRequestException(
      'Seleccione el fondo de caja de donde sale el efectivo depositado',
    );
  }

  /**
   * Asiento del depósito de efectivo (concepto 24), en CUP:
   *   Débito: cuenta contable del banco · Crédito: cuenta contable del fondo.
   */
  private async createCashDepositVoucher(
    companyId: number,
    tx: BankTransaction,
    ba: BankAccount,
    cr: CashRegister,
    manager: EntityManager,
  ): Promise<void> {
    const isUsd = ba.currency === 'USD';
    const rate = isUsd ? Number(tx.exchangeRate) : 1;
    if (isUsd && !(rate > 1)) {
      throw new BadRequestException(
        `El comprobante ${tx.transactionNumber} es de una cuenta en USD: indique la tasa de cambio`,
      );
    }
    const amount = Math.round(Number(tx.amount) * rate * 100) / 100;
    const bankLabel = `${ba.bankName} - ${ba.accountNumber}`;
    await this.voucherService.createVoucherFromModule(
      companyId,
      'finance',
      tx.id,
      {
        date: tx.transactionDate,
        description: `Depósito de efectivo ${tx.transactionNumber} - ${bankLabel} desde caja ${cr.registerCode}`,
        type: 'ajuste',
        reference: tx.transactionNumber,
        createdBy: 'Sistema',
        lines: [
          {
            accountCode: this.bankAccountingCode(ba),
            debit: amount,
            credit: 0,
            description: `Depósito de efectivo ${bankLabel}`,
          },
          {
            accountCode: await this.cashAccountingCode(companyId, cr),
            debit: 0,
            credit: amount,
            description: `Salida de efectivo caja ${cr.registerCode}`,
          },
        ],
      },
      manager,
    );
  }

  /**
   * Egreso en Caja que genera un depósito registrado en Banco (concepto 24):
   * descuenta el saldo del fondo y queda enlazado por el número del comprobante.
   */
  private async createCashDepositMovement(
    companyId: number,
    tx: BankTransaction,
    ba: BankAccount,
    cr: CashRegister,
    manager: EntityManager,
  ): Promise<CashMovement> {
    const amount = Number(tx.amount);
    cr.currentBalance = Number(cr.currentBalance) - amount;
    await manager.getRepository(CashRegister).save(cr);

    const cmRepo = manager.getRepository(CashMovement);
    const cm = cmRepo.create({
      movementNumber: await this.sequenceService.nextFormatted(
        companyId,
        'cash-movement',
        'CAJ',
        { manager },
      ),
      movementDate: new Date(tx.transactionDate),
      movementType: 'expense',
      amount,
      balanceAfter: Number(cr.currentBalance),
      description:
        `Depósito a banco ${ba.bankName} - ${ba.accountNumber}` +
        (tx.notes ? ` - ${tx.notes}` : ''),
      counterpartyName: tx.counterpartyName || ba.bankName,
      documentType: 'deposito_cuenta',
      documentNumber: tx.transactionNumber,
      cashRegisterId: cr.id,
      companyId,
    } as Partial<CashMovement>);
    return cmRepo.save(cm);
  }

    /**
   * Fondo de pagos menores que recibe el financiamiento del concepto 35:
   * debe estar abierto y en la misma moneda que la cuenta bancaria.
   */
  private async pettyFundTarget(
    companyId: number,
    tx: BankTransaction,
    data: any,
    ba: BankAccount,
    manager: EntityManager,
  ): Promise<CashRegister> {
    if (!data.cashRegisterId) {
      throw new BadRequestException('Seleccione el fondo de pagos menores que recibe el movimiento');
    }
    const cr = await this.findOpenCashRegisterFor(companyId, data.cashRegisterId, null, manager, true);
    if ((cr.currency || 'CUP') !== (ba.currency || 'CUP')) {
      throw new BadRequestException(
        `El fondo ${cr.registerCode} es en ${cr.currency} y la cuenta ${ba.accountNumber} en ${ba.currency}; financie un fondo de la misma moneda`,
      );
    }
    // Fondo pendiente de autorizar: no admite fondeo hasta fijar el importe.
    if (!(Number(cr.authorizedAmount) > 0)) {
      throw new BadRequestException(
        `El fondo ${cr.registerCode} está pendiente de autorizar su importe; asígnelo en la edición del fondo`,
      );
    }
    // Si el fondo tiene cuenta bancaria vinculada, el fondeo solo puede venir de ella.
    if (cr.bankAccountId && cr.bankAccountId !== ba.id) {
      throw new BadRequestException(
        `El fondo ${cr.registerCode} está vinculado a otra cuenta bancaria; cambie el vínculo en la edición del fondo`,
      );
    }
    return cr;
  }

  /**
   * Asiento del fondeo del fondo de pagos menores (concepto 35):
   *   Débito: cuenta contable del fondo · Crédito: cuenta contable del banco.
   */
  private async createPettyFundVoucher(
    companyId: number,
    tx: BankTransaction,
    ba: BankAccount,
    cr: CashRegister,
    manager: EntityManager,
  ): Promise<void> {
    const isUsd = ba.currency === 'USD';
    const rate = isUsd ? Number(tx.exchangeRate) : 1;
    if (isUsd && !(rate > 1)) {
      throw new BadRequestException(
        `El comprobante ${tx.transactionNumber} es de una cuenta en USD: indique la tasa de cambio`,
      );
    }
    const amount = Math.round(Number(tx.amount) * rate * 100) / 100;
    const bankLabel = `${ba.bankName} - ${ba.accountNumber}`;
    const docLabel = tx.counterpartConceptCode === '37' ? 'Reembolso fondo fijo' : 'Fondeo pagos menores';
    await this.voucherService.createVoucherFromModule(
      companyId,
      'finance',
      tx.id,
      {
        date: tx.transactionDate,
        description: `${docLabel} ${tx.transactionNumber} - banco ${bankLabel} a caja ${cr.registerCode}`,
        type: 'ajuste',
        reference: tx.transactionNumber,
        createdBy: 'Sistema',
        lines: [
          {
            accountCode: await this.cashAccountingCode(companyId, cr),
            debit: amount,
            credit: 0,
            description: `${docLabel} caja ${cr.registerCode}`,
          },
          {
            accountCode: this.bankAccountingCode(ba),
            debit: 0,
            credit: amount,
            description: `${docLabel} desde banco ${bankLabel}`,
          },
        ],
      },
      manager,
    );
  }

  /**
   * Ingreso en Caja que genera el fondeo registrado en Banco (concepto 35):
   * aumenta el saldo del fondo y queda como "Otros cobros" enlazado por el
   * número del comprobante.
   */
  private async createPettyFundMovement(
    companyId: number,
    tx: BankTransaction,
    ba: BankAccount,
    cr: CashRegister,
    manager: EntityManager,
  ): Promise<CashMovement> {
    const amount = Number(tx.amount);
    cr.currentBalance = Number(cr.currentBalance) + amount;
    await manager.getRepository(CashRegister).save(cr);

    const cmRepo = manager.getRepository(CashMovement);
    const docLabel = tx.counterpartConceptCode === '37' ? 'Reembolso fondo fijo' : 'Fondeo pagos menores';    
    const cm = cmRepo.create({
      movementNumber: await this.sequenceService.nextFormatted(
        companyId,
        'cash-movement',
        'CAJ',
        { manager },
      ),
      movementDate: new Date(tx.transactionDate),
      movementType: 'income',
      amount,
      balanceAfter: Number(cr.currentBalance),
      description:
        `${docLabel} desde banco ${ba.bankName} - ${ba.accountNumber}` +
        (tx.notes ? ` - ${tx.notes}` : ''),
      counterpartyName: ba.bankName,
      documentType: 'otros_cobros',
      documentNumber: tx.transactionNumber,
      bankTransactionId: tx.id,
      cashRegisterId: cr.id,
      companyId,
    } as Partial<CashMovement>);
    return cmRepo.save(cm);
  }

    /**
   * Cambia el importe autorizado del fondo y registra la versión en
   * cash_register_authorizations. `delta` puede ser positivo (ampliación,
   * concepto 40) — el llamador ya validó la referencia de autorización.
   */
  private async adjustFundAuthorized(
    companyId: number,
    cr: CashRegister,
    delta: number,
    meta: { reference?: string | null; reason?: string | null; changedBy?: string | null },
    manager: EntityManager,
  ): Promise<void> {
    const authRepo = manager.getRepository(CashRegisterAuthorization);
    const previous = Number(cr.authorizedAmount ?? 0);
    const next = Math.round((previous + delta) * 100) / 100;
    if (next <= 0) {
      throw new BadRequestException('El importe autorizado del fondo debe ser mayor que cero');
    }
    cr.authorizedAmount = next;
    cr.authorizedAt = new Date();
    if (meta.changedBy) cr.authorizedBy = meta.changedBy;
    if (meta.reference) cr.authorizationReference = meta.reference;
    await manager.getRepository(CashRegister).save(cr);
    await authRepo.save(
      authRepo.create({
        cashRegisterId: cr.id,
        companyId,
        eventType: 'amount',
        previousAmount: previous,
        newAmount: next,
        reference: meta.reference ?? null,
        reason: meta.reason ?? null,
        changedBy: meta.changedBy ?? null,
      }),
    );
  }

  /**
   * Recibo de Ingreso de fondo (Res. 494/2016): financia el fondo desde su
   * cuenta bancaria vinculada. Produce exactamente tres registros:
   *   1) CashMovement income / 'recibo_ingreso' / fundReceiptKind (serie RI,
   *      sin cliente, contrapartida = cuenta contable del banco).
   *   2) BankTransaction debit / sourceModule 'cash' (baja el auxiliar banco).
   *   3) Asiento: Débito cuenta del fondo / Crédito cuenta del banco (CUP).
   *
   * `kind`: 'apertura' (creación) | 'reposición' (reposición/reapertura).
   * En 'reposición' el monto por defecto es autorizado − saldo; un monto
   * distinto exige `confirmOverride: true`.
   */
  private async createFundReceipt(
    companyId: number,
    cr: CashRegister,
    data: any,
    manager: EntityManager,
    kind: 'apertura' | 'reposición',
  ) {
    // 1) Importe autorizado vigente (NULL = pendiente → fondeo bloqueado).
    const authorized = Number(cr.authorizedAmount);
    if (!(authorized > 0)) {
      throw new BadRequestException(
        `El fondo ${cr.registerCode} está pendiente de autorizar su importe; asígnelo en la edición del fondo`,
      );
    }
    if (!cr.bankAccountId) {
      throw new BadRequestException(
        `El fondo ${cr.registerCode} no tiene cuenta bancaria vinculada; asígnela en la edición del fondo`,
      );
    }
    const ba = await this.validateFundBankAccount(companyId, cr.bankAccountId, cr.currency, manager);
    if (!ba) {
      throw new BadRequestException(`El fondo ${cr.registerCode} no tiene cuenta bancaria válida`);
    }

    // 2) Monto: sugerido = autorizado − saldo actual.
    const balance = Number(cr.currentBalance);
    const suggested = Math.round((authorized - balance) * 100) / 100;
    let amount: number;
    if (data.amount !== undefined && data.amount !== null && data.amount !== '') {
      amount = Math.round(Number(data.amount) * 100) / 100;
    } else if (kind === 'reposición') {
      amount = suggested;
    } else {
      throw new BadRequestException('Indique el importe del recibo de fondo');
    }
    if (!(amount > 0)) {
      throw new BadRequestException('El importe del recibo de fondo debe ser mayor que cero');
    }
    if (kind === 'reposición' && Math.abs(amount - suggested) > 0.009 && data.confirmOverride !== true) {
      throw new BadRequestException(
        `El importe difiere del sugerido por reposición (${suggested.toFixed(2)}). ` +
          'Confirme el importe manual para continuar',
      );
    }
    // Tope en ambos tipos: nunca fondear por encima del autorizado.
    if (amount - suggested > 0.009) {
      throw new BadRequestException(
        `El importe supera lo disponible para fondear el fondo ${cr.registerCode}: ` +
          `autorizado ${authorized.toFixed(2)} - saldo ${balance.toFixed(2)} = ${suggested.toFixed(2)}`,
      );
    }

    // 3) Datos del documento (todos obligatorios).
    for (const [key, label] of [
      ['bankDocumentNumber', 'el número del documento bancario'],
      ['deliveredBy', 'quién entrega el efectivo'],
      ['receivedBy', 'quién recibe el efectivo'],
      ['issueDate', 'la fecha de emisión'],
      ['description', 'el comentario'],
    ] as [string, string][]) {
      if (!String(data[key] ?? '').trim()) {
        throw new BadRequestException(`Indique ${label}`);
      }
    }
    const isUsd = (cr.currency || 'CUP') === 'USD';
    const rate = isUsd ? Number(data.exchangeRate) : 1;
    if (isUsd && !(rate > 1)) {
      throw new BadRequestException(`La caja ${cr.registerCode} es en USD: indique la tasa de cambio`);
    }
    const issueDate = String(data.issueDate).substring(0, 10);
    const docLabel = kind === 'apertura' ? 'Apertura de fondo' : 'Reposición de fondo';

    // 4) Movimiento de Caja (el saldo sube por el recibo).
    const cmRepo = manager.getRepository(CashMovement);
    cr.currentBalance = Math.round((balance + amount) * 100) / 100;
    await manager.getRepository(CashRegister).save(cr);
    const cm = await cmRepo.save(
      cmRepo.create({
        movementNumber: await this.sequenceService.nextFormatted(companyId, 'cash-movement', 'CAJ', { manager }),
        movementDate: data.movementDate || new Date(issueDate),
        movementType: 'income' as const,
        amount,
        balanceAfter: Number(cr.currentBalance),
        description: `${docLabel} ${cr.registerCode} - ${String(data.description).trim()}`,
        documentType: 'recibo_ingreso' as const,
        fundReceiptKind: kind,
        receiptNumber: await this.sequenceService.nextFormatted(
          companyId, 'cash-doc-recibo_ingreso', 'RI', { year: 0, padding: 6, manager },
        ),
        issueDate,
        deliveredBy: String(data.deliveredBy).trim(),
        receivedBy: String(data.receivedBy).trim(),
        exchangeRate: rate,
        // Snapshot contable: la cuenta del banco al momento del asiento.
        counterpartAccount: this.bankAccountingCode(ba),
        counterpartSubaccount: null,
        counterpartyName: null,
        bankAccountId: ba.id,
        bankDocumentNumber: String(data.bankDocumentNumber).trim(),
        bankTransactionId: null, // se enlaza tras crear el comprobante bancario
        cashRegisterId: cr.id,
        companyId,
      }),
    );

    // 5) Comprobante bancario (egreso): baja el auxiliar del banco.
    //    sourceModule 'cash' → NO dispara el flujo petty (ya protegido arriba).
    const bankTx = await this.createBankTransaction(
      companyId,
      {
        bankAccountId: ba.id,
        transactionType: 'debit',
        transactionCode: 'Otros pagos',
        counterpartConceptCode: FUND_RECEIPT_CONCEPT[kind],
        amount,
        currency: ba.currency,
        exchangeRate: isUsd ? rate : 1,
        transactionDate: issueDate,
        description: `Fondeo de fondo ${cr.registerCode} - ${cm.receiptNumber}`,
        referenceNumber: cm.movementNumber,
        counterpartyName: data.deliveredBy || null,
        cashRegisterId: cr.id,
        sourceModule: 'cash',
        notes: `Doc. bancario: ${String(data.bankDocumentNumber).trim()} - ${String(data.description).trim()}`,
      },
      manager,
    );

    // 6) Enlazar movimiento ↔ comprobante bancario y generar el asiento.
    cm.bankTransactionId = bankTx.id;
    await cmRepo.save(cm);
    await this.createCashReceiptVoucher(companyId, cm, cr, manager);

    return { cashMovement: cm, cashRegister: cr, bankTransaction: bankTx, suggestedAmount: suggested };
  }  

  /**
   * Liquida una o varias CxC del mismo cliente a partir de un comprobante bancario de ingreso.
   *
   * - Valida que las obligaciones existan, sean del mismo cliente y estén pendientes.
   * - Valida que el monto no exceda el saldo pendiente.
   * - Crea el `Payment` (ligado por `referenceNumber` al comprobante).
   * - Actualiza paidAmount / balanceAmount / status / lastPaymentDate.
   * - Sincroniza el estado de la factura origen (la marca como pagada).
   * - Genera el voucher contable (Débito Banco / Crédito CxC).
   *
   * Todo dentro del `manager` de la transacción del llamador.
   */
  private async settleReceivableFromBankTransaction(
    companyId: number,
    bankTx: BankTransaction,
    data: any,
    manager: EntityManager,
  ): Promise<void> {
       const arRepo = manager.getRepository(AccountReceivable);
    const paymentRepo = manager.getRepository(Payment);

    // Acepta ID simple o array de IDs (multi-liquidación).
    const arIds = Array.isArray(data.accountReceivableIds) && data.accountReceivableIds.length
      ? data.accountReceivableIds
      : data.accountReceivableId ? [data.accountReceivableId] : [];
    if (!arIds.length) {
      throw new BadRequestException('Seleccione la obligación de cobro a liquidar');
    }

    const amount = Number(bankTx.amount);
    const allocations = await this.resolveObligationAllocations(
      companyId, arIds, undefined, amount, manager,
    );
    const firstAr = allocations[0].ar!;

    const paymentNumber = await this.sequenceService.nextFormatted(
      companyId,
      'payment',
      'PAG',
      { manager },
    );

    const payment = paymentRepo.create({
      companyId,
      paymentNumber,
      paymentDate: bankTx.transactionDate,
      paymentType: 'receivable' as any,
      paymentMethod: 'bank_transfer' as any,
      amount,
      currency: bankTx.currency,
      exchangeRate: bankTx.exchangeRate,
      description: `Cobro desde comprobante ${bankTx.transactionNumber}`,
      referenceNumber: bankTx.transactionNumber,
      bankAccountId: bankTx.bankAccountId,
      accountReceivableId: firstAr.id,
      status: 'completed' as any,
    } as Partial<Payment>);
    await paymentRepo.save(payment);

    // Guardar allocations y aplicar cada porción a su CxC.
    // En serie para que createdAt conserve el orden de selección.
    const allocRepo = manager.getRepository(PaymentAllocation);
    const counterpartAllocations: NonNullable<PaymentVoucherExtras['counterpartAllocations']> = [];
    for (const a of allocations) {
      const ar = a.ar!;
      await allocRepo.save(
        allocRepo.create({
          paymentId: payment.id,
          companyId,
          accountReceivableId: ar.id,
          amount: a.amount,
        }),
      );
      await this.applyObligationPortion(
        companyId,
        payment,
        { accountReceivableId: ar.id, amount: a.amount },
        manager,
      );

      let subName: string | undefined;
      if (ar.receivableSubaccount) {
        const sub = await manager.getRepository(Account).findOneBy({
          companyId,
          code: ar.receivableSubaccount,
        });
        subName = sub?.name;
      }
      counterpartAllocations.push({
        accountCode: ar.thirdPartyType === 'worker' ? '334' : '135',
        subaccountCode: ar.receivableSubaccount || null,
        subaccountName: subName,
        amount: a.amount,
        reference: this.receivableReference(ar),
      });
    }

    try {
      await this.createPaymentVoucher(
        companyId,
        payment,
        {
          paymentType: 'receivable',
          paymentMethod: 'bank_transfer',
          amount,
          paymentDate: bankTx.transactionDate,
          description: this.receivablePaymentDescription(firstAr, bankTx.transactionNumber),
          counterpartReference: this.receivableReference(firstAr),
          performedBy: 'Sistema',
        },
        manager,
        { counterpartAllocations },
      );
    } catch (error) {
      this.logger.error(
        `Error generando voucher para Payment ${payment.paymentNumber}: ` +
          `${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    }

    this.logger.log(
      `${arIds.length} CxC liquidadas por $${amount.toFixed(2)} desde ` +
        `BankTransaction ${bankTx.transactionNumber}`,
    );  
  }

  /**
   * Liquida una o varias CxP del mismo proveedor a partir de un comprobante bancario de egreso
   * (concepto 21). Es el equivalente de
   * {@link settleReceivableFromBankTransaction} para obligaciones de pago:
   * crea el `Payment` ligado por `referenceNumber` al comprobante, rebaja la
   * obligación y genera el voucher contable (Débito CxP / Crédito Banco).
   */
  private async settlePayableFromBankTransaction(
    companyId: number,
    bankTx: BankTransaction,
    data: any,
    manager: EntityManager,
  ): Promise<void> {
        const apRepo = manager.getRepository(AccountPayable);
    const paymentRepo = manager.getRepository(Payment);

    // Acepta ID simple o array de IDs (multi-liquidación).
    const apIds = Array.isArray(data.accountPayableIds) && data.accountPayableIds.length
      ? data.accountPayableIds
      : data.accountPayableId ? [data.accountPayableId] : [];
    if (!apIds.length) {
      throw new BadRequestException('Seleccione la obligación de pago a liquidar');
    }

    const amount = Number(bankTx.amount);
    const allocations = await this.resolveObligationAllocations(
      companyId, undefined, apIds, amount, manager,
    );
    const firstAp = allocations[0].ap!;

    const paymentNumber = await this.sequenceService.nextFormatted(
      companyId,
      'payment',
      'PAG',
      { manager },
    );

    const payment = paymentRepo.create({
      companyId,
      paymentNumber,
      paymentDate: bankTx.transactionDate,
      paymentType: 'payable' as any,
      paymentMethod: 'bank_transfer' as any,
      amount,
      currency: bankTx.currency,
      exchangeRate: bankTx.exchangeRate,
      description: `Pago desde comprobante ${bankTx.transactionNumber}`,
      referenceNumber: bankTx.transactionNumber,
      bankAccountId: bankTx.bankAccountId,
      accountPayableId: firstAp.id,
      status: 'completed' as any,
    } as Partial<Payment>);
    await paymentRepo.save(payment);

    // Guardar allocations y aplicar cada porción a su CxP.
    // En serie para que createdAt conserve el orden de selección.
    const allocRepo = manager.getRepository(PaymentAllocation);
    const counterpartAllocations: NonNullable<PaymentVoucherExtras['counterpartAllocations']> = [];
    for (const a of allocations) {
      const ap = a.ap!;
      await allocRepo.save(
        allocRepo.create({
          paymentId: payment.id,
          companyId,
          accountPayableId: ap.id,
          amount: a.amount,
        }),
      );
      await this.applyObligationPortion(
        companyId,
        payment,
        { accountPayableId: ap.id, amount: a.amount },
        manager,
      );
          counterpartAllocations.push({
        accountCode: ap.accountCode || undefined,
        subaccountCode: ap.counterpartSubaccount || null,
        amount: a.amount,
        reference: ap.supplierNit || ap.supplierName,
      });
    }

    try {
      await this.createPaymentVoucher(
        companyId,
        payment,
        {
          paymentType: 'payable',
          paymentMethod: 'bank_transfer',
          amount,
          paymentDate: bankTx.transactionDate,
          description: `Pago CxP ${firstAp.apNumber} (comp. ${bankTx.transactionNumber})`,
          counterpartReference: firstAp.supplierNit || firstAp.supplierName,
          bankAccountId: bankTx.bankAccountId,
          performedBy: 'Sistema',
        },
        manager,
        { counterpartAllocations },
      );
    } catch (error) {
      this.logger.error(
        `Error generando voucher para Payment ${payment.paymentNumber}: ` +
          `${error instanceof Error ? error.message : String(error)}`,
      );
      throw error;
    }

    this.logger.log(
      `${apIds.length} CxP liquidadas por $${amount.toFixed(2)} desde ` +
        `BankTransaction ${bankTx.transactionNumber}`,
    );
    
  }
  /**
   * Comprobante contable de una Carga Inicial: lleva a Contabilidad el saldo
   * que el negocio ya tenía en el banco antes de comenzar a usar el sistema.
   *   Ingreso → Débito: cuenta contable del banco · Crédito: contrapartida.
   */
  private async createOpeningEntryVoucher(
    companyId: number,
    tx: BankTransaction,
    manager: EntityManager,
  ): Promise<void> {
    if (!tx.counterpartyAccount) {
      throw new BadRequestException('Seleccione una cuenta contable para la Carga Inicial');
    }
    const ba = await manager.getRepository(BankAccount).findOneBy({ id: tx.bankAccountId, companyId });
    if (!ba) throw new NotFoundException('Cuenta bancaria no encontrada');

    const bankAccountCode = this.bankAccountingCode(ba);

    // Contabilidad se lleva en CUP: las cuentas en USD se convierten a la tasa
    // indicada en la Carga Inicial.
    const isUsd = ba.currency === 'USD';
    const rate = isUsd ? Number(tx.exchangeRate) : 1;
    if (isUsd && !(rate > 1)) {
      throw new BadRequestException(
        `La Carga Inicial ${tx.transactionNumber} es de una cuenta en USD: indique la tasa de cambio`,
      );
    }
    const amount = Math.round(Number(tx.amount) * rate * 100) / 100;
    const isCredit = tx.transactionType === 'credit';
    const bankLabel = `${ba.bankName} - ${ba.accountNumber}`;
    const bankLine = {
      accountCode: bankAccountCode,
      debit: isCredit ? amount : 0,
      credit: isCredit ? 0 : amount,
      description: isUsd
        ? `Carga inicial ${bankLabel} (${Number(tx.amount).toFixed(2)} USD x ${rate})`
        : `Carga inicial ${bankLabel}`,
    };
    const counterpartLine = {
      accountCode: tx.counterpartyAccount,
      debit: isCredit ? 0 : amount,
      credit: isCredit ? amount : 0,
      description: tx.notes || `Carga inicial ${bankLabel}`,
      ...(tx.incomeSubaccount ? { subaccountCode: tx.incomeSubaccount, subaccountName: tx.incomeSubaccountName } : {}),
    };

    await this.voucherService.createVoucherFromModule(
      companyId,
      'finance',
      tx.id,
      {
        date: tx.transactionDate,
        description: `Carga inicial ${tx.transactionNumber} - ${bankLabel}`,
        type: 'ajuste',
        reference: tx.transactionNumber,
        createdBy: 'Sistema',
        lines: isCredit ? [bankLine, counterpartLine] : [counterpartLine, bankLine],
      },
      manager,
    );
  }

  /**
   * Valida los conceptos con cuenta de ingreso del nomenclador: el 19
   * (Ingresos por Pago en Línea) pide además la cuenta de gasto de la
   * comisión; el 22 (Ingresos de comedores) y el 23 (Ingresos de cafetería)
   * solo la cuenta de ingreso y, opcionalmente, su subcuenta.
   */
  private async validateOnlinePayment(companyId: number, data: any, conceptCode: string) {
    // Concepto 19 (Pago en Línea): la cuenta de ingreso queda fijada en la
    // 900 y la de gasto (comisión) en la 835; el usuario elige las
    // subcuentas de ambas. El 22 propone la 950 y el 23 deja libre la
    // cuenta de ingreso; en ambos se puede elegir su subcuenta.
        const requireFee = conceptCode === ONLINE_PAYMENT_CONCEPT;
    const fixedAccount = FIXED_INCOME_ACCOUNT[conceptCode];
    const incomeAccount = fixedAccount
      ?? (String(data.incomeAccount ?? '').trim() || DEFAULT_INCOME_ACCOUNT[conceptCode] || '');
    const incomeSubaccount = String(data.incomeSubaccount ?? '').trim() || null;
    const feeAccount = requireFee ? ONLINE_PAYMENT_FEE_ACCOUNT : null;
    let feeSubaccount = requireFee ? String(data.feeSubaccount ?? '').trim() || null : null;
    const incomeAmount = Math.round(Number(data.incomeAmount) * 100) / 100;
    const feeAmount = requireFee ? Math.round(Number(data.feeAmount || 0) * 100) / 100 : 0;

    if (!incomeAccount) throw new BadRequestException('Seleccione la cuenta de ingreso');
    if (!(incomeAmount > 0)) throw new BadRequestException('Indique el importe del ingreso');
    if (requireFee) {
      if (!feeAccount) throw new BadRequestException('Seleccione la cuenta de gasto de la comisión');
      if (feeAmount < 0) throw new BadRequestException('La comisión no puede ser negativa');
      if (feeAmount >= incomeAmount) {
        throw new BadRequestException('La comisión debe ser menor que el importe del ingreso');
      }
    }

    const accountRepo = this.dataSource.getRepository(Account);
    const checks: [string, string, string][] = [[incomeAccount, 'income', 'de ingreso']];
    if (feeAccount) checks.push([feeAccount, 'expense', 'de gasto']);
    for (const [code, type, label] of checks) {
      const account = await accountRepo.findOneBy({ companyId, code });
      if (!account) {
        throw new BadRequestException(`La cuenta ${code} no existe en el nomenclador de la empresa`);
      }
      if (account.type !== type) {
        throw new BadRequestException(`La cuenta ${code} - ${account.name} no es una cuenta ${label}`);
      }
    }

    // Las subcuentas son cuentas de nivel 4 del nomenclador (`<cuenta>-<sufijo>`).
    const subaccountName = async (subCode: string | null, parentCode: string) => {
      if (!subCode) return null;
      const sub = await accountRepo.findOneBy({ companyId, code: subCode });
      if (!sub || sub.parentCode !== parentCode) {
        throw new BadRequestException(`La subcuenta ${subCode} no existe o no pertenece a la ${parentCode}`);
      }
      return sub.name;
    };

    // Si la 835 está subdividida y no se eligió subcuenta, la comisión va a
    // la 835-0010 (Gastos por comisiones bancarias).
    if (feeAccount && !feeSubaccount) {
      const defaultFee = await accountRepo.findOneBy({ companyId, code: ONLINE_PAYMENT_DEFAULT_FEE_SUBACCOUNT });
      if (defaultFee) feeSubaccount = defaultFee.code;
    }

    const incomeSubaccountName = await subaccountName(incomeSubaccount, incomeAccount);
    const feeSubaccountName = feeAccount ? await subaccountName(feeSubaccount, feeAccount) : null;

    return { incomeAccount, incomeAmount, feeAccount, feeAmount, incomeSubaccount, incomeSubaccountName, feeSubaccount, feeSubaccountName };
  }

    /**
   * Conceptos de egreso con comisión bancaria (36 Liquidaciones de nómina):
   * el monto del comprobante es el total que sale del banco (nómina +
   * comisión); la nómina es `amount - feeAmount` y se debita a la 455
   * (o el mapping PAYROLL_PAYMENT). La comisión va a la 835, cuenta fija
   * como en el concepto 19; el usuario elige la subcuenta.
   */
  private async validateExpenseCommission(companyId: number, data: any) {
    const totalAmount = Math.round(Number(data.amount) * 100) / 100;
    const feeAmount = Math.round(Number(data.feeAmount || 0) * 100) / 100;
    if (!(totalAmount > 0)) {
      throw new BadRequestException('Indique el importe del pago');
    }
    if (feeAmount < 0) {
      throw new BadRequestException('La comisión no puede ser negativa');
    }
    if (feeAmount >= totalAmount) {
      throw new BadRequestException('La comisión debe ser menor que el importe del pago');
    }

    const accountRepo = this.dataSource.getRepository(Account);
    const feeAccount = await accountRepo.findOneBy({ companyId, code: EXPENSE_FEE_ACCOUNT });
    if (!feeAccount) {
      throw new BadRequestException(`La cuenta ${EXPENSE_FEE_ACCOUNT} no existe en el nomenclador de la empresa`);
    }
    if (feeAccount.type !== 'expense') {
      throw new BadRequestException(`La cuenta ${EXPENSE_FEE_ACCOUNT} - ${feeAccount.name} no es una cuenta de gasto`);
    }

    let feeSubaccount = String(data.feeSubaccount ?? '').trim() || null;
    // Si la 835 está subdividida y no se eligió subcuenta, la comisión va a
    // la 835-0010 (Gastos por comisiones bancarias), igual que en el 19.
    if (feeAmount > 0 && !feeSubaccount) {
      const defaultFee = await accountRepo.findOneBy({ companyId, code: ONLINE_PAYMENT_DEFAULT_FEE_SUBACCOUNT });
      if (defaultFee) feeSubaccount = defaultFee.code;
    }
    let feeSubaccountName: string | null = null;
    if (feeSubaccount) {
      const sub = await accountRepo.findOneBy({ companyId, code: feeSubaccount });
      if (!sub || sub.parentCode !== EXPENSE_FEE_ACCOUNT) {
        throw new BadRequestException(`La subcuenta ${feeSubaccount} no existe o no pertenece a la ${EXPENSE_FEE_ACCOUNT}`);
      }
      feeSubaccountName = sub.name;
    }

    return {
      feeAccount: EXPENSE_FEE_ACCOUNT,
      feeAmount: feeAmount > 0 ? feeAmount : null,
      feeSubaccount,
      feeSubaccountName,
    };
  }

  /**
   * Comprobante del concepto 19 (Ingresos por Pago en Línea). El banco
   * descuenta su comisión del cobro, por lo que:
   *   Débito:  cuenta del banco (neto) + cuenta de gasto (comisión)
   *   Crédito: cuenta de ingreso (importe bruto)
   */
  /**
   * Comprobante de los conceptos anticipados 26/27:
   *   26 Cobro anticipado  → Débito banco / Crédito contrapartida (430 + subcuenta)
   *   27 Pago anticipado   → Débito contrapartida / Crédito banco
   */
  private async createAdvanceVoucher(
    companyId: number,
    tx: BankTransaction,
    manager: EntityManager,
  ): Promise<void> {
    // El 26 siempre acredita la 430 (Cobros anticipados); el 27 debita la
    // cuenta elegida por el usuario.
    const counterpartCode =
      tx.counterpartConceptCode === '26' ? '430' : tx.counterpartyAccount;
    if (!counterpartCode) {
      throw new BadRequestException('Indique la cuenta contable de la contrapartida');
    }
    const ba = await manager.getRepository(BankAccount).findOneBy({ id: tx.bankAccountId, companyId });
    if (!ba) throw new NotFoundException('Cuenta bancaria no encontrada');
    const bankAccountCode = this.bankAccountingCode(ba);

    const isUsd = ba.currency === 'USD';
    const rate = isUsd ? Number(tx.exchangeRate) : 1;
    if (isUsd && !(rate > 1)) {
      throw new BadRequestException(
        `El comprobante ${tx.transactionNumber} es de una cuenta en USD: indique la tasa de cambio`,
      );
    }
    const isCredit = tx.transactionType === 'credit';
    const amount = Math.round(Number(tx.amount) * rate * 100) / 100;
    const bankLabel = `${ba.bankName} - ${ba.accountNumber}`;
    const concept = tx.counterpartConceptCode
      ? await this.findOneCounterpartConcept(tx.counterpartConceptCode)
      : null;
    const conceptName = concept?.name || 'Anticipado';

    const subaccountFields = tx.incomeSubaccount
      ? { subaccountCode: tx.incomeSubaccount, subaccountName: tx.incomeSubaccountName }
      : {};

    await this.voucherService.createVoucherFromModule(
      companyId,
      'finance',
      tx.id,
      {
        date: tx.transactionDate,
        description: `${conceptName} ${tx.transactionNumber} - ${bankLabel}`,
        type: 'ajuste',
        reference: tx.transactionNumber,
        createdBy: 'Sistema',
        lines: [
          {
            accountCode: bankAccountCode,
            debit: isCredit ? amount : 0,
            credit: isCredit ? 0 : amount,
            description: `${conceptName} ${bankLabel}`,
          },
          {
            accountCode: counterpartCode,
            debit: isCredit ? 0 : amount,
            credit: isCredit ? amount : 0,
            description: tx.notes || `${conceptName} ${tx.transactionNumber}`,
            ...subaccountFields,
          },
        ],
      },
      manager,
    );
  }

  private async createOnlinePaymentVoucher(
    companyId: number,
    tx: BankTransaction,
    manager: EntityManager,
  ): Promise<void> {
    if (!tx.incomeAccount) {
      throw new BadRequestException('Indique la cuenta de ingreso');
    }
    const ba = await manager.getRepository(BankAccount).findOneBy({ id: tx.bankAccountId, companyId });
    if (!ba) throw new NotFoundException('Cuenta bancaria no encontrada');
    const bankAccountCode = this.bankAccountingCode(ba);
    const concept = tx.counterpartConceptCode
      ? await this.findOneCounterpartConcept(tx.counterpartConceptCode)
      : null;
    const conceptName = concept?.name || 'Ingreso por pago en línea';

    const isUsd = ba.currency === 'USD';
    const rate = isUsd ? Number(tx.exchangeRate) : 1;
    if (isUsd && !(rate > 1)) {
      throw new BadRequestException(
        `El comprobante ${tx.transactionNumber} es de una cuenta en USD: indique la tasa de cambio`,
      );
    }
    const toCup = (v: number) => Math.round(Number(v) * rate * 100) / 100;
    const income = toCup(Number(tx.incomeAmount));
    const fee = toCup(Number(tx.feeAmount || 0));
    const net = Math.round((income - fee) * 100) / 100;

    const bankLabel = `${ba.bankName} - ${ba.accountNumber}`;
    const customer = tx.counterpartyName || null;
    const lines: any[] = [
      {
        accountCode: bankAccountCode,
        debit: net,
        credit: 0,
        description: `${conceptName} neto ${bankLabel}`,
      },
    ];
    if (fee > 0 && tx.feeAccount) {
      lines.push({
        accountCode: tx.feeAccount,
        debit: fee,
        credit: 0,
        description: `Comisión bancaria ${tx.transactionNumber}`,
        ...(tx.feeSubaccount ? { subaccountCode: tx.feeSubaccount, subaccountName: tx.feeSubaccountName } : {}),
      });
    }
    lines.push({
      accountCode: tx.incomeAccount,
      debit: 0,
      credit: income,
      description: tx.notes || `${conceptName} ${tx.transactionNumber}`,
      reference: customer,
      ...(tx.incomeSubaccount ? { subaccountCode: tx.incomeSubaccount, subaccountName: tx.incomeSubaccountName } : {}),
    });

    await this.voucherService.createVoucherFromModule(
      companyId,
      'finance',
      tx.id,
      {
        date: tx.transactionDate,
        description: `${conceptName} ${tx.transactionNumber}${customer ? ` - ${customer}` : ''}`,
        type: 'recibo',
        reference: tx.transactionNumber,
        createdBy: 'Sistema',
        lines,
      },
      manager,
    );
  }
  
    /**
   * Comprobante del concepto 36 (Liquidaciones de nómina). El banco paga la
   * nómina más la comisión que cobra aparte, por lo que:
   *   Débito:  Nóminas por pagar (neto = monto − comisión) + 835 (comisión)
   *   Crédito: cuenta contable del banco (monto total)
   */
  private async createPayrollSettlementVoucher(
    companyId: number,
    tx: BankTransaction,
    manager: EntityManager,
  ): Promise<void> {
    const ba = await manager.getRepository(BankAccount).findOneBy({ id: tx.bankAccountId, companyId });
    if (!ba) throw new NotFoundException('Cuenta bancaria no encontrada');
    const bankAccountCode = this.bankAccountingCode(ba);

    // La cuenta de nóminas por pagar es la del mapping PAYROLL_PAYMENT
    // (455 por defecto), la misma que usa el pago de nómina desde RRHH.
    const payrollAccount =
      (await this.accountMappingService.getAccountForMapping(companyId, MappingType.PAYROLL_PAYMENT)) ||
      PAYROLL_PAYABLE_FALLBACK;

    const isUsd = ba.currency === 'USD';
    const rate = isUsd ? Number(tx.exchangeRate) : 1;
    if (isUsd && !(rate > 1)) {
      throw new BadRequestException(
        `El comprobante ${tx.transactionNumber} es de una cuenta en USD: indique la tasa de cambio`,
      );
    }
    const toCup = (v: number) => Math.round(Number(v) * rate * 100) / 100;
    const total = toCup(Number(tx.amount));
    const fee = toCup(Number(tx.feeAmount || 0));
    const payroll = Math.round((total - fee) * 100) / 100;

    if (!(payroll > 0)) {
      throw new BadRequestException(
        `El comprobante ${tx.transactionNumber}: la comisión no puede ser mayor o igual que el importe`,
      );
    }

    const bankLabel = `${ba.bankName} - ${ba.accountNumber}`;
    const lines: any[] = [
      {
        accountCode: payrollAccount,
        debit: payroll,
        credit: 0,
        description: `Liquidación nómina ${tx.transactionNumber}`,
      },
    ];
    if (fee > 0 && tx.feeAccount) {
      lines.push({
        accountCode: tx.feeAccount,
        debit: fee,
        credit: 0,
        description: `Comisión bancaria ${tx.transactionNumber}`,
        ...(tx.feeSubaccount
          ? { subaccountCode: tx.feeSubaccount, subaccountName: tx.feeSubaccountName }
          : {}),
      });
    }
    lines.push({
      accountCode: bankAccountCode,
      debit: 0,
      credit: total,
      description: `Pago nómina ${bankLabel}`,
    });

    const concept = tx.counterpartConceptCode
      ? await this.findOneCounterpartConcept(tx.counterpartConceptCode)
      : null;
    const conceptName = concept?.name || 'Liquidación de nómina';

    await this.voucherService.createVoucherFromModule(
      companyId,
      'finance',
      tx.id,
      {
        date: tx.transactionDate,
        description: `${conceptName} ${tx.transactionNumber} - ${bankLabel}`,
        type: 'nomina',
        reference: tx.transactionNumber,
        createdBy: 'Sistema',
        lines,
      },
      manager,
    );
  }

    /**
   * Cuenta del gasto por cargos bancarios: la subcuenta 835-0010 si existe;
   * si la empresa no la creó, se usa la 835 directamente.
   */
  private async bankChargeAccountCode(companyId: number): Promise<string> {
    const accountRepo = this.dataSource.getRepository(Account);
    const sub = await accountRepo.findOneBy({ companyId, code: BANK_CHARGE_ACCOUNT });
    if (sub) return sub.code;
    const parent = await accountRepo.findOneBy({ companyId, code: BANK_CHARGE_FALLBACK_ACCOUNT });
    if (!parent || parent.type !== 'expense') {
      throw new BadRequestException(
        `La cuenta ${BANK_CHARGE_FALLBACK_ACCOUNT} no existe o no es de gasto en el nomenclador de la empresa`,
      );
    }
    return parent.code;
  }

  /**
   * Comprobante del concepto 30 (Intereses y Comisiones Bancarias): el banco
   * carga su comisión dentro del mismo egreso, por lo que:
   *   Débito:  cuenta de gasto bancario (835-0010 por defecto)
   *   Crédito: cuenta contable del banco (monto total)
   */
  private async createBankChargeVoucher(
    companyId: number,
    tx: BankTransaction,
    manager: EntityManager,
  ): Promise<void> {
    const ba = await manager.getRepository(BankAccount).findOneBy({ id: tx.bankAccountId, companyId });
    if (!ba) throw new NotFoundException('Cuenta bancaria no encontrada');
    const bankAccountCode = this.bankAccountingCode(ba);

    const chargeAccount = tx.counterpartyAccount || (await this.bankChargeAccountCode(companyId));

    const isUsd = ba.currency === 'USD';
    const rate = isUsd ? Number(tx.exchangeRate) : 1;
    if (isUsd && !(rate > 1)) {
      throw new BadRequestException(
        `El comprobante ${tx.transactionNumber} es de una cuenta en USD: indique la tasa de cambio`,
      );
    }
    const amount = Math.round(Number(tx.amount) * rate * 100) / 100;

    const bankLabel = `${ba.bankName} - ${ba.accountNumber}`;
    const concept = tx.counterpartConceptCode
      ? await this.findOneCounterpartConcept(tx.counterpartConceptCode)
      : null;
    const conceptName = concept?.name || 'Comisión bancaria';

    await this.voucherService.createVoucherFromModule(
      companyId,
      'finance',
      tx.id,
      {
        date: tx.transactionDate,
        description: `${conceptName} ${tx.transactionNumber} - ${bankLabel}`,
        type: 'ajuste',
        reference: tx.transactionNumber,
        createdBy: 'Sistema',
        lines: [
          {
            accountCode: chargeAccount,
            debit: amount,
            credit: 0,
            description: `${conceptName} ${tx.transactionNumber}`,
          },
          {
            accountCode: bankAccountCode,
            debit: 0,
            credit: amount,
            description: `Cargo bancario ${bankLabel}`,
          },
        ],
      },
      manager,
    );
  }


    /**
   * Valida que la cuenta deudora del concepto 94 sea la 161 (Anticipos a
   * Justificar) o una de sus subcuentas.
   */
  private async assertDietAdvanceAccount(
    companyId: number,
    accountCode: any,
    manager: EntityManager,
  ): Promise<void> {
    const code = String(accountCode ?? '').trim();
    if (!code) {
      throw new BadRequestException(
        'Seleccione la subcuenta de Anticipos a Justificar (161) para el anticipo de dietas',
      );
    }
    const account = await manager
      .getRepository(Account)
      .findOneBy({ companyId, code });
    const belongs =
      !!account &&
      (code === DIET_ADVANCE_ACCOUNT || account.parentCode === DIET_ADVANCE_ACCOUNT);
    if (!belongs) {
      throw new BadRequestException(
        `La cuenta ${code} no existe o no pertenece a la ${DIET_ADVANCE_ACCOUNT} — Anticipos a Justificar`,
      );
    }
  }

  /**
   * Comprobante del concepto 94 (Anticipo de dietas):
   *   Débito:  subcuenta de la 161 — Anticipos a Justificar (dietas del trabajador)
   *   Crédito: cuenta contable del banco (monto total)
   */
  private async createDietAdvanceVoucher(
    companyId: number,
    tx: BankTransaction,
    manager: EntityManager,
  ): Promise<void> {
    if (!tx.counterpartyAccount) {
      throw new BadRequestException('Seleccione la subcuenta de Anticipos a Justificar (161)');
    }
    const ba = await manager.getRepository(BankAccount).findOneBy({ id: tx.bankAccountId, companyId });
    if (!ba) throw new NotFoundException('Cuenta bancaria no encontrada');
    const bankAccountCode = this.bankAccountingCode(ba);

    const isUsd = ba.currency === 'USD';
    const rate = isUsd ? Number(tx.exchangeRate) : 1;
    if (isUsd && !(rate > 1)) {
      throw new BadRequestException(
        `El comprobante ${tx.transactionNumber} es de una cuenta en USD: indique la tasa de cambio`,
      );
    }
    const amount = Math.round(Number(tx.amount) * rate * 100) / 100;

    const bankLabel = `${ba.bankName} - ${ba.accountNumber}`;
    const concept = tx.counterpartConceptCode
      ? await this.findOneCounterpartConcept(tx.counterpartConceptCode)
      : null;
    const conceptName = concept?.name || 'Anticipo de dietas';

    const dietAccount = await manager
      .getRepository(Account)
      .findOneBy({ companyId, code: tx.counterpartyAccount });

    await this.voucherService.createVoucherFromModule(
      companyId,
      'finance',
      tx.id,
      {
        date: tx.transactionDate,
        description: `${conceptName} ${tx.transactionNumber} - ${bankLabel}`,
        type: 'ajuste',
        reference: tx.transactionNumber,
        createdBy: 'Sistema',
        lines: [
          {
            accountCode: tx.counterpartyAccount,
            debit: amount,
            credit: 0,
            description: `${conceptName} ${tx.transactionNumber}${tx.counterpartyName ? ` - ${tx.counterpartyName}` : ''}`,
            ...(dietAccount ? { subaccountCode: dietAccount.code, subaccountName: dietAccount.name } : {}),
          },
          {
            accountCode: bankAccountCode,
            debit: 0,
            credit: amount,
            description: `Pago anticipo dietas ${bankLabel}`,
          },
        ],
      },
      manager,
    );
  }
  /**
   * Comprobante del concepto 38 (transferencias entre cuentas propias):
   *   Débito:  cuenta contable del banco que recibe los fondos
   *   Crédito: cuenta contable del banco que los entrega
   * Un solo comprobante por par; se ancla en el comprobante operado.
   */
  private async createBankTransferVoucher(
    companyId: number,
    tx: BankTransaction,
    txBank: BankAccount,
    counterpart: BankAccount,
    manager: EntityManager,
  ): Promise<void> {
    const isCredit = tx.transactionType === 'credit';
    const debitCode = this.bankAccountingCode(isCredit ? txBank : counterpart);
    const creditCode = this.bankAccountingCode(isCredit ? counterpart : txBank);

    const isUsd = txBank.currency === 'USD';
    const rate = isUsd ? Number(tx.exchangeRate) : 1;
    if (isUsd && !(rate > 1)) {
      throw new BadRequestException(
        `El comprobante ${tx.transactionNumber} es de una cuenta en USD: indique la tasa de cambio`,
      );
    }
    const amount = Math.round(Number(tx.amount) * rate * 100) / 100;

    const txLabel = `${txBank.bankName} - ${txBank.accountNumber}`;
    const cpLabel = `${counterpart.bankName} - ${counterpart.accountNumber}`;
    const [destLabel, srcLabel] = isCredit ? [txLabel, cpLabel] : [cpLabel, txLabel];

    await this.voucherService.createVoucherFromModule(
      companyId,
      'finance',
      tx.id,
      {
        date: tx.transactionDate,
        description: `Transferencia ${tx.transactionNumber} de ${srcLabel} a ${destLabel}`,
        type: 'ajuste',
        reference: tx.transactionNumber,
        createdBy: 'Sistema',
        lines: [
          {
            accountCode: debitCode,
            debit: amount,
            credit: 0,
            description: `Transferencia recibida ${destLabel}`,
          },
          {
            accountCode: creditCode,
            debit: 0,
            credit: amount,
            description: `Transferencia emitida ${srcLabel}`,
          },
        ],
      },
      manager,
    );
  }

  /**
   * Genera el comprobante contable de las Cargas Iniciales registradas antes
   * de que existiera la contabilización automática. Omite las que ya tienen
   * un comprobante vigente y procesa cada una en su propia transacción, de
   * modo que un error (p. ej. período no abierto) no bloquee a las demás.
   */
  async generateMissingOpeningVouchers(companyId: number) {
    const openings = await this.txRepo.find({
      where: { companyId, transactionCode: OPENING_ENTRY_CODE },
      order: { transactionDate: 'ASC' },
    });

    const created: string[] = [];
    const errors: { transactionNumber: string; message: string }[] = [];
    let skipped = 0;

    for (const tx of openings) {
      if (tx.parentTransactionId) continue;
      if (tx.operationStatus === 'cancelled') continue;
      const existing = await this.voucherService.findVouchersBySourceDocumentId(companyId, tx.id, 'finance');
      if (existing.some((v) => v.status !== 'cancelled')) {
        skipped++;
        continue;
      }
      try {
        await this.dataSource.transaction((mgr) => this.createOpeningEntryVoucher(companyId, tx, mgr));
        created.push(tx.transactionNumber);
      } catch (error) {
        errors.push({
          transactionNumber: tx.transactionNumber,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return { created, skipped, errors };
  }

   /**
   * Devuelve las CxC vinculadas al comprobante bancario (vía el `Payment` con
   * `referenceNumber = transactionNumber`). `accountReceivable` conserva la
   * primera por compatibilidad; `payments[]` trae todas las obligaciones.
   * Devuelve `null` si no hay vínculo.
   */
  async getLinkedReceivable(companyId: number, txId: string) {
  const tx = await this.txRepo.findOneBy({ id: txId, companyId });
  if (!tx) throw new NotFoundException('Transacción no encontrada');

  const payment = await this.paymentRepo.findOne({
    where: {
      companyId,
      referenceNumber: tx.transactionNumber,
      paymentType: 'receivable' as any,
    },
    relations: ['allocations', 'allocations.accountReceivable'],
  });
  if (!payment) return null;

      const allocsWithAr = (payment.allocations || []).filter(
    (a) => !!a.accountReceivableId,
  );

     // Pagos antiguos sin allocations: fallback al campo simple.
  if (!allocsWithAr.length && payment.accountReceivableId) {
    const ar = await this.arRepo.findOne({
      where: { id: payment.accountReceivableId, companyId },
    });
    if (!ar) return null;
    return {
      paymentId: payment.id,
      paymentNumber: payment.paymentNumber,
      paymentAmount: Number(payment.amount),
      accountReceivable: ar,
      accountReceivableId: ar.id,
      payments: [
        {
          amount: Number(payment.amount),
          accountReceivable: ar,
          accountReceivableId: ar.id,
        },
      ],
    };
  }

  if (!allocsWithAr.length) return null;


  // Cargar CxC que no vinieron por relations.
  const missingIds = allocsWithAr
    .filter((a) => !a.accountReceivable)
    .map((a) => a.accountReceivableId!)
    .filter((x): x is string => !!x);
  const arById = new Map<string, AccountReceivable>();
  if (missingIds.length) {
    const ars = await this.arRepo.find({
      where: { companyId, id: In(missingIds) },
    });
    for (const ar of ars) arById.set(ar.id, ar);
  }
   const enriched = allocsWithAr
    .map((a) => {
      const ar = a.accountReceivable ?? arById.get(a.accountReceivableId!) ?? null;
      return ar
        ? {
            amount: Number(a.amount),
            accountReceivable: ar,
            accountReceivableId: ar.id,
          }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
    const first = enriched[0];
  return {
    paymentId: payment.id,
    paymentNumber: payment.paymentNumber,
    paymentAmount: Number(payment.amount),
    accountReceivable: first?.accountReceivable ?? null,
    accountReceivableId: first?.accountReceivableId ?? null,
    payments: enriched,
  };
}

  async getLinkedPayable(companyId: number, txId: string) {
  const tx = await this.txRepo.findOneBy({ id: txId, companyId });
  if (!tx) throw new NotFoundException('Transacción no encontrada');

  const payment = await this.paymentRepo.findOne({
    where: {
      companyId,
      referenceNumber: tx.transactionNumber,
      paymentType: 'payable' as any,
    },
    relations: ['allocations', 'allocations.accountPayable'],
  });
  if (!payment) return null;

  const allocsWithAp = (payment.allocations || []).filter(
    (a) => !!a.accountPayableId,
  );

  if (!allocsWithAp.length && payment.accountPayableId) {
    const ap = await this.apRepo.findOne({
      where: { id: payment.accountPayableId, companyId },
    });
    if (!ap) return null;
    return {
      paymentId: payment.id,
      paymentNumber: payment.paymentNumber,
      paymentAmount: Number(payment.amount),
      accountPayable: ap,
      accountPayableId: ap.id,
      payments: [
        {
          amount: Number(payment.amount),
          accountPayable: ap,
          accountPayableId: ap.id,
        },
      ],
    };
  }

  if (!allocsWithAp.length) return null;

  const missingIds = allocsWithAp
    .filter((a) => !a.accountPayable)
    .map((a) => a.accountPayableId!)
    .filter((x): x is string => !!x);
  const apById = new Map<string, AccountPayable>();
  if (missingIds.length) {
    const aps = await this.apRepo.find({
      where: { companyId, id: In(missingIds) },
    });
    for (const ap of aps) apById.set(ap.id, ap);
  }

  const enriched = allocsWithAp
    .map((a) => {
      const ap = a.accountPayable ?? apById.get(a.accountPayableId!) ?? null;
      return ap
        ? {
            amount: Number(a.amount),
            accountPayable: ap,
            accountPayableId: ap.id,
          }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const first = enriched[0];
  return {
    paymentId: payment.id,
    paymentNumber: payment.paymentNumber,
    paymentAmount: Number(payment.amount),
    accountPayable: first?.accountPayable ?? null,
    accountPayableId: first?.accountPayableId ?? null,
    payments: enriched,
  };
}

   /**
   * Revierte el `Payment` de una liquidación de CxC o CxP (una o varias
   * obligaciones vía `payment_allocations`):
   *  - Restaura `paidAmount` / `balanceAmount` / `status` de cada obligación.
   *  - Sincroniza el estado de la factura origen (CxC).
   *  - Cancela los vouchers asociados al `Payment`.
   *  - Elimina las allocations y el `Payment`.
   */
  private async revertLinkedPayment(
  companyId: number,
  payment: Payment,
  manager: EntityManager,
): Promise<void> {
  await this.revertPaymentObligation(companyId, payment, manager);
  await this.cancelPaymentVouchers(companyId, payment, manager);
  // Eliminar allocations antes de borrar el pago (FK con ON DELETE CASCADE,
  // pero lo hacemos explícito para asegurar consistencia si el motor no la aplica).
  await manager.getRepository(PaymentAllocation).delete({ paymentId: payment.id });
  await manager.getRepository(Payment).remove(payment);
}

  private async cancelPaymentVouchers(
    companyId: number,
    payment: Payment,
    manager: EntityManager,
  ): Promise<void> {
    await this.cancelSourceVouchers(companyId, payment.id, `Payment ${payment.paymentNumber}`, manager);
  }

  private async cancelSourceVouchers(
    companyId: number,
    sourceDocumentId: string,
    label: string,
    manager: EntityManager,
  ): Promise<void> {
    await this.cancelFinanceVouchers(companyId, sourceDocumentId, manager, label);
  }

  /**
   * Anula los vouchers vigentes ligados a un documento y devuelve su estado
   * previo, para que una restauración posterior los devuelva a draft o a
   * posted según correspondiera.
   */
  private async cancelFinanceVouchers(
    companyId: number,
    sourceDocumentId: string,
    manager: EntityManager,
    label?: string,
  ): Promise<{ id: string; status: string }[]> {
    const cancelled: { id: string; status: string }[] = [];
    try {
      const vouchers = await this.voucherService.findVouchersBySourceDocumentId(
        companyId,
        sourceDocumentId,
        'finance',
      );
      for (const voucher of vouchers) {
        if (voucher.status === 'cancelled') continue;
        cancelled.push({ id: voucher.id, status: voucher.status });
        await this.voucherService.updateVoucherStatus(
          companyId,
          voucher.id,
          'cancelled',
          manager,
        );
      }
    } catch (error) {
      this.logger.warn(
        `No se pudieron cancelar los vouchers de ${label ?? sourceDocumentId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    return cancelled;
  }

  /**
   * Revierte la obligación (CxC o CxP) que un `Payment` había saldado:
   * restaura `paidAmount` / `balanceAmount` / `status` y, para CxC,
   * sincroniza el estado de la factura origen.
   */
      private async revertPaymentObligation(
    companyId: number,
    payment: Payment,
    manager: EntityManager,
  ): Promise<void> {
    const allocs = await this.loadPaymentAllocations(companyId, payment, manager);
    for (const a of allocs) {
      await this.revertObligationPortion(companyId, a, manager);
    }
  }

  /**
   * Re-aplica la obligación (CxC o CxP) de un `Payment` restaurado: es la
   * operación inversa de {@link revertPaymentObligation}.
   */
    private async applyPaymentObligation(
    companyId: number,
    payment: Payment,
    manager: EntityManager,
  ): Promise<void> {
    const allocs = await this.loadPaymentAllocations(companyId, payment, manager);
    for (const a of allocs) {
      await this.applyObligationPortion(companyId, payment, a, manager);
    }
  }

  /**
   * Anula el voucher vigente de un cobro de CxC y genera uno nuevo con los
   * datos actuales del `Payment` (banco vinculado, importe y fecha).
   */
  /**
   * Liquidación desde Caja con cuenta de contrapartida: datos para conservar
   * en el asiento la cuenta de la caja, la contrapartida con su subcuenta y la
   * tasa. `undefined` si el pago no viene de una liquidación así.
   */
  private async paymentCashSettlementExtras(
    companyId: number,
    payment: Payment,
    manager: EntityManager,
    cashMovement?: CashMovement,
  ): Promise<PaymentVoucherExtras | undefined> {
    const cm =
      cashMovement ??
      (payment.paymentMethod === 'cash'
        ? await manager.getRepository(CashMovement).findOne({ where: { companyId, paymentId: payment.id } })
        : null);
    if (!cm || !CASH_SETTLEMENT_TYPES.has(cm.documentType || '') || !this.hasCashSettlementDoc(cm)) return undefined;
    const cr = await manager.getRepository(CashRegister).findOne({ where: { id: cm.cashRegisterId, companyId } });
    // Fondos antiguos sin cuenta contable: el asiento sigue como antes.
    return cr?.accountingAccount ? this.cashSettlementVoucherExtras(companyId, cr, cm, manager) : undefined;
  }

  /**
   * Liquidación registrada con los datos del documento. La de cobro no lleva
   * contrapartida (acredita la 135); la de pago sí. Las antiguas no los tienen.
   */
    private hasCashSettlementDoc(cm: Pick<CashMovement, 'documentType' | 'counterpartAccount' | 'receiptNumber'>): boolean {
    // Ambas liquidaciones guardan el Nro. de documento; las de pago antiguas
    // además tienen la contrapartida.
    return (
      !!String(cm.receiptNumber ?? '').trim() ||
      !!String(cm.counterpartAccount ?? '').trim()
    );
  }

    private async regenerateReceivablePaymentVoucher(
    companyId: number,
    payment: Payment,
    manager: EntityManager,
    cashMovement?: CashMovement,
  ): Promise<void> {
    const ar = payment.accountReceivableId
      ? await manager.getRepository(AccountReceivable).findOne({
          where: { id: payment.accountReceivableId, companyId },
        })
      : null;

    // Líneas de contrapartida por cada obligación del pago (multi-liquidación).
    const allocs = await this.loadPaymentAllocations(companyId, payment, manager);
    const counterpartAllocations: NonNullable<PaymentVoucherExtras['counterpartAllocations']> = [];
    for (const a of allocs) {
      if (!a.accountReceivableId) continue;
      const arAlloc = await manager.getRepository(AccountReceivable).findOne({
        where: { id: a.accountReceivableId, companyId },
      });
      if (!arAlloc) continue;
      let subName: string | undefined;
      if (arAlloc.receivableSubaccount) {
        const sub = await manager.getRepository(Account).findOneBy({ companyId, code: arAlloc.receivableSubaccount });
        subName = sub?.name;
      }
      counterpartAllocations.push({
        accountCode: arAlloc.thirdPartyType === 'worker' ? '334' : '135',
        subaccountCode: arAlloc.receivableSubaccount || null,
        subaccountName: subName,
        amount: Number(a.amount),
        reference: this.receivableReference(arAlloc),
      });
    }

    const extras = await this.paymentCashSettlementExtras(companyId, payment, manager, cashMovement);
    await this.cancelPaymentVouchers(companyId, payment, manager);
    await this.createPaymentVoucher(
      companyId,
      payment,
      {
        paymentType: 'receivable',
        paymentMethod: payment.paymentMethod || 'bank_transfer',
        amount: Number(payment.amount),
        paymentDate: payment.paymentDate,
        description: ar
          ? this.receivablePaymentDescription(ar, payment.referenceNumber || payment.paymentNumber)
          : payment.description,
        counterpartReference: ar ? this.receivableReference(ar) : undefined,
        bankAccountId: payment.bankAccountId,
        performedBy: 'Sistema',
      },
      manager,
      { ...extras, ...(counterpartAllocations.length ? { counterpartAllocations } : {}) },
    );
  }

  /**
   * Identificación del cliente en el submayor de la 135. Debe coincidir con la
   * que usa el reconocimiento de la CxC al facturar (NIT → id → nombre) para
   * que el cobro, total o parcial, disminuya el saldo del mismo cliente.
   */
  private receivableReference(ar: AccountReceivable): string {
    return ar.customerNit || ar.customerId || ar.customerName;
  }

  /** Descripción del cobro: indica si es parcial y el saldo que queda pendiente. */
  private receivablePaymentDescription(ar: AccountReceivable, document: string): string {
    const balance = Number(ar.balanceAmount);
    return balance > 0.009
      ? `Cobro parcial CxC ${ar.arNumber} (comp. ${document}) - saldo pendiente ${balance.toFixed(2)}`
      : `Cobro CxC ${ar.arNumber} (comp. ${document})`;
  }

  /**
   * Ajusta el monto del `Payment` existente (misma CxP) cuando el usuario solo
   * cambió el importe del comprobante, sin tocar las obligaciones vinculadas.
   */
    private async updateLinkedPayablePaymentAmount(
    companyId: number,
    payment: Payment,
    tx: BankTransaction,
    manager: EntityManager,
  ): Promise<void> {
    const allocs = await this.loadPaymentAllocations(companyId, payment, manager);
    const ids = allocs.map((a) => a.accountPayableId).filter((x): x is string => !!x);
    if (!ids.length) return;

    const paymentRepo = manager.getRepository(Payment);
    const allocRepo = manager.getRepository(PaymentAllocation);
    const newAmount = Number(tx.amount);

    // Revertir porciones actuales y recomputar el reparto con el nuevo total
    // sobre las mismas obligaciones y en el mismo orden.
    await this.revertPaymentObligation(companyId, payment, manager);
    const newAllocs = await this.resolveObligationAllocations(
      companyId, undefined, ids, newAmount, manager,
    );
    await allocRepo.delete({ paymentId: payment.id, companyId });
    for (const a of newAllocs) {
      await allocRepo.save(
        allocRepo.create({
          paymentId: payment.id,
          companyId,
          accountPayableId: a.ap!.id,
          amount: a.amount,
        }),
      );
    }
    payment.amount = newAmount;
    payment.paymentDate = tx.transactionDate;
    await paymentRepo.save(payment);
    for (const a of newAllocs) {
      await this.applyObligationPortion(
        companyId,
        payment,
        { accountPayableId: a.ap!.id, amount: a.amount },
        manager,
      );
    }

    this.logger.log(
      `Payment ${payment.paymentNumber} actualizado a $${newAmount.toFixed(2)} ` +
        `(${ids.length} CxP) desde comprobante ${tx.transactionNumber}`,
    );
  } 

  /**
   * Anula el voucher vigente de un pago de CxP y genera uno nuevo con los
   * datos actuales del `Payment` (banco vinculado, importe y fecha).
   */
    private async regeneratePayablePaymentVoucher(
    companyId: number,
    payment: Payment,
    manager: EntityManager,
    cashMovement?: CashMovement,
  ): Promise<void> {
    const ap = payment.accountPayableId
      ? await manager.getRepository(AccountPayable).findOne({
          where: { id: payment.accountPayableId, companyId },
        })
      : null;

    // Líneas de contrapartida por cada obligación del pago (multi-liquidación).
    const allocs = await this.loadPaymentAllocations(companyId, payment, manager);
    const counterpartAllocations: NonNullable<PaymentVoucherExtras['counterpartAllocations']> = [];
    for (const a of allocs) {
      if (!a.accountPayableId) continue;
      const apAlloc = await manager.getRepository(AccountPayable).findOne({
        where: { id: a.accountPayableId, companyId },
      });
      if (!apAlloc) continue;
          counterpartAllocations.push({
        accountCode: apAlloc.accountCode || undefined,
        subaccountCode: apAlloc.counterpartSubaccount || null,
        amount: Number(a.amount),
        reference: apAlloc.supplierNit || apAlloc.supplierName,
      });
    }

    const extras = await this.paymentCashSettlementExtras(companyId, payment, manager, cashMovement);
    await this.cancelPaymentVouchers(companyId, payment, manager);
    await this.createPaymentVoucher(
      companyId,
      payment,
      {
        paymentType: 'payable',
        paymentMethod: payment.paymentMethod || 'bank_transfer',
        amount: Number(payment.amount),
        paymentDate: payment.paymentDate,
        description: payment.description,
        counterpartAccount: ap?.accountCode || undefined,
        counterpartReference: ap ? ap.supplierNit || ap.supplierName : undefined,
        bankAccountId: payment.bankAccountId,
        performedBy: 'Sistema',
      },
      manager,
      { ...extras, ...(counterpartAllocations.length ? { counterpartAllocations } : {}) },
    );
  }

  /**
   * Ajusta el monto del `Payment` existente (misma CxC) cuando el usuario solo
   * cambió el importe del comprobante, sin tocar la obligación vinculada.
   */
    private async updateLinkedReceivablePaymentAmount(
    companyId: number,
    payment: Payment,
    tx: BankTransaction,
    manager: EntityManager,
  ): Promise<void> {
    const allocs = await this.loadPaymentAllocations(companyId, payment, manager);
    const ids = allocs.map((a) => a.accountReceivableId).filter((x): x is string => !!x);
    if (!ids.length) return;

    const paymentRepo = manager.getRepository(Payment);
    const allocRepo = manager.getRepository(PaymentAllocation);
    const newAmount = Number(tx.amount);

    await this.revertPaymentObligation(companyId, payment, manager);
    const newAllocs = await this.resolveObligationAllocations(
      companyId, ids, undefined, newAmount, manager,
    );
    await allocRepo.delete({ paymentId: payment.id, companyId });
    for (const a of newAllocs) {
      await allocRepo.save(
        allocRepo.create({
          paymentId: payment.id,
          companyId,
          accountReceivableId: a.ar!.id,
          amount: a.amount,
        }),
      );
    }
    payment.amount = newAmount;
    payment.paymentDate = tx.transactionDate;
    await paymentRepo.save(payment);
    for (const a of newAllocs) {
      await this.applyObligationPortion(
        companyId,
        payment,
        { accountReceivableId: a.ar!.id, amount: a.amount },
        manager,
      );
    }

    this.logger.log(
      `Payment ${payment.paymentNumber} actualizado a $${newAmount.toFixed(2)} ` +
        `(${ids.length} CxC) desde comprobante ${tx.transactionNumber}`,
    );
  }

  /**
   * Los comprobantes generados automáticamente por otras operaciones no se
   * editan ni anulan en Finanzas: se corrigen desde la operación de origen
   * (misma regla que `vouchers.source_module !== 'manual'` en Contabilidad).
   * Al anular/eliminar se admite además el origen 'payment', porque la
   * anulación revierte el pago completo con su obligación.
   *
   * Los anticipos (conceptos 26/27) aunque se registran en Finanzas tampoco
   * se anulan aquí: solo se cancelan al liquidarlos contra una obligación
   * del mismo cliente o proveedor.
   */
  private assertBankTransactionMutable(
    tx: BankTransaction,
    action: 'editar' | 'eliminar' | 'anular',
  ): void {
    if (tx.operationStatus === 'cancelled') {
      throw new BadRequestException(
        `El comprobante ${tx.transactionNumber} ya está anulado.`,
      );
    }
    if (tx.reconciled) {
      throw new BadRequestException(
        `No se puede ${action} un comprobante conciliado en banco.`,
      );
    }
    if (
      action !== 'editar' &&
      ADVANCE_CONCEPTS.has(tx.counterpartConceptCode ?? '') &&
      Number(tx.advanceAppliedAmount || 0) > 0.009
    ) {
      throw new BadRequestException(
        `El anticipo ${tx.transactionNumber} tiene liquidaciones aplicadas a ` +
          'obligaciones del tercero; deshágalas antes de anularlo.',
      );
    }
    const source = tx.sourceModule || 'manual';
    if (source === 'manual' || (action !== 'editar' && source === 'payment')) {
      return;
    }
    const origins: Record<string, string> = {
      payment: 'un pago o cobro registrado',
      payroll: 'un pago de nómina',
      'fixed-assets': 'una operación de activos fijos',
      transfer: 'una transferencia entre cuentas (es el espejo)',
      reversal: 'un reverso de comprobante',
      cash: 'un depósito desde Caja',
      finance: 'una cuenta por cobrar/pagar manual',
    };
    throw new BadRequestException(
      `Este comprobante fue generado por ${origins[source] ?? `el módulo "${source}"`} ` +
        `y no puede ${action}se en Finanzas. Anule la operación de origen.`,
    );
  }

  /**
   * Actualiza una transacción bancaria.
   *
   * - Si el `transactionCode` resultante es 'Carga Inicial', exige
   *   `counterpartyAccount` y limpia `counterpartConceptCode`.
   * - En otro caso valida el concepto (si cambió) y limpia `counterpartyAccount`.
   * - Si cambia el `bankAccountId`, revierte el saldo en el banco original,
   *   lo aplica en el nuevo y actualiza `Payment.bankAccountId` si había
   *   un Payment vinculado.
   * - Si cambia el monto con la misma CxC, ajusta `paidAmount`/`balanceAmount`.
   * - Si cambian/quitan las CxC/CxP vinculadas, revierte el `Payment` anterior y, si hay nuevas, crea la liquidación.
   *
   * Todo dentro de una transacción de BD.
   */
  async updateBankTransaction(companyId: number, id: string, data: any) {
    return this.dataSource.transaction(async (manager) => {
      const txRepo = manager.getRepository(BankTransaction);
      const tx = await txRepo.findOneBy({ id, companyId });
      if (!tx) throw new NotFoundException('Transacción no encontrada');

      this.assertBankTransactionMutable(tx, 'editar');

      // Un comprobante ya reversado no puede editarse: su efecto en el saldo
      // quedó fijado por el par original/reverso.
      const reversal = await txRepo.findOneBy({
        parentTransactionId: tx.id,
        companyId,
      });
      if (reversal) {
        throw new BadRequestException(
          `El comprobante ya fue reversado por ${reversal.transactionNumber}; no puede editarse.`,
        );
      }

      const effectiveCode = data.transactionCode ?? tx.transactionCode ?? '';
      const isOpeningEntry = effectiveCode === OPENING_ENTRY_CODE;
      const wasOpeningEntry = tx.transactionCode === OPENING_ENTRY_CODE;
      const wasOnlinePayment = !wasOpeningEntry && INCOME_ACCOUNT_CONCEPTS.has(tx.counterpartConceptCode ?? '');
      const wasBankTransfer = !wasOpeningEntry && tx.counterpartConceptCode === BANK_TRANSFER_CONCEPT;
      const wasAdvance = !wasOpeningEntry && ADVANCE_CONCEPTS.has(tx.counterpartConceptCode ?? '');
      const wasCashDeposit = !wasOpeningEntry && tx.counterpartConceptCode === CASH_DEPOSIT_CONCEPT;
      const wasPayrollFee = !wasOpeningEntry && EXPENSE_FEE_CONCEPTS.has(tx.counterpartConceptCode ?? '');
      const wasBankCharge = !wasOpeningEntry && BANK_CHARGE_CONCEPTS.has(tx.counterpartConceptCode ?? '');
      const wasPettyFund = !wasOpeningEntry && PETTY_FUND_CONCEPTS.has(tx.counterpartConceptCode ?? '');
      const wasDietAdvance = !wasOpeningEntry && DIET_ADVANCE_CONCEPTS.has(tx.counterpartConceptCode ?? '');
      const previousCounterpartyBank = tx.counterpartyBank;
      // Datos que determinan el comprobante contable propio del movimiento
      // (Carga Inicial y pago en línea); si cambian, el comprobante se regenera.
      const voucherSnapshot = (t: BankTransaction) =>
        [
          t.transactionCode, t.counterpartConceptCode, t.bankAccountId, Number(t.amount),
          Number(t.exchangeRate), t.transactionDate, t.counterpartyAccount, t.counterpartyName, t.notes,
          t.incomeAccount, Number(t.incomeAmount || 0), t.feeAccount, Number(t.feeAmount || 0),
          t.counterpartyBank, t.incomeSubaccount, t.feeSubaccount,
        ].join('|');
      const previousSnapshot = voucherSnapshot(tx);

      if (isOpeningEntry) {
        const account = data.counterpartyAccount ?? tx.counterpartyAccount;
        if (!account || !String(account).trim()) {
          throw new BadRequestException(
            'Seleccione una cuenta contable para la Carga Inicial',
          );
        }
        tx.counterpartConceptCode = null;
        if (data.counterpartyAccount !== undefined) tx.counterpartyAccount = data.counterpartyAccount;
        if (data.counterpartyName !== undefined) tx.counterpartyName = data.counterpartyName;
      } else {
        let concept: CounterpartConcept | null = null;
        if (data.counterpartConceptCode && data.counterpartConceptCode !== tx.counterpartConceptCode) {
          concept = await this.findOneCounterpartConcept(data.counterpartConceptCode);
          if (!concept) {
            throw new BadRequestException(
              `El concepto de contrapartida "${data.counterpartConceptCode}" no existe o no está activo`,
            );
          }
          const expectedDirection = tx.transactionType === 'credit' ? 'income' : 'expense';
          if (concept.direction !== 'both' && concept.direction !== expectedDirection) {
            throw new BadRequestException(
              `El concepto "${concept.name}" no aplica a este tipo de comprobante`,
            );
          }
          this.assertConceptAllowedInBank(concept, tx.transactionType);
          tx.counterpartConceptCode = concept.code;
        }
        const prevCounterpartyAccount = tx.counterpartyAccount;
        tx.counterpartyAccount = null;
        // Concepto 30: la cuenta de contrapartida queda fijada en la 835-0010.
        if (BANK_CHARGE_CONCEPTS.has(tx.counterpartConceptCode ?? '')) {
          tx.counterpartyAccount = await this.bankChargeAccountCode(companyId);
        }
        // Concepto 94: la cuenta deudora es la subcuenta de la 161 elegida.
        if (tx.counterpartConceptCode === DIET_ADVANCE_CONCEPT) {
          const dietAccount =
            String(data.counterpartyAccount ?? prevCounterpartyAccount ?? '').trim();
          await this.assertDietAdvanceAccount(companyId, dietAccount, manager);
          tx.counterpartyAccount = dietAccount;
        }
        if (data.counterpartyName !== undefined) tx.counterpartyName = data.counterpartyName; tx.counterpartyName = data.counterpartyName;
        if (
          tx.counterpartConceptCode &&
          !String(tx.counterpartyName ?? '').trim()
        ) {
          const effConcept =
            concept ??
            (await this.counterpartConceptRepo.findOneBy({
              code: tx.counterpartConceptCode,
            }));
          if (effConcept && this.thirdPartyRequiredFor(effConcept, effectiveCode)) {
            throw new BadRequestException(
              `Este concepto requiere indicar el ${this.thirdPartyLabelFor(effConcept, effectiveCode)}`,
            );
          }
        }
      }

      // Conceptos con cuenta de ingreso: el monto al banco es el neto (ingreso - comisión).
      const isOnlinePayment = !isOpeningEntry && INCOME_ACCOUNT_CONCEPTS.has(tx.counterpartConceptCode ?? '');
      const isPayrollFee = !isOpeningEntry && EXPENSE_FEE_CONCEPTS.has(tx.counterpartConceptCode ?? '');
      const isBankCharge = !isOpeningEntry && BANK_CHARGE_CONCEPTS.has(tx.counterpartConceptCode ?? '');
      const isPettyFund = !isOpeningEntry && PETTY_FUND_CONCEPTS.has(tx.counterpartConceptCode ?? '');
      const isCashDeposit = !isOpeningEntry && tx.counterpartConceptCode === CASH_DEPOSIT_CONCEPT;
      const isDietAdvance = !isOpeningEntry && DIET_ADVANCE_CONCEPTS.has(tx.counterpartConceptCode ?? '');
      if (isOnlinePayment) {
        const merge = (k: string, prev: any) => (data[k] !== undefined ? data[k] : prev);
        const online = await this.validateOnlinePayment(
          companyId,
          {
            incomeAccount: merge('incomeAccount', tx.incomeAccount),
            incomeSubaccount: merge('incomeSubaccount', tx.incomeSubaccount),
            incomeAmount: merge('incomeAmount', tx.incomeAmount),
            feeAccount: merge('feeAccount', tx.feeAccount),
            feeSubaccount: merge('feeSubaccount', tx.feeSubaccount),
            feeAmount: merge('feeAmount', tx.feeAmount),
          },
          tx.counterpartConceptCode ?? '',
        );
                Object.assign(tx, online);
        data.amount = Math.round((online.incomeAmount - online.feeAmount) * 100) / 100;
      } else if (isPayrollFee) {
        const merge = (k: string, prev: any) => (data[k] !== undefined ? data[k] : prev);
        const fee = await this.validateExpenseCommission(companyId, {
          amount: merge('amount', tx.amount),
          feeAmount: merge('feeAmount', tx.feeAmount),
          feeSubaccount: merge('feeSubaccount', tx.feeSubaccount),
        });
        Object.assign(tx, {
          incomeAccount: null,
          incomeAmount: null,
          incomeSubaccount: null,
          ...fee,
        });
      } else {
        Object.assign(tx, { incomeAccount: null, incomeAmount: null, feeAccount: null, feeAmount: null, incomeSubaccount: null, feeSubaccount: null });
      }

      // Concepto 24: egreso de Caja que este depósito generó en el fondo.
      const cmRepo = manager.getRepository(CashMovement);
      const linkedDepositCm = wasCashDeposit
        ? await cmRepo.findOne({
            where: {
              companyId,
              documentType: 'deposito_cuenta',
              documentNumber: tx.transactionNumber,
            },
          })
        : null;
      if (linkedDepositCm && linkedDepositCm.status !== 'cancelled') {
        if (!isCashDeposit) {
          throw new BadRequestException(
            `Este comprobante generó el egreso ${linkedDepositCm.movementNumber} en Caja; no puede cambiar el concepto. Anúlelo y regístrelo de nuevo`,
          );
        }
                if (data.cashRegisterId && data.cashRegisterId !== linkedDepositCm.cashRegisterId) {
          throw new BadRequestException(
            'El fondo origen del depósito no se cambia; anule el comprobante y regístrelo de nuevo',
          );
        }
      }

      // Concepto 35: ingreso de Caja que este fondeo generó en el fondo.
      const linkedPettyCm = wasPettyFund
        ? await cmRepo.findOne({
            where: {
              companyId,
              documentType: 'otros_cobros',
              documentNumber: tx.transactionNumber,
            },
          })
        : null;
      if (linkedPettyCm && linkedPettyCm.status !== 'cancelled') {
        if (!isPettyFund) {
          throw new BadRequestException(
            `Este comprobante generó el cobro ${linkedPettyCm.movementNumber} en Caja; no puede cambiar el concepto. Anúlelo y regístrelo de nuevo`,
          );
        }
        if (data.cashRegisterId && data.cashRegisterId !== linkedPettyCm.cashRegisterId) {
          throw new BadRequestException(
            'El fondo destino del fondeo no se cambia; anule el comprobante y regístrelo de nuevo',
          );
        }
      }

      // ── Saldo bancario: puede cambiar monto, banco, o ambos ──
      const oldBankId = tx.bankAccountId;
      const newBankId = data.bankAccountId ?? oldBankId;
      const bankChanged = newBankId !== oldBankId;

      if (bankChanged) {
        const newBankExists = await manager
          .getRepository(BankAccount)
          .findOneBy({ id: newBankId, companyId });
        if (!newBankExists) {
          throw new NotFoundException('Cuenta bancaria destino no encontrada');
        }
      }

      const sign = tx.transactionType === 'credit' ? 1 : -1;
      const oldSigned = sign * Number(tx.amount);
      const newAmount = data.amount != null ? Number(data.amount) : Number(tx.amount);
      const newSigned = sign * newAmount;

      if (!bankChanged) {
        if (newSigned !== oldSigned) {
          await this.applyBankBalanceDelta(
            companyId,
            oldBankId,
            newSigned - oldSigned,
            manager,
          );
        }
      } else {
        // Revertir en banco viejo, aplicar en banco nuevo.
        await this.applyBankBalanceDelta(companyId, oldBankId, -oldSigned, manager);
        await this.applyBankBalanceDelta(companyId, newBankId, newSigned, manager);
        tx.bankAccountId = newBankId;
      }

      // Concepto 38: revertir el efecto en la contraria anterior y aplicar
      // el efecto nuevo en la contraria vigente (siempre en sentido opuesto
      // a la cuenta seleccionada). Solo se revierte si hay evidencia de que
      // el efecto se aplicó (counterpartyBank o espejo vinculado).
      const isBankTransfer = !isOpeningEntry && tx.counterpartConceptCode === BANK_TRANSFER_CONCEPT;
      const isAdvance = !isOpeningEntry && ADVANCE_CONCEPTS.has(tx.counterpartConceptCode ?? '');
      const linkedTransfer = wasBankTransfer
        ? await this.findTransferLinked(companyId, tx, manager)
        : null;
      if (wasBankTransfer && (previousCounterpartyBank || linkedTransfer)) {
        const oldCp = await this.resolveStoredTransferCounterpart(
          companyId,
          previousCounterpartyBank,
          oldBankId,
          manager,
        );
        if (oldCp) {
          await this.applyBankBalanceDelta(companyId, oldCp.id, oldSigned, manager);
        }
      }
      let transferCounterpart: BankAccount | null = null;
      let transferNewBank: BankAccount | null = null;
      if (isBankTransfer) {
        transferNewBank = await manager
          .getRepository(BankAccount)
          .findOneBy({ id: newBankId, companyId });
        transferCounterpart = transferNewBank
          ? await this.findTransferCounterpart(companyId, transferNewBank, manager)
          : null;
        if (!transferCounterpart) {
          throw new BadRequestException(
            'El concepto 38 transfiere entre cuentas propias en la misma moneda; si hay más de dos, solo entre la corriente y la de gastos',
          );
        }
        await this.applyBankBalanceDelta(companyId, transferCounterpart.id, -newSigned, manager);
        tx.counterpartyBank = transferCounterpart.accountNumber;
      } else if (wasBankTransfer) {
        tx.counterpartyBank = null;
      }

      Object.assign(
        tx,
        pick(data, [
          'transactionDate', 'transactionCode', 'referenceNumber',
          'notes', 'description', 'exchangeRate',
        ] as const),
      );
      tx.amount = newAmount;
      tx.operationStatus = 'edited';
      const savedTx = await txRepo.save(tx);

      // Concepto 38: el espejo en la contraria sigue al comprobante.
      if (isBankTransfer && transferCounterpart && transferNewBank) {
        if (linkedTransfer) {
          await this.updateTransferMirror(
            linkedTransfer,
            savedTx,
            transferNewBank,
            transferCounterpart,
            manager,
          );
        } else {
          const mirror = await this.createTransferMirror(
            companyId,
            savedTx,
            transferNewBank,
            transferCounterpart,
            manager,
          );
          savedTx.linkedTransactionId = mirror.id;
          await txRepo.save(savedTx);
        }
      } else if (linkedTransfer) {
        await txRepo.remove(linkedTransfer);
        savedTx.linkedTransactionId = null;
        await txRepo.save(savedTx);
      }

      // Concepto 24: el egreso de Caja sigue al comprobante (importe y fecha);
      // si aún no existía —un depósito anterior sin movimiento— se crea ahora
      // con el fondo elegido.
      let depositFund: CashRegister | null = null;
      let depositBank: BankAccount | null = null;
      let depositCreated = false;
      let depositCm = linkedDepositCm;
      if (isCashDeposit) {
        if (!depositCm && data.cashRegisterId) {
          const newCr = await this.findOpenCashRegisterFor(
            companyId,
            data.cashRegisterId,
            Number(savedTx.amount),
            manager,
          );
          const bank = await manager
            .getRepository(BankAccount)
            .findOneBy({ id: savedTx.bankAccountId, companyId });
          if (bank && (newCr.currency || 'CUP') !== (bank.currency || 'CUP')) {
            throw new BadRequestException(
              `El fondo ${newCr.registerCode} es en ${newCr.currency} y la cuenta ${bank.accountNumber} en ${bank.currency}; deposite desde un fondo de la misma moneda`,
            );
          }
          depositCm = await this.createCashDepositMovement(
            companyId,
            savedTx,
            bank!,
            newCr,
            manager,
          );
          savedTx.cashRegisterId = newCr.id;
          await txRepo.save(savedTx);
          depositCreated = true;
        }
        if (depositCm && depositCm.status !== 'cancelled') {
          const cmCr = await this.findOpenCashRegisterFor(
            companyId,
            depositCm.cashRegisterId,
            null,
            manager,
          );
          const dAmount = Number(savedTx.amount) - Number(depositCm.amount);
          if (Math.abs(dAmount) >= 0.005) {
            await this.shiftCashBalances(cmCr, depositCm, -dAmount, true, manager);
            const fresh = await cmRepo.findOne({ where: { id: depositCm.id, companyId } });
            if (fresh) depositCm.balanceAfter = fresh.balanceAfter;
            depositCm.amount = Number(savedTx.amount);
          }
          depositCm.movementDate = new Date(savedTx.transactionDate);
          await cmRepo.save(depositCm);
          depositFund = cmCr;
        }
        if (!depositFund && savedTx.cashRegisterId) {
          depositFund = await manager
            .getRepository(CashRegister)
            .findOne({ where: { id: savedTx.cashRegisterId, companyId } });
        }
        if (depositFund) {
          depositBank =
            (await manager
              .getRepository(BankAccount)
              .findOneBy({ id: savedTx.bankAccountId, companyId })) || null;
        }
      }

           // Concepto 35: el ingreso de Caja sigue al comprobante (importe y fecha);
      // si aún no existía se crea con el fondo elegido.
      let pettyFund: CashRegister | null = null;
      let pettyBank: BankAccount | null = null;
      let pettyCreated = false;
      let pettyCm = linkedPettyCm;
      if (isPettyFund) {
               if (!pettyCm && data.cashRegisterId) {
          const fund = await this.findOpenCashRegisterFor(companyId, data.cashRegisterId, null, manager);
          const bank = await manager
            .getRepository(BankAccount)
            .findOneBy({ id: savedTx.bankAccountId, companyId });
          pettyCm = await this.createPettyFundMovement(
            companyId, savedTx, bank!, fund, manager,
          );
          savedTx.cashRegisterId = fund.id;
          await txRepo.save(savedTx);
          pettyCreated = true;
        }
        if (pettyCm && pettyCm.status !== 'cancelled') {
          const cmCr = await this.findOpenCashRegisterFor(
            companyId, pettyCm.cashRegisterId, null, manager,
          );
          const dAmount = Number(savedTx.amount) - Number(pettyCm.amount);
          if (Math.abs(dAmount) >= 0.005) {
            await this.shiftCashBalances(cmCr, pettyCm, dAmount, true, manager);
            const fresh = await cmRepo.findOne({ where: { id: pettyCm.id, companyId } });
            if (fresh) pettyCm.balanceAfter = fresh.balanceAfter;
            pettyCm.amount = Number(savedTx.amount);
          }
                    pettyCm.movementDate = new Date(savedTx.transactionDate);
          await cmRepo.save(pettyCm);
          pettyFund = cmCr;
          // Concepto 40: el cambio de importe ajusta el autorizado del fondo.
          if (savedTx.counterpartConceptCode === '40' && Math.abs(dAmount) >= 0.005) {
            await this.adjustFundAuthorized(companyId, cmCr, dAmount, {
              reason: `Ajuste por edición del comprobante ${savedTx.transactionNumber}`,
              changedBy: 'Sistema',
            }, manager);
          }
        }
        if (!pettyFund && savedTx.cashRegisterId) {
          pettyFund = await manager
            .getRepository(CashRegister)
            .findOne({ where: { id: savedTx.cashRegisterId, companyId } });
        }
        if (pettyFund) {
          pettyBank =
            (await manager
              .getRepository(BankAccount)
              .findOneBy({ id: savedTx.bankAccountId, companyId })) || null;
        }
      } 

      // Carga Inicial, pago en línea, transferencias, anticipos y depósito de
      // efectivo: mantener el comprobante contable alineado con el banco.
      const hadOwnVoucher = wasOpeningEntry || wasOnlinePayment || wasPayrollFee || wasBankTransfer || wasAdvance || wasCashDeposit || wasBankCharge || wasPettyFund || wasDietAdvance;
      const hasOwnVoucher = isOpeningEntry || isOnlinePayment || isPayrollFee || isBankTransfer || isAdvance || isCashDeposit || isBankCharge || isPettyFund || isDietAdvance;
      if (
        (hadOwnVoucher || hasOwnVoucher) &&
        (voucherSnapshot(savedTx) !== previousSnapshot || depositCreated || pettyCreated)
      ) {
        await this.cancelSourceVouchers(companyId, savedTx.id, `BankTransaction ${savedTx.transactionNumber}`, manager);
        if (isOpeningEntry) await this.createOpeningEntryVoucher(companyId, savedTx, manager);
        if (isOnlinePayment) await this.createOnlinePaymentVoucher(companyId, savedTx, manager);
        if (isPayrollFee) await this.createPayrollSettlementVoucher(companyId, savedTx, manager);
        if (isBankCharge) await this.createBankChargeVoucher(companyId, savedTx, manager);
        if (isDietAdvance) await this.createDietAdvanceVoucher(companyId, savedTx, manager);
        if (isAdvance) await this.createAdvanceVoucher(companyId, savedTx, manager);
        if (isBankTransfer && transferCounterpart && transferNewBank) {
          await this.createBankTransferVoucher(companyId, savedTx, transferNewBank, transferCounterpart, manager);
        }
                if (isCashDeposit && depositFund && depositBank) {
          await this.createCashDepositVoucher(companyId, savedTx, depositBank, depositFund, manager);
        }
        if (isPettyFund && pettyFund && pettyBank) {
          await this.createPettyFundVoucher(companyId, savedTx, pettyBank, pettyFund, manager);
        }
      }

      // Si cambió de banco, arrastrar el Payment vinculado (si existe).
      if (bankChanged) {
        const paymentRepo = manager.getRepository(Payment);
        const linkedPayments = await paymentRepo.find({
          where: {
            companyId,
            referenceNumber: savedTx.transactionNumber,
            paymentMethod: 'bank_transfer' as any,
          },
        });
        for (const linkedPayment of linkedPayments) {
          linkedPayment.bankAccountId = newBankId;
          await paymentRepo.save(linkedPayment);
        }
      }

      let voucherAlreadyFresh = false;
      let paymentAmountAdjusted = false;

      // Sincronizar Payment/CxC si el cliente manipuló la obligación de cobro.
      // Sincronizar Payment/CxC cuando el cliente manipuló la(s) obligación(es).
// Regla: `undefined` = no tocar; `[]`/`null` = quitar vínculo.
if (
  data.accountReceivableId !== undefined ||
  data.accountReceivableIds !== undefined
) {
  const newArIds: string[] = Array.isArray(data.accountReceivableIds)
    ? data.accountReceivableIds.filter((x: any): x is string => !!x)
    : data.accountReceivableId
      ? [data.accountReceivableId]
      : [];

  const paymentRepo = manager.getRepository(Payment);
  const existingPayment = await paymentRepo.findOne({
    where: {
      companyId,
      referenceNumber: savedTx.transactionNumber,
      paymentType: 'receivable' as any,
    },
  });

  const currentArIds = existingPayment
    ? await this.getPaymentArIds(companyId, existingPayment, manager)
    : [];

  const sameSet = this.sameIdSet(currentArIds, newArIds);

  if (existingPayment && !sameSet) {
    await this.revertLinkedPayment(companyId, existingPayment, manager);
  }

  if (newArIds.length) {
    const stillExisting = await paymentRepo.findOne({
      where: {
        companyId,
        referenceNumber: savedTx.transactionNumber,
        paymentType: 'receivable' as any,
      },
    });

    if (stillExisting) {
      // Mismas obligaciones: solo ajustar el importe.
            if (Number(stillExisting.amount) !== Number(savedTx.amount)) {
        await this.updateLinkedReceivablePaymentAmount(
          companyId,
          stillExisting,
          savedTx,
          manager,
        );
        paymentAmountAdjusted = true;
      }
    } else {
      await this.settleReceivableFromBankTransaction(
        companyId,
        savedTx,
        { ...data, accountReceivableIds: newArIds, accountReceivableId: undefined },
        manager,
      );
      voucherAlreadyFresh = true;
    }
  }
}

      // Sincronizar Payment/CxP (concepto 21 en egresos).
if (
  data.accountPayableId !== undefined ||
  data.accountPayableIds !== undefined
) {
  const newApIds: string[] = Array.isArray(data.accountPayableIds)
    ? data.accountPayableIds.filter((x: any): x is string => !!x)
    : data.accountPayableId
      ? [data.accountPayableId]
      : [];

  const paymentRepo = manager.getRepository(Payment);
  const existingPayment = await paymentRepo.findOne({
    where: {
      companyId,
      referenceNumber: savedTx.transactionNumber,
      paymentType: 'payable' as any,
    },
  });

  const currentApIds = existingPayment
    ? await this.getPaymentApIds(companyId, existingPayment, manager)
    : [];

  const sameSet = this.sameIdSet(currentApIds, newApIds);

  if (existingPayment && !sameSet) {
    // Bug B3.3 corregido: antes llamaba revertLinkedReceivablePayment.
    await this.revertLinkedPayment(companyId, existingPayment, manager);
  }

  if (newApIds.length) {
    const stillExisting = await paymentRepo.findOne({
      where: {
        companyId,
        referenceNumber: savedTx.transactionNumber,
        paymentType: 'payable' as any,
      },
    });

        if (stillExisting) {
      if (Number(stillExisting.amount) !== Number(savedTx.amount)) {
        await this.updateLinkedPayablePaymentAmount(
          companyId,
          stillExisting,
          savedTx,
          manager,
        );
        paymentAmountAdjusted = true;
      }
    } else {
      await this.settlePayableFromBankTransaction(
        companyId,
        savedTx,
        { ...data, accountPayableIds: newApIds, accountPayableId: undefined },
        manager,
      );
      voucherAlreadyFresh = true;
    }
  }
  }

      // Si solo cambió el importe del comprobante (mismas obligaciones), el
      // Payment se ajustó sin recrear su voucher: regenerarlo para que cuadre.
      if (paymentAmountAdjusted) {
        const linkedPayment = await manager.getRepository(Payment).findOne({
          where: {
            companyId,
            referenceNumber: savedTx.transactionNumber,
            paymentMethod: 'bank_transfer' as any,
          },
        });
        if (linkedPayment && linkedPayment.status !== 'cancelled') {
          if (linkedPayment.accountPayableId || linkedPayment.paymentType === 'payable') {
            await this.regeneratePayablePaymentVoucher(companyId, linkedPayment, manager);
          } else {
            await this.regenerateReceivablePaymentVoucher(companyId, linkedPayment, manager);
          }
        }
      }

      return savedTx;
    });
  }

  /**
   * Elimina una transacción bancaria y revierte todos sus efectos
   * (saldo bancario, CxC liquidada, Payment asociado y estado de la factura)
   * dentro de la misma transacción de BD.
   */
  async deleteBankTransaction(companyId: number, id: string) {
    return this.dataSource.transaction(async (manager) => {
      const txRepo = manager.getRepository(BankTransaction);
      const tx = await txRepo.findOneBy({ id, companyId });
      if (!tx) throw new NotFoundException('Transacción no encontrada');

      this.assertBankTransactionMutable(tx, 'eliminar');

      // Un comprobante ya reversado no puede eliminarse: su efecto en el
      // saldo ya fue neutralizado por el reverso y borrarlo lo duplicaría.
      const reversal = await txRepo.findOneBy({
        parentTransactionId: tx.id,
        companyId,
      });
      if (reversal) {
        throw new BadRequestException(
          `El comprobante ya fue reversado por ${reversal.transactionNumber}; no puede eliminarse.`,
        );
      }

      // 1) Revertir liquidación de CxC/CxP si el comprobante la originó.
      const paymentRepo = manager.getRepository(Payment);
      const linkedPayment = await paymentRepo.findOne({
        where: {
          companyId,
          referenceNumber: tx.transactionNumber,
          paymentMethod: 'bank_transfer' as any,
        },
      });

      if (linkedPayment?.accountReceivableId || linkedPayment?.accountPayableId) {
        await this.revertPaymentObligation(companyId, linkedPayment, manager);
        await this.cancelPaymentVouchers(companyId, linkedPayment, manager);
        await paymentRepo.remove(linkedPayment);
      }

      // 1b) Comprobante generado por un Payment (source_module='payment'):
      // revertir la obligación cobrada/pagada, anular su voucher y eliminar
      // el pago origen para que no queden restos contables.
      if (tx.sourceModule === 'payment' && tx.referenceNumber) {
        const originPayment = await paymentRepo.findOne({
          where: { companyId, paymentNumber: tx.referenceNumber },
        });
        if (originPayment) {
          await this.revertPaymentObligation(companyId, originPayment, manager);
          await this.cancelPaymentVouchers(companyId, originPayment, manager);
          await paymentRepo.remove(originPayment);
        }
      }

      // 2) Revertir saldo bancario y eliminar el comprobante.
      const delta =
        tx.transactionType === 'credit' ? -Number(tx.amount) : Number(tx.amount);
      await this.applyBankBalanceDelta(companyId, tx.bankAccountId, delta, manager);
      // Concepto 38: revertir también el movimiento en la cuenta contraria
      // y eliminar el comprobante espejo. Solo se revierte el saldo si hay
      // evidencia de que el efecto se aplicó (counterpartyBank o espejo).
      if (tx.counterpartConceptCode === BANK_TRANSFER_CONCEPT) {
        const linked = await this.findTransferLinked(companyId, tx, manager);
        if (tx.counterpartyBank || linked) {
          const counterpart = await this.resolveStoredTransferCounterpart(
            companyId,
            tx.counterpartyBank,
            tx.bankAccountId,
            manager,
          );
          if (counterpart) {
            await this.applyBankBalanceDelta(
              companyId,
              counterpart.id,
              -delta,
              manager,
            );
          }
        }
        if (linked) {
          await txRepo.remove(linked);
        }
      }
              if (
        tx.transactionCode === OPENING_ENTRY_CODE ||
        INCOME_ACCOUNT_CONCEPTS.has(tx.counterpartConceptCode ?? '') ||
        EXPENSE_FEE_CONCEPTS.has(tx.counterpartConceptCode ?? '') ||
        BANK_CHARGE_CONCEPTS.has(tx.counterpartConceptCode ?? '') ||
        PETTY_FUND_CONCEPTS.has(tx.counterpartConceptCode ?? '') ||
        tx.counterpartConceptCode === BANK_TRANSFER_CONCEPT ||
        tx.counterpartConceptCode === CASH_DEPOSIT_CONCEPT ||
        tx.counterpartConceptCode === DIET_ADVANCE_CONCEPT ||
        ADVANCE_CONCEPTS.has(tx.counterpartConceptCode ?? '')
      ) {
        await this.cancelSourceVouchers(companyId, tx.id, `BankTransaction ${tx.transactionNumber}`, manager);
      }
      // Concepto 24 registrado en Banco: se anula también el egreso de Caja
      // (queda marcado, no se borra) antes de eliminar el comprobante.
      if (tx.counterpartConceptCode === CASH_DEPOSIT_CONCEPT && tx.cashRegisterId) {
        const linkedCm = await manager.getRepository(CashMovement).findOne({
          where: {
            companyId,
            cashRegisterId: tx.cashRegisterId,
            documentType: 'deposito_cuenta',
            documentNumber: tx.transactionNumber,
          },
        });
        if (linkedCm && linkedCm.status !== 'cancelled') {
          await this.cancelCashMovementInTx(companyId, linkedCm, manager);
        }
      }
            // Concepto 35 registrado en Banco: se anula también el "Otros cobros" de Caja.
            if (
        PETTY_FUND_CONCEPTS.has(tx.counterpartConceptCode ?? '') &&
        tx.cashRegisterId &&
        tx.sourceModule !== 'cash'
      ) {
                const linkedCm = await manager.getRepository(CashMovement).findOne({
          where: {
            companyId,
            cashRegisterId: tx.cashRegisterId,
            documentType: 'otros_cobros',
            documentNumber: tx.transactionNumber,
          },
        });
        if (linkedCm && linkedCm.status !== 'cancelled') {
          // Romper el vínculo antes de anular: el tx se borra, no se anula.
          linkedCm.bankTransactionId = null;
          await this.cancelCashMovementInTx(companyId, linkedCm, manager);
        }
        if (tx.counterpartConceptCode === '40') {
          const fund = await manager.getRepository(CashRegister).findOne({
            where: { id: tx.cashRegisterId, companyId },
          });
          if (fund) {
            await this.adjustFundAuthorized(companyId, fund, -Number(tx.amount), {
              reason: `Reversión por eliminación del comprobante ${tx.transactionNumber}`,
              changedBy: 'Sistema',
            }, manager);
          }
        }
      }
      await txRepo.remove(tx);

      return { deleted: true };
    });
  }

  /**
   * Anula un comprobante registrado en Finanzas revirtiendo todos sus
   * efectos (saldo bancario, espejo del concepto 38, comprobante contable,
   * liquidación de CxC y —si lo generó un Payment— el pago y su obligación),
   * sin borrar el registro. Guarda un snapshot de los estados previos para
   * que la anulación pueda deshacerse después, igual que en facturación.
   */
  async cancelBankTransaction(companyId: number, id: string) {
    return this.dataSource.transaction(async (manager) => {
      const txRepo = manager.getRepository(BankTransaction);
      const tx = await txRepo.findOneBy({ id, companyId });
      if (!tx) throw new NotFoundException('Transacción no encontrada');

      this.assertBankTransactionMutable(tx, 'anular');
      return this.cancelBankTransactionInTx(companyId, tx, manager);
    });
  }

  /**
   * Anula un comprobante bancario ya validado. Lo usa también Caja para el
   * ingreso que genera un depósito, que en Banco está bloqueado por su origen.
   */
  private async cancelBankTransactionInTx(
    companyId: number,
    tx: BankTransaction,
    manager: EntityManager,
  ) {
    {
      const txRepo = manager.getRepository(BankTransaction);
      if (tx.operationStatus === 'cancelled') {
        throw new BadRequestException(`El comprobante ${tx.transactionNumber} ya está anulado.`);
      }
      if (tx.reconciled) {
        throw new BadRequestException(
          `El comprobante ${tx.transactionNumber} está conciliado en banco y no puede anularse.`,
        );
      }

      // Un comprobante ya reversado no puede anularse: su efecto en el saldo
      // ya fue neutralizado por el reverso y anularlo lo duplicaría.
      const reversal = await txRepo.findOneBy({
        parentTransactionId: tx.id,
        companyId,
      });
      if (reversal) {
        throw new BadRequestException(
          `El comprobante ya fue reversado por ${reversal.transactionNumber}; no puede anularse.`,
        );
      }

      const snapshot = {
        prevStatus: tx.operationStatus,
        vouchers: [] as { id: string; status: string }[],
        payments: [] as {
          id: string;
          vouchers: { id: string; status: string }[];
        }[],
        mirror: undefined as { id: string; status: string } | undefined,
        cashMovements: [] as { id: string }[],
      };

      // 1) Comprobante contable propio (Carga Inicial, pago en línea,
      //    transferencia, anticipo, depósito de efectivo): se anula
      //    registrando su estado previo.
            if (
        tx.transactionCode === OPENING_ENTRY_CODE ||
        INCOME_ACCOUNT_CONCEPTS.has(tx.counterpartConceptCode ?? '') ||
        EXPENSE_FEE_CONCEPTS.has(tx.counterpartConceptCode ?? '') ||
        BANK_CHARGE_CONCEPTS.has(tx.counterpartConceptCode ?? '') ||
        PETTY_FUND_CONCEPTS.has(tx.counterpartConceptCode ?? '') ||
        tx.counterpartConceptCode === BANK_TRANSFER_CONCEPT ||
        tx.counterpartConceptCode === CASH_DEPOSIT_CONCEPT ||
        tx.counterpartConceptCode === DIET_ADVANCE_CONCEPT ||        
        ADVANCE_CONCEPTS.has(tx.counterpartConceptCode ?? '')
      ) {
        snapshot.vouchers = await this.cancelFinanceVouchers(
          companyId,
          tx.id,
          manager,
          `BankTransaction ${tx.transactionNumber}`,
        );
      }

      const paymentRepo = manager.getRepository(Payment);

      // 2) Liquidación de CxC/CxP originada por este comprobante: se revierte
      //    la obligación y el Payment queda anulado (no se borra, para restaurar).
      const linkedPayment = await paymentRepo.findOne({
        where: {
          companyId,
          referenceNumber: tx.transactionNumber,
          paymentMethod: 'bank_transfer' as any,
        },
      });
      if (linkedPayment?.accountReceivableId || linkedPayment?.accountPayableId) {
        await this.revertPaymentObligation(companyId, linkedPayment, manager);
        snapshot.payments.push({
          id: linkedPayment.id,
          vouchers: await this.cancelFinanceVouchers(
            companyId,
            linkedPayment.id,
            manager,
            `Payment ${linkedPayment.paymentNumber}`,
          ),
        });
        linkedPayment.status = 'cancelled';
        await paymentRepo.save(linkedPayment);
      }

      // 3) Comprobante generado por un Payment (source_module='payment'):
      //    se anula el pago origen con su obligación.
      if (tx.sourceModule === 'payment' && tx.referenceNumber) {
        const originPayment = await paymentRepo.findOne({
          where: { companyId, paymentNumber: tx.referenceNumber },
        });
        if (originPayment && originPayment.status !== 'cancelled') {
          await this.revertPaymentObligation(companyId, originPayment, manager);
          snapshot.payments.push({
            id: originPayment.id,
            vouchers: await this.cancelFinanceVouchers(
              companyId,
              originPayment.id,
              manager,
              `Payment ${originPayment.paymentNumber}`,
            ),
          });
          originPayment.status = 'cancelled';
          await paymentRepo.save(originPayment);
        }
      }

      // 4) Saldo bancario y, en el concepto 38, la contraria y el espejo.
      const delta =
        tx.transactionType === 'credit' ? -Number(tx.amount) : Number(tx.amount);
      await this.applyBankBalanceDelta(companyId, tx.bankAccountId, delta, manager);
      if (tx.counterpartConceptCode === BANK_TRANSFER_CONCEPT) {
        const linked = await this.findTransferLinked(companyId, tx, manager);
        if (tx.counterpartyBank || linked) {
          const counterpart = await this.resolveStoredTransferCounterpart(
            companyId,
            tx.counterpartyBank,
            tx.bankAccountId,
            manager,
          );
          if (counterpart) {
            await this.applyBankBalanceDelta(
              companyId,
              counterpart.id,
              -delta,
              manager,
            );
          }
        }
        if (linked) {
          snapshot.mirror = { id: linked.id, status: linked.operationStatus };
          linked.operationStatus = 'cancelled';
          await txRepo.save(linked);
        }
      }

      tx.operationStatus = 'cancelled';
      tx.cancelSnapshot = snapshot;
      await txRepo.save(tx);

      // 5) Depósito registrado en Banco (concepto 24): se anula también el
      //    egreso que generó en Caja. Se hace con el comprobante ya marcado
      //    para que la anulación del movimiento no reprocese este comprobante.
      if (tx.counterpartConceptCode === CASH_DEPOSIT_CONCEPT && tx.cashRegisterId) {
        const linkedCm = await manager.getRepository(CashMovement).findOne({
          where: {
            companyId,
            cashRegisterId: tx.cashRegisterId,
            documentType: 'deposito_cuenta',
            documentNumber: tx.transactionNumber,
          },
        });
        if (linkedCm && linkedCm.status !== 'cancelled') {
          await this.cancelCashMovementInTx(companyId, linkedCm, manager);
          snapshot.cashMovements.push({ id: linkedCm.id });
          tx.cancelSnapshot = snapshot;
          await txRepo.save(tx);
        }
      }
            // Concepto 35 registrado en Banco: se anula también el "Otros cobros" de Caja.
      if (
        PETTY_FUND_CONCEPTS.has(tx.counterpartConceptCode ?? '') &&
        tx.cashRegisterId &&
        tx.sourceModule !== 'cash'
      ) {
                const linkedCm = await manager.getRepository(CashMovement).findOne({
          where: {
            companyId,
            cashRegisterId: tx.cashRegisterId,
            documentType: 'otros_cobros',
            documentNumber: tx.transactionNumber,
          },
        });
        if (linkedCm && linkedCm.status !== 'cancelled') {
          await this.cancelCashMovementInTx(companyId, linkedCm, manager);
          snapshot.cashMovements.push({ id: linkedCm.id });
          tx.cancelSnapshot = snapshot;
          await txRepo.save(tx);
        }
        // Concepto 40: la ampliación del autorizado se revierte con la anulación.
        if (tx.counterpartConceptCode === '40') {
          const fund = await manager.getRepository(CashRegister).findOne({
            where: { id: tx.cashRegisterId, companyId },
          });
          if (fund) {
            await this.adjustFundAuthorized(companyId, fund, -Number(tx.amount), {
              reason: `Reversión por anulación del comprobante ${tx.transactionNumber}`,
              changedBy: 'Sistema',
            }, manager);
          }
        }
      }

      return { cancelled: true };
    }
  }

  /**
   * Deshace la anulación de un comprobante: restaura saldos, espejo,
   * comprobantes contables y pagos al estado registrado en el snapshot.
   * Equivalente al "anular cancelación" de facturación.
   */
  async restoreBankTransactionAnnulment(companyId: number, id: string) {
    return this.dataSource.transaction(async (manager) => {
      const txRepo = manager.getRepository(BankTransaction);
      const tx = await txRepo.findOneBy({ id, companyId });
      if (!tx) throw new NotFoundException('Transacción no encontrada');
      // El ingreso de un depósito desde Caja se restaura desde Caja.
      if (tx.sourceModule === 'cash') {
        throw new BadRequestException(
          `El comprobante ${tx.transactionNumber} lo generó un depósito desde Caja; deshaga la anulación en Caja.`,
        );
      }
      return this.restoreBankTransactionInTx(companyId, tx, manager);
    });
  }

  private async restoreBankTransactionInTx(
    companyId: number,
    tx: BankTransaction,
    manager: EntityManager,
  ) {
    {
      const txRepo = manager.getRepository(BankTransaction);
      if (tx.operationStatus !== 'cancelled') {
        throw new BadRequestException(
          `Solo se puede deshacer la anulación de un comprobante anulado (${tx.transactionNumber})`,
        );
      }

      const snap = tx.cancelSnapshot || {
        prevStatus: 'edited',
        vouchers: [],
        payments: [],
      };

      // 1) Vouchers propios → su estado previo (posted re-aplica saldos).
      for (const entry of snap.vouchers || []) {
        await this.voucherService.updateVoucherStatus(
          companyId,
          entry.id,
          entry.status,
          manager,
        );
      }

      // 2) Pagos anulados → 'completed', obligación re-aplicada y sus
      //    vouchers restaurados a su estado previo.
      const paymentRepo = manager.getRepository(Payment);
      for (const ref of snap.payments || []) {
        const payment = await paymentRepo.findOne({
          where: { id: ref.id, companyId },
        });
        if (!payment || payment.status !== 'cancelled') continue;
        for (const entry of ref.vouchers || []) {
          await this.voucherService.updateVoucherStatus(
            companyId,
            entry.id,
            entry.status,
            manager,
          );
        }
        payment.status = 'completed';
        await paymentRepo.save(payment);
        await this.applyPaymentObligation(companyId, payment, manager);
      }

      // 3) Saldo bancario y, en el concepto 38, la contraria y el espejo.
      const delta =
        tx.transactionType === 'credit' ? Number(tx.amount) : -Number(tx.amount);
      await this.applyBankBalanceDelta(companyId, tx.bankAccountId, delta, manager);
      if (tx.counterpartConceptCode === BANK_TRANSFER_CONCEPT) {
        if (tx.counterpartyBank || snap.mirror) {
          const counterpart = await this.resolveStoredTransferCounterpart(
            companyId,
            tx.counterpartyBank,
            tx.bankAccountId,
            manager,
          );
          if (counterpart) {
            await this.applyBankBalanceDelta(
              companyId,
              counterpart.id,
              -delta,
              manager,
            );
          }
        }
        const mirror = snap.mirror?.id
          ? await txRepo.findOneBy({ id: snap.mirror.id, companyId })
          : await this.findTransferLinked(companyId, tx, manager);
        if (mirror) {
          mirror.operationStatus = (snap.mirror?.status as any) || 'edited';
          await txRepo.save(mirror);
        }
      }

      tx.operationStatus = (snap.prevStatus as any) || 'edited';
      tx.cancelSnapshot = null;
      await txRepo.save(tx);

      // 4) Depósito registrado en Banco (concepto 24): se restaura también el
      //    egreso de Caja anulado junto con el comprobante.
      for (const ref of snap.cashMovements || []) {
        const linkedCm = await manager.getRepository(CashMovement).findOne({
          where: { id: ref.id, companyId },
        });
        if (linkedCm && linkedCm.status === 'cancelled') {
          await this.restoreCashMovementInTx(companyId, linkedCm, manager);
        }
      }
            // Concepto 40: la ampliación del autorizado se restaura con el comprobante.
      if (
        tx.counterpartConceptCode === '40' &&
        tx.cashRegisterId &&
        tx.sourceModule !== 'cash'
      ) {
        const fund = await manager.getRepository(CashRegister).findOne({
          where: { id: tx.cashRegisterId, companyId },
        });
        if (fund) {
          await this.adjustFundAuthorized(companyId, fund, Number(tx.amount), {
            reason: `Restauración del comprobante ${tx.transactionNumber}`,
            changedBy: 'Sistema',
          }, manager);
        }
      }

      return { restored: true };
    }
  }

  // ══════════════════════════════════════════════════════════
  // ── LIQUIDACIÓN DE ANTICIPOS (conceptos 26/27) ──
  // ══════════════════════════════════════════════════════════

  /**
   * Liquida una obligación (CxC o CxP) aplicando un anticipo del mismo
   * tercero, sin movimiento de banco:
   *
   * - Cobro anticipado (26) → CxC:  Débito 430-subcuenta / Crédito CxC.
   * - Pago anticipado (27)  → CxP:  Débito CxP / Crédito cuenta del anticipo.
   *
   * Crea el `Payment` de enlace (`paymentMethod='advance'`, `referenceNumber`
   * = número del anticipo), rebaja la obligación y descuenta el monto del
   * anticipo en `advance_applied_amount`. La aplicación puede ser parcial.
   */
  async applyAdvanceToObligation(
    companyId: number,
    advanceTxId: string,
    data: {
      accountReceivableId?: string;
      accountPayableId?: string;
      amount?: number;
      paymentDate?: string;
      performedBy?: string;
    },
  ) {
    return this.dataSource.transaction(async (manager) => {
      const txRepo = manager.getRepository(BankTransaction);
      const tx = await txRepo.findOneBy({ id: advanceTxId, companyId });
      if (!tx) throw new NotFoundException('Anticipo no encontrado');
      if (tx.operationStatus === 'cancelled') {
        throw new BadRequestException(
          `El anticipo ${tx.transactionNumber} está anulado`,
        );
      }

      const isReceivableAdvance = tx.counterpartConceptCode === '26';
      const isPayableAdvance = tx.counterpartConceptCode === '27';
      if (!isReceivableAdvance && !isPayableAdvance) {
        throw new BadRequestException(
          'El comprobante no es un anticipo (conceptos 26/27)',
        );
      }
      if (isReceivableAdvance && !data.accountReceivableId) {
        throw new BadRequestException(
          'Un cobro anticipado solo se liquida contra una cuenta por cobrar',
        );
      }
      if (isPayableAdvance && !data.accountPayableId) {
        throw new BadRequestException(
          'Un pago anticipado solo se liquida contra una cuenta por pagar',
        );
      }

      const advancePending =
        Math.round(
          (Number(tx.amount) - Number(tx.advanceAppliedAmount || 0)) * 100,
        ) / 100;
      if (advancePending <= 0.009) {
        throw new BadRequestException(
          `El anticipo ${tx.transactionNumber} ya está totalmente liquidado`,
        );
      }

      const norm = (v?: string | null) => (v || '').trim().toLowerCase();
      const thirdParty = norm(tx.counterpartyName);

      let obligationLabel: string;
      let obligationBalance: number;
      let creditAccountCode: string;
      let debitAccountCode: string;
      let counterpartReference: string | undefined;
      let ar: AccountReceivable | null = null;
      let ap: AccountPayable | null = null;

      if (isReceivableAdvance) {
        ar = await manager.getRepository(AccountReceivable).findOne({
          where: { id: data.accountReceivableId, companyId },
        });
        if (!ar) throw new NotFoundException('Obligación de cobro no encontrada');
        if (['paid', 'written_off', 'cancelled'].includes(ar.status)) {
          throw new BadRequestException(
            `La CxC ${ar.arNumber} ya está saldada o anulada`,
          );
        }
        if (
          thirdParty &&
          norm(ar.customerName) !== thirdParty &&
          norm(ar.customerNit) !== thirdParty &&
          norm(ar.customerId) !== thirdParty
        ) {
          throw new BadRequestException(
            `El anticipo ${tx.transactionNumber} es de "${tx.counterpartyName}" ` +
              `y la CxC ${ar.arNumber} de "${ar.customerName}"`,
          );
        }
        obligationLabel = ar.arNumber;
        obligationBalance = Number(ar.balanceAmount);
        debitAccountCode = '430';
        creditAccountCode =
          (await this.accountMappingService.getAccountForMapping(
            companyId,
            MappingType.INVOICE_RECEIVABLE,
          )) || '135';
        counterpartReference = ar.customerNit || ar.customerId || ar.customerName;
      } else {
        ap = await manager.getRepository(AccountPayable).findOne({
          where: { id: data.accountPayableId, companyId },
        });
        if (!ap) throw new NotFoundException('Obligación de pago no encontrada');
        if (['paid', 'cancelled'].includes(ap.status)) {
          throw new BadRequestException(
            `La CxP ${ap.apNumber} ya está ${ap.status === 'paid' ? 'saldada' : 'anulada'}`,
          );
        }
        if (
          thirdParty &&
          norm(ap.supplierName) !== thirdParty &&
          norm(ap.supplierNit) !== thirdParty
        ) {
          throw new BadRequestException(
            `El anticipo ${tx.transactionNumber} es de "${tx.counterpartyName}" ` +
              `y la CxP ${ap.apNumber} de "${ap.supplierName}"`,
          );
        }
                obligationLabel = ap.apNumber;
        obligationBalance = Number(ap.balanceAmount);
        // La cuenta deudora de la liquidación debe ser la MISMA cuenta que se
        // acreditó al crear la CxP (ap.accountCode). Si la CxP es antigua y no
        // tiene cuenta asignada, se usa el mapeo configurado (PURCHASE_ORDER),
        // NUNCA el '410' hardcodeado — el 405 es la cuenta estándar de
        // proveedores nacionales y es donde suele estar la obligación.
        debitAccountCode =
          ap.accountCode ||
          (await this.accountMappingService.getAccountForMapping(
            companyId,
            MappingType.PURCHASE_ORDER,
          )) ||
          '405';
        creditAccountCode = tx.counterpartyAccount!;
        counterpartReference = ap.supplierNit || ap.supplierName;
      }

      const applied = Math.min(
        data.amount != null ? Number(data.amount) : advancePending,
        advancePending,
        obligationBalance,
      );
      if (!(applied > 0)) {
        throw new BadRequestException(
          'El monto a aplicar debe ser mayor que cero',
        );
      }

      const paymentRepo = manager.getRepository(Payment);
      const paymentNumber = await this.sequenceService.nextFormatted(
        companyId,
        'payment',
        'PAG',
        { manager },
      );
      const payment = paymentRepo.create({
        companyId,
        paymentNumber,
        paymentDate:
          data.paymentDate || new Date().toISOString().split('T')[0],
        paymentType: isReceivableAdvance ? 'receivable' : 'payable',
        paymentMethod: 'advance',
        amount: applied,
        currency: tx.currency,
        exchangeRate: tx.exchangeRate,
        description: `Aplicación anticipo ${tx.transactionNumber} a ${obligationLabel}`,
        referenceNumber: tx.transactionNumber,
        accountReceivableId: isReceivableAdvance ? ar!.id : null,
        accountPayableId: isPayableAdvance ? ap!.id : null,
        status: 'completed',
        paidBy: data.performedBy || 'Sistema',
      } as Partial<Payment>);
      await paymentRepo.save(payment);

      await this.applyPaymentObligation(companyId, payment, manager);

      const advanceSub = tx.incomeSubaccount
        ? {
            subaccountCode: tx.incomeSubaccount,
            subaccountName: tx.incomeSubaccountName,
          }
        : {};
      const lines = isReceivableAdvance
        ? [
            {
              accountCode: debitAccountCode,
              debit: applied,
              credit: 0,
              description: `Aplicación anticipo ${tx.transactionNumber}`,
              ...advanceSub,
            },
            {
              accountCode: creditAccountCode,
              debit: 0,
              credit: applied,
              description: `Liquidación CxC ${obligationLabel} con anticipo`,
              reference: counterpartReference,
            },
          ]
        : [
                      {
              accountCode: debitAccountCode,
              debit: applied,
              credit: 0,
              description: `Liquidación CxP ${obligationLabel} con anticipo`,
              reference: counterpartReference,
              ...(!isReceivableAdvance && ap?.counterpartSubaccount
                ? { subaccountCode: ap.counterpartSubaccount }
                : {}),
            },
            {
              accountCode: creditAccountCode,
              debit: 0,
              credit: applied,
              description: `Aplicación anticipo ${tx.transactionNumber}`,
              ...advanceSub,
            },
          ];

      await this.voucherService.createVoucherFromModule(
        companyId,
        'finance',
        payment.id,
        {
          date: payment.paymentDate,
          description: `Liquidación anticipo ${tx.transactionNumber} → ${obligationLabel}`,
          type: 'ajuste',
          reference: payment.paymentNumber,
          createdBy: data.performedBy || 'Sistema',
          lines,
        },
        manager,
      );

      tx.advanceAppliedAmount =
        Math.round(
          (Number(tx.advanceAppliedAmount || 0) + applied) * 100,
        ) / 100;
      await txRepo.save(tx);

      return {
        payment,
        applied,
        advancePending:
          Math.round((Number(tx.amount) - Number(tx.advanceAppliedAmount)) * 100) / 100,
      };
    });
  }

  /**
   * Deshace una liquidación por anticipo: revierte la obligación, anula el
   * voucher de traspaso, cancela el `Payment` de enlace y devuelve el saldo
   * aplicado al anticipo origen.
   */
  async cancelAdvanceApplication(companyId: number, paymentId: string) {
    return this.dataSource.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(Payment);
      const payment = await paymentRepo.findOne({
        where: { id: paymentId, companyId },
      });
      if (!payment) throw new NotFoundException('Pago no encontrado');
      if (payment.paymentMethod !== 'advance') {
        throw new BadRequestException(
          'Solo se pueden deshacer liquidaciones realizadas con anticipos',
        );
      }
      if (payment.status !== 'completed') {
        throw new BadRequestException('La liquidación ya está deshecha');
      }

      await this.revertPaymentObligation(companyId, payment, manager);
      await this.cancelPaymentVouchers(companyId, payment, manager);
      payment.status = 'cancelled';
      await paymentRepo.save(payment);

      // Devolver el saldo aplicado al anticipo origen.
      const txRepo = manager.getRepository(BankTransaction);
      const advance = await txRepo.findOne({
        where: { companyId, transactionNumber: payment.referenceNumber! },
      });
      if (advance && ADVANCE_CONCEPTS.has(advance.counterpartConceptCode ?? '')) {
        advance.advanceAppliedAmount = Math.max(
          0,
          Math.round(
            (Number(advance.advanceAppliedAmount || 0) - Number(payment.amount)) * 100,
          ) / 100,
        );
        await txRepo.save(advance);
      }

      return { cancelled: true };
    });
  }

  /** Liquidaciones por anticipo vinculadas a un comprobante (Payment 'advance'). */
  async getAdvanceApplications(companyId: number, txId: string) {
    const tx = await this.txRepo.findOneBy({ id: txId, companyId });
    if (!tx) throw new NotFoundException('Anticipo no encontrado');
    return this.paymentRepo.find({
      where: {
        companyId,
        referenceNumber: tx.transactionNumber,
        paymentMethod: 'advance' as any,
      },
      order: { paymentDate: 'DESC' },
    });
  }

  async reverseBankTransaction(
    companyId: number,
    referenceNumber: string,
    description?: string,
    manager?: EntityManager,
    bankTransactionId?: string,
  ) {
    const txRepo = manager ? manager.getRepository(BankTransaction) : this.txRepo;

    const where = bankTransactionId
      ? { companyId, id: bankTransactionId }
      : { companyId, referenceNumber };
    const original = await txRepo.findOne({ where });
    if (!original) {
      throw new NotFoundException(
        `No se encontró BankTransaction con ${bankTransactionId ? `id ${bankTransactionId}` : `reference ${referenceNumber}`}`,
      );
    }

    const existingReversal = await txRepo.findOne({
      where: { companyId, parentTransactionId: original.id },
    });
    if (existingReversal) {
      this.logger.warn(`Reversión ya existe para BankTransaction ${original.id}`);
      return existingReversal;
    }

    const reverseNumber = await this.sequenceService.nextFormatted(
      companyId,
      'bank-transaction',
      'REV-TXB',
      { year: 0, padding: 6 },
    );

    const reverseType = original.transactionType === 'credit' ? 'debit' : 'credit';
    const reversal = txRepo.create({
      companyId,
      bankAccountId: original.bankAccountId,
      transactionNumber: reverseNumber,
      transactionDate: new Date().toISOString().split('T')[0],
      transactionType: reverseType,
      amount: original.amount,
      currency: original.currency,
      exchangeRate: original.exchangeRate,
      description: description || `Reverso de ${original.transactionNumber}`,
      referenceNumber: `REV-${original.referenceNumber || original.transactionNumber}`,
      category: original.category,
      counterpartConceptCode: original.counterpartConceptCode,
      counterpartyAccount: original.counterpartyAccount,
      counterpartyName: original.counterpartyName,
      counterpartyBank: original.counterpartyBank,
      parentTransactionId: original.id,
      sourceModule: 'reversal',
    });
    const saved = await txRepo.save(reversal);

    await this.applyBankBalanceDelta(
      companyId,
      original.bankAccountId,
      reverseType === 'credit' ? Number(original.amount) : -Number(original.amount),
      manager,
    );

    // Concepto 38: la contraria también revierte su movimiento y se
    // registra el espejo del reverso para que quede en su historial.
    if (original.counterpartConceptCode === BANK_TRANSFER_CONCEPT &&
        (original.counterpartyBank || (await this.findTransferLinked(companyId, original, manager)))) {
      const counterpart = await this.resolveStoredTransferCounterpart(
        companyId,
        original.counterpartyBank,
        original.bankAccountId,
        manager,
      );
      if (counterpart) {
        await this.applyBankBalanceDelta(
          companyId,
          counterpart.id,
          reverseType === 'credit' ? -Number(original.amount) : Number(original.amount),
          manager,
        );
        const originalBank = await (manager ? manager.getRepository(BankAccount) : this.bankRepo)
          .findOneBy({ id: original.bankAccountId, companyId });
        if (originalBank) {
          const revMirror = await this.createTransferMirror(
            companyId,
            saved,
            originalBank,
            counterpart,
            manager,
          );
          saved.linkedTransactionId = revMirror.id;
          await txRepo.save(saved);
        }
      }
    }

    this.logger.log(`BankTransaction ${original.transactionNumber} reversada por ${saved.transactionNumber}`);
    return saved;
  }

  // ══════════════════════════════════════════════════════════
  // ── PAGOS (Cobros y Pagos) ──
  // ══════════════════════════════════════════════════════════

  async findAllPayments(companyId: number, filters?: any) {
    const qb = this.paymentRepo
      .createQueryBuilder('p')
      .where('p.company_id = :companyId', { companyId })
      .leftJoinAndSelect('p.bankAccount', 'ba')
      .orderBy('p.payment_date', 'DESC');

    if (filters?.paymentType) qb.andWhere('p.payment_type = :type', { type: filters.paymentType });
    if (filters?.status) qb.andWhere('p.status = :status', { status: filters.status });
    if (filters?.fromDate) qb.andWhere('p.payment_date >= :from', { from: filters.fromDate });
    if (filters?.toDate) qb.andWhere('p.payment_date <= :to', { to: filters.toDate });

    return qb.getMany();
  }

  async findOnePayment(companyId: number, id: string) {
    const payment = await this.paymentRepo.findOne({
      where: { id, companyId },
      relations: ['bankAccount', 'accountReceivable', 'accountPayable', 'allocations', 'allocations.accountReceivable', 'allocations.accountPayable'],
    });
    if (!payment) throw new NotFoundException(`Pago ${id} no encontrado`);
    return payment;
  }

/**
 * Reparte `amount` entre las obligaciones en el orden recibido:
 * cada una recibe min(saldoRestante, balanceAmount). Falla si el
 * monto excede la suma de saldos o si alguna ya está saldada.
 */
private async resolveObligationAllocations(
  companyId: number,
  receivableIds: string[] | undefined,
  payableIds: string[] | undefined,
  amount: number,
  manager: EntityManager,
): Promise<{ ar?: AccountReceivable; ap?: AccountPayable; amount: number }[]> {
  const isReceivable = !!receivableIds?.length;
  const ids = [...new Set(isReceivable ? receivableIds! : payableIds || [])];
  if (!ids.length) return [];

  const repo = isReceivable
    ? manager.getRepository(AccountReceivable)
    : manager.getRepository(AccountPayable);
  const obligations = await repo.find({ where: { id: In(ids), companyId } as any });
  const byId = new Map<string, any>(obligations.map((o: any) => [o.id, o] as [string, any]));

   // Mismo tercero en todas (el frontend ya filtra por nombre; se valida igual).
  const partyOf = (o: any) => isReceivable ? o.customerName : o.supplierName;
  const firstOb: any = byId.get(ids[0]);
  const party = firstOb ? String(partyOf(firstOb) || '').trim().toLowerCase() : '';

  const allocations: { ar?: AccountReceivable; ap?: AccountPayable; amount: number }[] = [];
  let remaining = amount;
  for (const id of ids) {
    const ob: any = byId.get(id);
    if (!ob) throw new NotFoundException(`Obligación ${id} no encontrada`);
    if (String(partyOf(ob) || '').trim().toLowerCase() !== party) {
      throw new BadRequestException('Las obligaciones deben pertenecer al mismo cliente/proveedor');
    }
    const settled = isReceivable
      ? ['paid', 'written_off', 'cancelled']
      : ['paid', 'cancelled'];
    if (settled.includes(ob.status)) {
      const num = ob.arNumber || ob.apNumber;
      throw new BadRequestException(`La obligación ${num} ya está ${ob.status}`);
    }
    const portion = Math.min(remaining, Number(ob.balanceAmount));
    if (portion <= 0.009) continue;
    allocations.push({ ...(isReceivable ? { ar: ob } : { ap: ob }), amount: Math.round(portion * 100) / 100 });
    remaining = Math.round((remaining - portion) * 100) / 100;
    if (remaining <= 0.009) break;
  }
    if (remaining > 0.01) {
    throw new BadRequestException(
      `El importe (${amount.toFixed(2)}) excede el saldo total de las obligaciones seleccionadas`,
    );
  }
  if (!allocations.length) {
    throw new BadRequestException('Las obligaciones seleccionadas no tienen saldo pendiente');
  }
  return allocations;
}
  /** Allocations de un pago; fallback al campo simple para pagos antiguos. */
  private async loadPaymentAllocations(
    companyId: number,
    payment: Payment,
    manager: EntityManager,
  ): Promise<PaymentAllocation[]> {
    const allocs = await manager.getRepository(PaymentAllocation).find({
      where: { paymentId: payment.id, companyId },
      order: { createdAt: 'ASC' },
    });
    if (allocs.length) return allocs;
    if (!payment.accountReceivableId && !payment.accountPayableId) return [];
    return [
      {
        accountReceivableId: payment.accountReceivableId,
        accountPayableId: payment.accountPayableId,
        amount: Number(payment.amount),
      } as PaymentAllocation,
    ];
  }

  /** Suma `portion` a la obligación de una allocation (sentido aplicar). */
  private async applyObligationPortion(
    companyId: number,
    payment: Payment,
    alloc: { accountReceivableId?: string | null; accountPayableId?: string | null; amount: number },
    manager: EntityManager,
  ): Promise<void> {
    const portion = Number(alloc.amount);
    if (alloc.accountReceivableId) {
      const arRepo = manager.getRepository(AccountReceivable);
      const ar = await arRepo.findOne({ where: { id: alloc.accountReceivableId, companyId } });
      if (ar) {
        ar.paidAmount = Math.round((Number(ar.paidAmount) + portion) * 100) / 100;
        ar.balanceAmount = Math.round((Number(ar.originalAmount) - Number(ar.paidAmount)) * 100) / 100;
        ar.lastPaymentDate = payment.paymentDate;
        ar.lastPaymentAmount = portion;
        ar.status = (ar.balanceAmount <= 0.009 ? 'paid' : Number(ar.paidAmount) > 0 ? 'partial' : 'pending') as any;
        await arRepo.save(ar);
        await this.syncInvoiceStatusFromReceivable(companyId, ar, manager);
      }
    }
    if (alloc.accountPayableId) {
      const apRepo = manager.getRepository(AccountPayable);
      const ap = await apRepo.findOne({ where: { id: alloc.accountPayableId, companyId } });
      if (ap) {
        ap.paidAmount = Math.round((Number(ap.paidAmount) + portion) * 100) / 100;
        ap.balanceAmount = Math.round((Number(ap.originalAmount) - Number(ap.paidAmount)) * 100) / 100;
        ap.lastPaymentDate = payment.paymentDate;
        ap.lastPaymentAmount = portion;
        ap.status = (ap.balanceAmount <= 0.009 ? 'paid' : Number(ap.paidAmount) > 0 ? 'partial' : 'pending') as any;
        await apRepo.save(ap);
      }
    }
  }

  /** Resta `portion` de la obligación de una allocation (sentido revertir). */
  private async revertObligationPortion(
    companyId: number,
    alloc: { accountReceivableId?: string | null; accountPayableId?: string | null; amount: number },
    manager: EntityManager,
  ): Promise<void> {
    const portion = Number(alloc.amount);
    if (alloc.accountReceivableId) {
      const arRepo = manager.getRepository(AccountReceivable);
      const ar = await arRepo.findOne({ where: { id: alloc.accountReceivableId, companyId } });
      if (ar) {
        ar.paidAmount = Math.max(0, Math.round((Number(ar.paidAmount) - portion) * 100) / 100);
        ar.balanceAmount = Math.round((Number(ar.originalAmount) - Number(ar.paidAmount)) * 100) / 100;
        ar.status = (ar.balanceAmount <= 0.009 ? 'paid' : Number(ar.paidAmount) > 0 ? 'partial' : 'pending') as any;
        await arRepo.save(ar);
        await this.syncInvoiceStatusFromReceivable(companyId, ar, manager);
      }
    }
    if (alloc.accountPayableId) {
      const apRepo = manager.getRepository(AccountPayable);
      const ap = await apRepo.findOne({ where: { id: alloc.accountPayableId, companyId } });
      if (ap) {
        ap.paidAmount = Math.max(0, Math.round((Number(ap.paidAmount) - portion) * 100) / 100);
        ap.balanceAmount = Math.round((Number(ap.originalAmount) - Number(ap.paidAmount)) * 100) / 100;
        ap.status = (ap.balanceAmount <= 0.009 ? 'paid' : Number(ap.paidAmount) > 0 ? 'partial' : 'pending') as any;
        await apRepo.save(ap);
      }
    }
  }

 /** IDs de CxC cubiertos por un pago (allocations o fallback al campo simple). */
private async getPaymentArIds(
  companyId: number,
  payment: Payment,
  manager: EntityManager,
): Promise<string[]> {
  const allocs = await this.loadPaymentAllocations(companyId, payment, manager);
  return allocs
    .map((a) => a.accountReceivableId)
    .filter((x): x is string => !!x);
}

/** IDs de CxP cubiertos por un pago (allocations o fallback al campo simple). */
private async getPaymentApIds(
  companyId: number,
  payment: Payment,
  manager: EntityManager,
): Promise<string[]> {
  const allocs = await this.loadPaymentAllocations(companyId, payment, manager);
  return allocs
    .map((a) => a.accountPayableId)
    .filter((x): x is string => !!x);
}

/** Compara dos conjuntos de IDs ignorando orden y duplicados. */
private sameIdSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((x) => setB.has(x));
}


  /**
   * `voucherExtras` y `cashFields` solo los pasan flujos internos (Caja):
   * ajustan el asiento y los datos del movimiento de caja.
   */
  async createPayment(
    companyId: number,
    data: any,
    voucherExtras?: PaymentVoucherExtras,
    cashFields?: Partial<CashMovement>,
  ) {
    const amount = Number(data.amount);
    if (!(amount > 0)) {
      throw new BadRequestException('El importe del pago debe ser mayor que cero');
    }

    let counterpartAccount: string | undefined;
    let counterpartReference: string | undefined;
    

    const result = await this.dataSource.transaction(async (manager) => {
    

    // Normalizar entrada: ID simple o array de IDs (multi-liquidación).
    const arIds = Array.isArray(data.accountReceivableIds) && data.accountReceivableIds.length
      ? data.accountReceivableIds
      : data.accountReceivableId ? [data.accountReceivableId] : undefined;
    const apIds = Array.isArray(data.accountPayableIds) && data.accountPayableIds.length
      ? data.accountPayableIds
      : data.accountPayableId ? [data.accountPayableId] : undefined;

    const allocations = await this.resolveObligationAllocations(
      companyId, arIds, apIds, amount, manager,
    );

    // La primera obligación define la referencia/contrapartida general del pago.
    const firstAr = allocations.find((a) => a.ar)?.ar;
    const firstAp = allocations.find((a) => a.ap)?.ap;
    const counterpartAllocations: NonNullable<PaymentVoucherExtras['counterpartAllocations']> = [];

    for (const a of allocations) {
      if (a.ar) {
        const ar = a.ar;
        counterpartReference = counterpartReference || ar.customerNit || ar.customerId || ar.customerName;
        let subCode: string | null = null;
        let subName: string | undefined;
        subCode = ar.receivableSubaccount || null;
        if (subCode) {
          const sub = await manager.getRepository(Account).findOneBy({ companyId, code: subCode });
          subName = sub?.name;
        }
        // CxC de trabajador: acredita la 334 con su subcuenta (no la 135).
        if (ar.thirdPartyType === 'worker') {
          counterpartAccount = counterpartAccount || '334';
        }
        counterpartAllocations.push({
          accountCode: ar.thirdPartyType === 'worker' ? '334' : '135',
          subaccountCode: subCode,
          subaccountName: subName,
          amount: a.amount,
          reference: this.receivableReference(ar),
        });
      }
      if (a.ap) {
        const ap = a.ap;
        counterpartAccount = ap.accountCode || counterpartAccount;
        counterpartReference = counterpartReference || ap.supplierNit || ap.supplierName;
              counterpartAllocations.push({
          accountCode: ap.accountCode || undefined,
          subaccountCode: ap.counterpartSubaccount || null,
          amount: a.amount,
          reference: ap.supplierNit || ap.supplierName,
        });
      }
    }

    const paymentNumber = await this.sequenceService.nextFormatted(
      companyId,
      'payment',
      'PAG',
      { manager },
    );
        const paymentData: Partial<Payment> = {
      ...pick(data, PAYMENT_FIELDS),
      companyId,
      paymentNumber,
      status: 'completed',
    } as Partial<Payment>;
    // Compat: el FK simple apunta a la primera obligación (los arrays no están en PAYMENT_FIELDS).
    if (firstAr) paymentData.accountReceivableId = firstAr.id;
    if (firstAp) paymentData.accountPayableId = firstAp.id;
    const paymentRepo = manager.getRepository(Payment);
    const payment = paymentRepo.create(paymentData as Payment);
    const saved = await paymentRepo.save(payment);

        // Guardar allocations y aplicar cada porción a su obligación.
    // Se guardan en serie para que createdAt conserve el orden de selección.
    if (allocations.length) {
      const allocRepo = manager.getRepository(PaymentAllocation);
      for (const a of allocations) {
        await allocRepo.save(
          allocRepo.create({
            paymentId: saved.id,
            companyId,
            accountReceivableId: a.ar?.id || null,
            accountPayableId: a.ap?.id || null,
            amount: a.amount,
          }),
        );
        await this.applyObligationPortion(
          companyId,
          saved,
          { accountReceivableId: a.ar?.id, accountPayableId: a.ap?.id, amount: a.amount },
          manager,
        );
      }
    }

    await this.createPaymentVoucher(
      companyId,
      saved,
      { ...data, counterpartAccount, counterpartReference },
      manager,
            {
        ...voucherExtras,
        ...(counterpartAllocations.length ? { counterpartAllocations } : {}),
      },
    );

    if (data.paymentMethod === 'bank_transfer' || data.paymentMethod === 'check' ||
        data.paymentMethod === 'credit_card' || data.paymentMethod === 'debit_card') {
      if (data.bankAccountId) {
        await this.registerBankMovementFromPayment(companyId, saved, data, manager);
      }
    } else if (data.paymentMethod === 'cash') {
      await this.registerCashMovementFromPayment(companyId, saved, data, manager, cashFields);
    }

    return saved;
    });

    return result;
  }

  /**
   * Sincroniza el estado de la factura origen con el estado actual de la CxC.
   *
   * - Busca la factura por `invoiceId` y, si la CxC no lo tiene persistido,
   *   por `invoiceNumber` (backfill automático del vínculo).
   * - `ar.status === 'paid'`       → factura `paid`.
   * - `ar.paidAmount > 0`          → factura `partial`.
   * - sin pagos (reversión total)  → factura vuelve a `pending`.
   */
  private async syncInvoiceStatusFromReceivable(
    companyId: number,
    ar: AccountReceivable,
    manager?: EntityManager,
  ) {
    const invoiceRepo = manager
      ? manager.getRepository(Invoice)
      : this.invoiceRepo;

    let invoice: Invoice | null = null;
    if (ar.invoiceId) {
      invoice = await invoiceRepo.findOne({
        where: { id: ar.invoiceId, companyId },
      });
    }
    if (!invoice && ar.invoiceNumber) {
      invoice = await invoiceRepo.findOne({
        where: { invoiceNumber: ar.invoiceNumber, companyId } as any,
      });
      if (invoice && !ar.invoiceId) {
        ar.invoiceId = invoice.id;
        const arRepo = manager
          ? manager.getRepository(AccountReceivable)
          : this.arRepo;
        await arRepo.save(ar);
      }
    }

    if (!invoice || invoice.status === 'cancelled') return;

    const newStatus: string =
      ar.status === 'paid'
        ? 'paid'
        : Number(ar.paidAmount) > 0
          ? 'partial'
          : 'pending';

    if (invoice.status !== newStatus) {
      invoice.status = newStatus as any;
      await invoiceRepo.save(invoice);
      this.logger.log(
        `Factura ${invoice.invoiceNumber} sincronizada a '${newStatus}' ` +
          `desde la CxC ${ar.arNumber}`,
      );
    }
  }

  private async registerBankMovementFromPayment(companyId: number, payment: Payment, data: any, manager?: EntityManager) {
    const ba = await this.findOneBankAccount(companyId, data.bankAccountId, manager);
    if (!ba) return;

    const isIncome = data.paymentType === 'receivable';
    const transactionNumber = await this.sequenceService.nextFormatted(
      companyId,
      'bank-transaction',
      'TXB',
      { manager },
    );

    const txRepo = manager ? manager.getRepository(BankTransaction) : this.txRepo;
    const tx = txRepo.create({
      transactionNumber,
      transactionDate: data.paymentDate,
      transactionType: isIncome ? 'credit' : 'debit',
      amount: data.amount,
      currency: data.currency || 'CUP',
      exchangeRate: data.exchangeRate || 1,
      description: `${isIncome ? 'Cobro' : 'Pago'} ${payment.paymentNumber} - ${data.description || ''}`.trim(),
      referenceNumber: payment.paymentNumber,
      counterpartyName: data.counterpartyName || null,
      bankAccountId: data.bankAccountId,
      companyId,
      sourceModule: 'payment',
    });
    await txRepo.save(tx);

    await this.applyBankBalanceDelta(
      companyId,
      ba.id,
      isIncome ? Number(data.amount) : -Number(data.amount),
      manager,
    );

    this.logger.log(`BankTransaction ${tx.transactionNumber} creada desde Payment ${payment.paymentNumber}`);
  }

  private async registerCashMovementFromPayment(
    companyId: number,
    payment: Payment,
    data: any,
    manager?: EntityManager,
    cashFields?: Partial<CashMovement>,
  ) {
    const cashRegisterRepo = manager ? manager.getRepository(CashRegister) : this.cashRegisterRepo;
    const isIncome = data.paymentType === 'receivable';
    // Desde Caja (liquidación de documentos) llega la caja elegida; desde
    // Pagos se usa la caja abierta o la predeterminada.
    if (data.cashRegisterId) {
      await this.findOpenCashRegisterFor(companyId, data.cashRegisterId, isIncome ? null : Number(data.amount), manager);
    }
    let cashRegister = data.cashRegisterId
      ? await cashRegisterRepo.findOne({ where: { id: data.cashRegisterId, companyId } })
      : await cashRegisterRepo.findOne({ where: { companyId, status: 'open' } });
    if (!cashRegister) {
      cashRegister = await cashRegisterRepo.findOne({
        where: { companyId, isDefault: true },
      });
    }
    if (!cashRegister) {
      this.logger.warn(`No hay caja abierta ni default para companyId=${companyId}. Pago en efectivo registrado sin movimiento de caja.`);
      return;
    }

    const movementNumber = await this.sequenceService.nextFormatted(
      companyId,
      'cash-movement',
      'CAJ',
      { manager },
    );

    const newBalance = isIncome
      ? Number(cashRegister.currentBalance) + Number(data.amount)
      : Number(cashRegister.currentBalance) - Number(data.amount);

    const cashMovementRepo = manager ? manager.getRepository(CashMovement) : this.cashMovementRepo;
    const cm = cashMovementRepo.create({
      movementNumber,
      movementDate: new Date(data.paymentDate),
      movementType: isIncome ? 'income' : 'expense',
      amount: data.amount,
      balanceAfter: newBalance,
      description: `${isIncome ? 'Cobro' : 'Pago'} ${payment.paymentNumber} - ${data.description || ''}`.trim(),
      documentType: data.documentType || (isIncome ? 'recibo_cobro' : 'vale_caja'),
      documentNumber: payment.paymentNumber,
      counterpartyName: data.counterpartyName || null,
      concept: data.concept || null,
      paymentId: payment.id,
      cashRegisterId: cashRegister.id,
      companyId,
      ...(cashFields ?? {}),
    });
    await cashMovementRepo.save(cm);

    cashRegister.currentBalance = newBalance;
    await cashRegisterRepo.save(cashRegister);

    if (newBalance > Number(cashRegister.maxRetentionLimit)) {
      this.logger.warn(
        `Caja ${cashRegister.registerCode} excede límite de retención: $${newBalance} > $${cashRegister.maxRetentionLimit}. Se debe depositar en banco.`,
      );
    }

    this.logger.log(`CashMovement ${cm.movementNumber} creada desde Payment ${payment.paymentNumber}`);
  }

  private async createPaymentVoucher(
    companyId: number,
    payment: Payment,
    data: any,
    manager?: EntityManager,
    extras?: PaymentVoucherExtras,
  ) {
    const isIncome = data.paymentType === 'receivable';
    const rate = Number(extras?.voucherRate) > 0 ? Number(extras!.voucherRate) : 1;
    const amount = Math.round(Number(data.amount) * rate * 100) / 100;

    let treasuryMapping: MappingType;
    if (data.paymentMethod === 'cash') {
      treasuryMapping = MappingType.TREASURY_CASH;
    } else if (
      data.paymentMethod === 'bank_transfer' ||
      data.paymentMethod === 'check'
    ) {
      treasuryMapping = MappingType.TREASURY_BANK;
    } else if (
      data.paymentMethod === 'credit_card' ||
      data.paymentMethod === 'debit_card'
    ) {
      treasuryMapping = MappingType.TREASURY_CARD;
    } else {
      treasuryMapping = MappingType.TREASURY_CASH;
    }

    // Operaciones bancarias: la cuenta es la que el usuario vinculó a la cuenta
    // bancaria en Finanzas, nunca una por defecto. El efectivo va a Caja.
    let cashAccountCode: string;
    if (treasuryMapping === MappingType.TREASURY_CASH) {
      cashAccountCode =
        extras?.cashAccountCode ||
        (await this.accountMappingService.getAccountForMapping(companyId, treasuryMapping)) || '101';
    } else {
      const bankAccountId = payment.bankAccountId || data.bankAccountId;
      if (!bankAccountId) {
        throw new BadRequestException('Seleccione la cuenta bancaria de la operación');
      }
      const linkedBank = await (manager ? manager.getRepository(BankAccount) : this.bankRepo).findOneBy({
        id: bankAccountId,
        companyId,
      });
      if (!linkedBank) throw new NotFoundException('Cuenta bancaria no encontrada');
      cashAccountCode = this.bankAccountingCode(linkedBank);
    }

    const lines: any[] = [];

        if (isIncome) {
      const receivableAccount =
        extras?.counterpartAccount ||
        data.counterpartAccount ||
        (await this.accountMappingService.getAccountForMapping(companyId, MappingType.INVOICE_RECEIVABLE)) ||
        '135';
      lines.push({
        accountCode: cashAccountCode,
        debit: amount,
        credit: 0,
        description: `Ingreso por ${data.paymentMethod}`,
      });
      if (extras?.counterpartAllocations?.length) {
        // Una línea de crédito por grupo cuenta+subcuenta (multi-liquidación).
        const groups = new Map<string, { accountCode: string; subaccountCode?: string | null; subaccountName?: string | null; amount: number; reference?: string | null }>();
        for (const ca of extras.counterpartAllocations) {
          const code = ca.accountCode || receivableAccount;
          const key = `${code}|${ca.subaccountCode || ''}`;
          const g = groups.get(key) || {
            accountCode: code,
            subaccountCode: ca.subaccountCode,
            subaccountName: ca.subaccountName,
            amount: 0,
            reference: ca.reference,
          };
          g.amount = Math.round((g.amount + Number(ca.amount)) * 100) / 100;
          groups.set(key, g);
        }
        for (const g of groups.values()) {
          const portion = Math.round(Number(g.amount) * rate * 100) / 100;
          lines.push({
            accountCode: g.accountCode,
            debit: 0,
            credit: portion,
            description: `Cobro ${payment.paymentNumber} - ${data.description || ''}`,
            reference: g.reference || data.counterpartReference || data.counterpartyName || null,
            ...(g.subaccountCode
              ? { subaccountCode: g.subaccountCode, subaccountName: g.subaccountName }
              : {}),
          });
        }
      } else {
        lines.push({
          accountCode: receivableAccount,
          debit: 0,
          credit: amount,
          description: `Cobro ${payment.paymentNumber} - ${data.description || ''}`,
          reference: data.counterpartReference || data.counterpartyName || null,
          ...(extras?.counterpartSubaccount
            ? { subaccountCode: extras.counterpartSubaccount, subaccountName: extras.counterpartSubaccountName }
            : {}),
        });
      }
    } else {
      const payableAccount =
        extras?.counterpartAccount ||
        data.counterpartAccount ||
        (await this.accountMappingService.getAccountForMapping(companyId, MappingType.PURCHASE_ORDER)) ||
        '405';
            if (extras?.counterpartAllocations?.length) {
        // Una línea de débito por grupo cuenta+subcuenta (multi-liquidación).
        const groups = new Map<string, { accountCode: string; subaccountCode?: string | null; subaccountName?: string | null; amount: number; reference?: string | null }>();
        for (const ca of extras.counterpartAllocations) {
          const code = ca.accountCode || payableAccount;
          const key = `${code}|${ca.subaccountCode || ''}`;
          const g = groups.get(key) || {
            accountCode: code,
            subaccountCode: ca.subaccountCode,
            subaccountName: ca.subaccountName,
            amount: 0,
            reference: ca.reference,
          };
          g.amount = Math.round((g.amount + Number(ca.amount)) * 100) / 100;
          groups.set(key, g);
        }
        for (const g of groups.values()) {
          const portion = Math.round(Number(g.amount) * rate * 100) / 100;
          lines.push({
            accountCode: g.accountCode,
            debit: portion,
            credit: 0,
            description: `Pago ${payment.paymentNumber} - ${data.description || ''}`,
            reference: g.reference || data.counterpartReference || data.counterpartyName || null,
            ...(g.subaccountCode
              ? { subaccountCode: g.subaccountCode, subaccountName: g.subaccountName }
              : {}),
          });
        }
      } else {
        lines.push({
          accountCode: payableAccount,
          debit: amount,
          credit: 0,
          description: `Pago ${payment.paymentNumber} - ${data.description || ''}`,
          reference: data.counterpartReference || data.counterpartyName || null,
          ...(extras?.counterpartSubaccount
            ? { subaccountCode: extras.counterpartSubaccount, subaccountName: extras.counterpartSubaccountName }
            : {}),
        });
      }
      lines.push({
        accountCode: cashAccountCode,
        debit: 0,
        credit: amount,
        description: `Pago por ${data.paymentMethod}`,
      });
    }

    try {
      await this.voucherService.createVoucherFromModule(
        companyId,
        'finance',
        payment.id,
        {
          date: data.paymentDate || new Date().toISOString().split('T')[0],
          description: `${isIncome ? 'Cobro' : 'Pago'} ${payment.paymentNumber} - ${data.description || ''}`,
          type: isIncome ? 'receipt' : 'payment',
          reference: payment.paymentNumber,
          createdBy: data.performedBy || 'Sistema',
          lines,
        },
        manager,
      );
      this.logger.log(`Voucher generado para Payment ${payment.paymentNumber}`);
    } catch (error) {
      this.logger.error(`Error generando voucher para Payment ${payment.paymentNumber}: ${error instanceof Error ? error.message : String(error)}`);
      throw error;
    }
  }

  async getPaymentStatistics(companyId: number) {
    const all = await this.paymentRepo.find({ where: { companyId } });
    const received = all.filter(p => p.paymentType === 'receivable' && p.status === 'completed');
    const paid = all.filter(p => p.paymentType === 'payable' && p.status === 'completed');
    const totalReceived = received.reduce((s, p) => s + Number(p.amount), 0);
    const totalPaid = paid.reduce((s, p) => s + Number(p.amount), 0);
    return {
      total: all.length,
      receivedCount: received.length,
      paidCount: paid.length,
      totalReceived,
      totalPaid,
    };
  }

  // ══════════════════════════════════════════════════════════
  // ── CAJA (Efectivo - Cuenta 101) ──
  // ══════════════════════════════════════════════════════════

  async findAllCashRegisters(companyId: number) {
    return this.cashRegisterRepo.find({
      where: { companyId },
      order: { registerName: 'ASC' },
    });
  }

  async findOneCashRegister(companyId: number, id: string) {
    const cr = await this.cashRegisterRepo.findOne({
      where: { id, companyId },
      relations: ['movements'],
    });
    if (!cr) throw new NotFoundException(`Caja ${id} no encontrada`);
    return cr;
  }

  async createCashRegister(companyId: number, data: any, actor?: { name?: string }) {
    const registerCode = data.registerCode || await this.sequenceService.nextFormatted(
      companyId,
      'cash-register',
      'CAJA',
      { year: 0, padding: 3 },
    );
    data.accountingAccount = await this.validateCashAccountingAccount(companyId, data.accountingAccount);
    if (!data.accountingAccount) {
      throw new BadRequestException('Seleccione la cuenta contable del fondo');
    }
    this.validateCashFund(data);

    // Autorización del fondo (Res. 494/2016): obligatoria antes de fondear.
    const authorizedAmount = Number(data.authorizedAmount);
    if (!(authorizedAmount > 0)) {
      throw new BadRequestException(
        'Indique el importe autorizado del fondo (respaldo de la autorización del jefe de la entidad)',
      );
    }
    const fundCurrency = data.currency || 'CUP';
    const fundBank = await this.validateFundBankAccount(companyId, data.bankAccountId, fundCurrency);
    if (!fundBank) {
      throw new BadRequestException('Seleccione la cuenta bancaria que financia el fondo');
    }
    const authReference = String(data.authorizationReference ?? '').trim();
    if (!authReference) {
      throw new BadRequestException('Indique la referencia de la autorización del importe del fondo');
    }

    // El saldo de caja se captura en CUP; el fondo lleva su saldo en su moneda.
    const openingBalance = data.cashBalanceCup !== undefined
      ? Math.round((Number(data.cashBalanceCup) / Number(data.exchangeRate)) * 100) / 100
      : Number(data.openingBalance ?? data.currentBalance ?? 0);
    const openedAt = data.openingDate ? new Date(data.openingDate) : new Date();

    return this.dataSource.transaction(async (manager) => {
      const crRepo = manager.getRepository(CashRegister);
      const authRepo = manager.getRepository(CashRegisterAuthorization);
      const changedBy = actor?.name ?? null;

      // El fondo nace con saldo 0: el recibo de apertura lo fondea (evita doble suma).
      const cr = crRepo.create({
        ...pick(data, CASH_REGISTER_FIELDS),
        companyId,
        registerCode,
        status: 'open' as const,
        openingBalance,
        currentBalance: 0,
        authorizedAmount,
        bankAccountId: fundBank.id,
        authorizedAt: new Date(),
        authorizedBy: changedBy,
        authorizationReference: authReference,
        lastOpeningDate: openedAt,
      });
      const savedResult = await crRepo.save(cr);
      const saved = Array.isArray(savedResult) ? savedResult[0] : savedResult;

      // Versiones iniciales del historial de autorización.
      await authRepo.save(authRepo.create({
        cashRegisterId: saved.id, companyId, eventType: 'amount',
        previousAmount: null, newAmount: authorizedAmount,
        reference: authReference, changedBy,
      }));
      await authRepo.save(authRepo.create({
        cashRegisterId: saved.id, companyId, eventType: 'bank_account',
        previousBankAccountId: null, newBankAccountId: fundBank.id,
        reference: authReference, changedBy,
      }));

      // Apertura con saldo: Recibo de Ingreso de fondo (asiento + mov. banco).
      if (openingBalance > 0) {
        await this.createFundReceipt(
          companyId,
          saved,
          { ...data, amount: openingBalance },
          manager,
          'apertura',
        );
      }
      return manager.getRepository(CashRegister).findOneBy({ id: saved.id });
    });
  }  

  async updateCashRegister(companyId: number, id: string, data: any) {
    const cr = await this.findOneCashRegister(companyId, id);
    if (data.accountingAccount !== undefined) {
      data.accountingAccount = await this.validateCashAccountingAccount(companyId, data.accountingAccount);
      if (!data.accountingAccount) {
        throw new BadRequestException('Seleccione la cuenta contable del fondo');
      }
    }
    const fields: any = pick(data, CASH_REGISTER_UPDATE_FIELDS);
    // Los fondos antiguos guardan el tipo en texto libre: solo se valida si cambia.
    const fundChanged = fields.fondo !== undefined && fields.fondo !== cr.fondo;
    const merged: any = { ...cr, ...fields };
    this.validateCashFund(merged, fundChanged);
    fields.exchangeRate = merged.exchangeRate;
    Object.assign(cr, fields);
    return this.cashRegisterRepo.save(cr);
  }

  /** Datos del fondo: nombre, moneda, tasa, tipo y saldos. Normaliza la tasa (1 en CUP). */
  private validateCashFund(data: any, checkFundType = true): void {
    if (!String(data.registerName ?? '').trim()) {
      throw new BadRequestException('El nombre del fondo es obligatorio');
    }
    data.currency = data.currency || 'CUP';
    if (!CASH_CURRENCIES.includes(data.currency)) {
      throw new BadRequestException('La moneda del fondo debe ser CUP o USD');
    }
    if (data.currency === 'CUP') {
      data.exchangeRate = 1;
    } else if (!(Number(data.exchangeRate) > 1)) {
      throw new BadRequestException('La tasa de cambio de un fondo en USD debe ser mayor que 1');
    }
    if (checkFundType && !CASH_FUND_TYPES.includes(data.fondo)) {
      throw new BadRequestException('El tipo de fondo debe ser Apertura');
    }
    for (const key of ['cashBalanceCup', 'bookOpeningBalance', 'bookBalance']) {
      if (data[key] !== undefined && (isNaN(Number(data[key])) || Number(data[key]) < 0)) {
        throw new BadRequestException('Los saldos del fondo no pueden ser negativos');
      }
    }
  }

  /** La cuenta de la caja debe ser de Efectivo en Caja (101-108) o una de sus subcuentas. */
  private async validateCashAccountingAccount(companyId: number, code: string | null | undefined) {
    const value = String(code ?? '').trim();
    if (!value) return null;
    const parent = parseInt(value.split('-')[0], 10);
    if (isNaN(parent) || parent < 101 || parent > 108) {
      throw new BadRequestException('La cuenta contable de la caja debe ser de Efectivo en Caja (101-108)');
    }
    const exists = await this.dataSource.getRepository(Account).findOneBy({ companyId, code: value });
    if (!exists) {
      throw new BadRequestException(`La cuenta contable ${value} no existe en el nomenclador de la empresa`);
    }
    return value;
  }

  /** Cuenta de efectivo que mueve la caja: la que el usuario vinculó al fondo, sin valor por defecto. */
  private async cashAccountingCode(companyId: number, cr: CashRegister): Promise<string> {
    const code = cr.accountingAccount?.trim();
    if (!code) {
      throw new BadRequestException(
        `La caja ${cr.registerName} no tiene cuenta contable asignada. Asígnela en Cajas.`,
      );
    }
    return code;
  }

    /** Cuenta bancaria que financia el fondo: existe, activa y de la misma moneda. */
  private async validateFundBankAccount(
    companyId: number,
    bankAccountId: string | null | undefined,
    currency: string,
    manager?: EntityManager,
  ): Promise<BankAccount | null> {
    const id = String(bankAccountId ?? '').trim();
    if (!id) return null;
    const baRepo = manager ? manager.getRepository(BankAccount) : this.bankRepo;
    const ba = await baRepo.findOneBy({ id, companyId });
    if (!ba) throw new BadRequestException('La cuenta bancaria seleccionada no existe');
    if (ba.status === 'closed') {
      throw new BadRequestException(`La cuenta bancaria ${ba.accountNumber} está cerrada`);
    }
    if ((ba.currency || 'CUP') !== (currency || 'CUP')) {
      throw new BadRequestException(
        `La cuenta ${ba.accountNumber} es en ${ba.currency} y el fondo en ${currency}; deben coincidir`,
      );
    }
    return ba;
  }

    async openCashRegister(companyId: number, id: string, data?: any) {
    return this.dataSource.transaction(async (manager) => {
      const crRepo = manager.getRepository(CashRegister);
      const cr = await crRepo.findOne({
        where: { id, companyId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!cr) throw new NotFoundException(`Caja ${id} no encontrada`);
      if (cr.status === 'open') {
        throw new BadRequestException(`Caja ${cr.registerCode} ya está abierta`);
      }

      const target = data?.openingBalance !== undefined
        ? Number(data.openingBalance)
        : Number(cr.currentBalance);
      const delta = Math.round((target - Number(cr.currentBalance)) * 100) / 100;

      cr.status = 'open';
      cr.lastOpeningDate = new Date();
      cr.openingBalance = target;
      await crRepo.save(cr);

      if (delta > 0.009) {
        // La diferencia se fondea con recibo de fondo (tope = autorizado).
        await this.createFundReceipt(
          companyId,
          cr,
          { ...data, amount: delta },
          manager,
          'reposición',
        );
      } else {
        // Sin fondeo: solo se registra la reapertura (movimiento interno).
        const openingNumber = await this.sequenceService.nextFormatted(
          companyId, 'cash-movement', 'CAJ', { year: 0, padding: 6, manager },
        );
        await manager.getRepository(CashMovement).save(
          manager.getRepository(CashMovement).create({
            movementNumber: openingNumber,
            movementDate: new Date(),
            movementType: 'opening' as const,
            amount: Number(cr.currentBalance),
            balanceAfter: Number(cr.currentBalance),
            description: `Apertura de caja ${cr.registerCode}`,
            documentType: 'apertura' as const,
            cashRegisterId: cr.id,
            companyId,
          }),
        );
      }
      this.logger.log(`Caja ${cr.registerCode} abierta con saldo $${cr.currentBalance}`);
      return cr;
    });
  }

  async closeCashRegister(companyId: number, id: string) {
    const cr = await this.findOneCashRegister(companyId, id);
    if (cr.status !== 'open') {
      throw new BadRequestException(`Caja ${cr.registerCode} no está abierta`);
    }
        if (Math.abs(Number(cr.currentBalance)) > 0.009) {
      throw new BadRequestException(
        `El fondo ${cr.registerCode} tiene un saldo de ${Number(cr.currentBalance).toFixed(2)}. ` +
          'Devuelva el efectivo a la cuenta bancaria (depósito) antes de cerrar el fondo',
      );
    }

    cr.status = 'closed';
    cr.lastClosingDate = new Date();
    await this.cashRegisterRepo.save(cr);

    const closingNumber = await this.sequenceService.nextFormatted(companyId, 'cash-movement', 'CAJ', { year: 0, padding: 6 });
    const cm = this.cashMovementRepo.create({
      movementNumber: closingNumber,
      movementDate: new Date(),
      movementType: 'closing' as const,
      amount: Number(cr.currentBalance),
      balanceAfter: Number(cr.currentBalance),
      description: `Cierre de caja ${cr.registerCode} — Saldo final: $${cr.currentBalance}`,
      documentType: 'cierre' as const,
      cashRegisterId: cr.id,
      companyId,
    });
    await this.cashMovementRepo.save(cm);

    this.logger.log(`Caja ${cr.registerCode} cerrada con saldo $${cr.currentBalance}`);
    return cr;
  }

  /**
   * Cambia el importe autorizado o la cuenta bancaria del fondo, con
   * historial en cash_register_authorizations. Si el nuevo autorizado queda
   * por debajo del saldo, exige confirmación y devuelve el exceso al banco
   * (depósito: Débito banco / Crédito fondo).
   */
  async updateCashFundAuthorization(
    companyId: number,
    id: string,
    data: any,
    actor?: { name?: string },
  ) {
    return this.dataSource.transaction(async (manager) => {
      const crRepo = manager.getRepository(CashRegister);
      const authRepo = manager.getRepository(CashRegisterAuthorization);
      const cr = await crRepo.findOne({
        where: { id, companyId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!cr) throw new NotFoundException(`Caja ${id} no encontrada`);

      const changedBy = actor?.name ?? null;
      const reference = String(data.authorizationReference ?? data.reference ?? '').trim() || null;
      const reason = String(data.reason ?? '').trim() || null;

      // ── Cambio de cuenta bancaria vinculada ──
      if (data.bankAccountId !== undefined && String(data.bankAccountId ?? '') !== (cr.bankAccountId ?? '')) {
        const newBank = await this.validateFundBankAccount(companyId, data.bankAccountId, cr.currency, manager);
        if (!newBank) throw new BadRequestException('Seleccione la cuenta bancaria que financia el fondo');
        await authRepo.save(authRepo.create({
          cashRegisterId: cr.id, companyId, eventType: 'bank_account',
          previousBankAccountId: cr.bankAccountId, newBankAccountId: newBank.id,
          reference, reason, changedBy,
        }));
        cr.bankAccountId = newBank.id;
      }

      // ── Cambio de importe autorizado ──
      if (data.authorizedAmount !== undefined) {
        const next = Number(data.authorizedAmount);
        if (!(next > 0)) throw new BadRequestException('El importe autorizado debe ser mayor que cero');
        const prev = Number(cr.authorizedAmount ?? 0);
        if (Math.abs(next - prev) > 0.009) {
          if (!reference) {
            throw new BadRequestException('Indique la referencia de la autorización del nuevo importe');
          }
          const balance = Number(cr.currentBalance);
          if (next < balance - 0.009) {
            if (data.confirmDecrease !== true) {
              throw new BadRequestException(
                `El nuevo importe autorizado (${next.toFixed(2)}) es menor que el saldo actual (${balance.toFixed(2)}). ` +
                  `Se devolverán ${(balance - next).toFixed(2)} al banco. Confirme la operación`,
              );
            }
            if (!cr.bankAccountId) {
              throw new BadRequestException('El fondo no tiene cuenta bancaria vinculada para devolver el exceso');
            }
            const excess = Math.round((balance - next) * 100) / 100;
            await this.createCashMovement(companyId, {
              cashRegisterId: cr.id,
              movementType: 'expense',
              documentType: 'deposito_cuenta',
              bankAccountId: cr.bankAccountId,
              amount: excess,
              description: `Devolución por disminución del importe autorizado del fondo ${cr.registerCode}`,
              movementDate: new Date().toISOString().split('T')[0],
            }, manager);
          }
          await authRepo.save(authRepo.create({
            cashRegisterId: cr.id, companyId, eventType: 'amount',
            previousAmount: prev || null, newAmount: next,
            reference, reason, changedBy,
          }));
          cr.authorizedAmount = next;
          cr.authorizedAt = new Date();
          cr.authorizedBy = changedBy;
          cr.authorizationReference = reference;
        }
      }

      return crRepo.save(cr);
    });
  }

  /**
   * Reposición del fondo: recibo de fondo por defecto por
   * autorizado − saldo. Un monto distinto exige `confirmOverride: true`.
   */
  async replenishCashFund(companyId: number, id: string, data: any) {
    return this.dataSource.transaction(async (manager) => {
      const cr = await manager.getRepository(CashRegister).findOne({
        where: { id, companyId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!cr) throw new NotFoundException(`Caja ${id} no encontrada`);
      if (cr.status !== 'open') {
        throw new BadRequestException(`El fondo ${cr.registerCode} no está abierto`);
      }
      return this.createFundReceipt(companyId, cr, data, manager, 'reposición');
    });
  }

  /**
   * Reporte de regularización (fondos existentes): pendientes de autorizar,
   * con saldo sin recibo de apertura o sin cuenta bancaria vinculada.
   */
  async getCashFundReconciliationReport(companyId: number) {
    const regs = await this.cashRegisterRepo.find({ where: { companyId }, order: { registerName: 'ASC' } });
    const pendingAuthorization: any[] = [];
    const missingOpeningReceipt: any[] = [];
    const missingBankAccount: any[] = [];
    for (const cr of regs) {
      const balance = Number(cr.currentBalance);
      const authorized = Number(cr.authorizedAmount);
      if (!(authorized > 0)) {
        pendingAuthorization.push({
          id: cr.id, registerCode: cr.registerCode, registerName: cr.registerName,
          balance, authorizedAmount: cr.authorizedAmount,
        });
        continue;
      }
      if (balance > 0.009) {
        const receipt = await this.cashMovementRepo.findOne({
          where: { companyId, cashRegisterId: cr.id, fundReceiptKind: 'apertura', status: 'active' },
        });
        if (!receipt) {
          missingOpeningReceipt.push({
            id: cr.id, registerCode: cr.registerCode, registerName: cr.registerName,
            balance, authorizedAmount: authorized,
          });
        }
      }
      if (!cr.bankAccountId) {
        missingBankAccount.push({
          id: cr.id, registerCode: cr.registerCode, registerName: cr.registerName,
          balance, authorizedAmount: authorized,
        });
      }
    }
    return { pendingAuthorization, missingOpeningReceipt, missingBankAccount };
  }  

    /**
   * Conciliación de saldos por cuenta contable.
   * Cada fila muestra el SALDO FINAL de la cuenta en Finanzas (banco,
   * caja, anticipos pendientes, CxC/CxP pendientes) contra el saldo del
   * libro mayor (todas las partidas de comprobantes no anulados).
   */
  async getBalanceCheckReport(companyId: number, includeDrafts = true) {
    const [banks, registers, bankTxs, cashMovs, payments, receivables, payables] =
      await Promise.all([
        this.bankRepo.find({ where: { companyId } }),
        this.cashRegisterRepo.find({ where: { companyId } }),
        this.txRepo.find({ where: { companyId } }),
        this.cashMovementRepo.find({ where: { companyId } }),
        this.paymentRepo.find({ where: { companyId, status: 'completed' } }),
        this.arRepo.find({ where: { companyId } }),
        this.apRepo.find({ where: { companyId } }),
      ]);

    const bankById = new Map(banks.map((b) => [b.id, b]));
    const regById = new Map(registers.map((r) => [r.id, r]));
    const txByNumber = new Map(bankTxs.map((t) => [t.transactionNumber, t]));

    const round2 = (n: number) => Math.round(n * 100) / 100;

    const TYPE_ORDER = [
      'Banco', 'Caja',
      'Cobro anticipado', 'Pago anticipado',
      'CxC', 'CxP',
    ];

    interface AccGroup {
      type: string;
      accountCode: string | null;
      financeBalance: number;
    }
    const groups = new Map<string, AccGroup>();

    const add = (
      type: string,
      accountCode: string | null | undefined,
      amount: number,
    ) => {
      const code = (accountCode || '').trim() || null;
      const key = `${type}|${code ?? ''}`;
      const g = groups.get(key) || { type, accountCode: code, financeBalance: 0 };
      g.financeBalance = round2(g.financeBalance + amount);
      groups.set(key, g);
    };

    // ── Banco: saldo final = suma de comprobantes confirmados ──
    const BANK_TX_SIGNS: Record<string, number> = {
      credit: 1, transfer_in: 1, interest: 1,
      debit: -1, transfer_out: -1, fee: -1, penalty: -1,
    };

    for (const tx of bankTxs) {
      if (tx.operationStatus === 'cancelled' || tx.operationStatus === 'draft') continue;
      const ba = bankById.get(tx.bankAccountId);
      const rate = ba?.currency === 'USD' ? Number(tx.exchangeRate || 1) : 1;
      const sign = BANK_TX_SIGNS[tx.transactionType] ?? -1;
      add('Banco', ba?.accountingAccount, round2(Number(tx.amount) * rate * sign));

      // Pata de anticipo: los conceptos 26/27 también mueven la 430 o la
      // cuenta de anticipo (146…), que entra en su propio grupo.
      if (
        tx.counterpartConceptCode &&
        ADVANCE_CONCEPTS.has(tx.counterpartConceptCode)
      ) {
        const advAccount =
          tx.counterpartConceptCode === '26' ? '430' : tx.counterpartyAccount;
        if (advAccount) {
          const advType =
            tx.counterpartConceptCode === '26'
              ? 'Cobro anticipado'
              : 'Pago anticipado';
          const advSign = tx.transactionType === 'credit' ? -1 : 1;
          add(
            advType,
            advAccount,
            round2(Number(tx.amount) * rate * advSign),
          );
        }
      }
    }

    // ── Caja: saldo final = suma de movimientos no anulados ──
    for (const cm of cashMovs) {
      if (cm.status === 'cancelled') continue;
      const cr = regById.get(cm.cashRegisterId);
      const rate = cr?.currency === 'USD' ? Number(cm.exchangeRate || 1) : 1;
      const sign =
        cm.movementType === 'expense' || cm.movementType === 'closing' ? -1 : 1;
      add('Caja', cr?.accountingAccount, round2(Number(cm.amount) * rate * sign));
    }

    // ── Aplicación de anticipos (no mueve banco ni caja) ──
    for (const p of payments) {
      if (p.paymentMethod !== 'advance') continue;

      const isReceivable = p.paymentType === 'receivable';
      const sign = isReceivable ? 1 : -1;
      const rate = (p.currency || 'CUP') === 'USD' ? Number(p.exchangeRate || 1) : 1;
      const amount = round2(Number(p.amount) * rate * sign);

      if (isReceivable) {
        add('Cobro anticipado', '430', amount);
      } else {
        const atx = p.referenceNumber
          ? txByNumber.get(p.referenceNumber)
          : undefined;
        add('Pago anticipado', atx?.counterpartyAccount?.trim() || '146', amount);
      }
    }

    // ── CxC / CxP: saldo final = balance pendiente de la obligación ──
    for (const ar of receivables) {
      if (ar.status === 'cancelled') continue;
      const parent = ar.thirdPartyType === 'worker' ? '334' : '135';
      const code = (ar.receivableSubaccount || '').trim() || parent;
      add('CxC', code, Number(ar.balanceAmount));
    }

    for (const ap of payables) {
      if (ap.status === 'cancelled') continue;
      const code =
        (ap.counterpartSubaccount || '').trim() ||
        (ap.accountCode || '').trim() ||
        '405';
      const rate = (ap.currency || 'CUP') === 'USD' ? Number(ap.exchangeRate || 1) : 1;
      add('CxP', code, -round2(Number(ap.balanceAmount) * rate));
    }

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

    // Nombres y naturaleza del nomenclador para cada cuenta del reporte.
    const codes = [
      ...new Set(
        [...groups.values()]
          .map((g) => g.accountCode)
          .filter((c): c is string => !!c),
      ),
    ];
    const nameByCode = new Map<string, string>();
    const natureByCode = new Map<string, string>();
    if (codes.length) {
      const accounts = await this.dataSource.getRepository(Account).find({
        where: { companyId, code: In(codes) },
      });
      for (const a of accounts) {
        nameByCode.set(a.code, a.name);
        natureByCode.set(a.code, a.nature);
      }
    }

    // Asigna cada partida al grupo de cuenta MÁS específico que la
    // reclama: una subcuenta con fila propia no se cuela en la padre.
    const groupCodes = [
      ...new Set(
        [...groups.values()]
          .map((g) => g.accountCode)
          .filter((c): c is string => !!c)
          .sort((a, b) => b.length - a.length),
      ),
    ];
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

    const result = [...groups.values()].map((g) => {
      const accounting = g.accountCode
        ? round2(accByCode.get(g.accountCode) || 0)
        : 0;
      // Signo según la naturaleza: acreedora muestra positivo el saldo
      // acreedor; deudora el saldo deudor. Negativo solo cuando el saldo
      // va contra la naturaleza de la cuenta (ej. banco sobregirado).
      const nature =
        (g.accountCode && natureByCode.get(g.accountCode)) ||
        (g.accountCode && natureByCode.get(g.accountCode.split('-')[0])) ||
        'deudora';
      const s = nature === 'acreedora' ? -1 : 1;
      return {
        id: `${g.type}|${g.accountCode ?? ''}`,
        type: g.type,
        accountCode: g.accountCode,
        accountName: g.accountCode ? nameByCode.get(g.accountCode) ?? null : null,
        financeBalance: round2(g.financeBalance * s),
        accountingBalance: round2(accounting * s),
        difference: round2((g.financeBalance - accounting) * s),
      };
    });

    result.sort(
      (a, b) =>
        TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) ||
        (a.accountCode || '').localeCompare(b.accountCode || ''),
    );
    return result;
  }


  async performCashAudit(companyId: number, id: string, physicalBalance: number) {
    const cr = await this.findOneCashRegister(companyId, id);
    const difference = physicalBalance - Number(cr.currentBalance);

    cr.lastAuditDate = new Date();
    cr.lastAuditBalance = physicalBalance;
    cr.lastAuditDifference = difference;

    if (difference !== 0) {
      const auditNumber = await this.sequenceService.nextFormatted(companyId, 'cash-movement', 'CAJ', { year: 0, padding: 6 });
      const cm = this.cashMovementRepo.create({
        movementNumber: auditNumber,
        movementDate: new Date(),
        movementType: 'audit_adjustment' as const,
        amount: Math.abs(difference),
        balanceAfter: physicalBalance,
        description: `Arqueo de caja ${cr.registerCode} — Diferencia: ${difference > 0 ? '+' : ''}$${difference}`,
        documentType: 'arqueo' as const,
        cashRegisterId: cr.id,
        companyId,
      });
      await this.cashMovementRepo.save(cm);

      cr.currentBalance = physicalBalance;
      this.logger.warn(`Arqueo caja ${cr.registerCode}: diferencia $${difference}`);
    }

    await this.cashRegisterRepo.save(cr);
    return { cashRegister: cr, difference };
  }

  async depositToBank(companyId: number, cashRegisterId: string, bankAccountId: string, amount: number, description?: string) {
    // Mismo flujo que Caja - Egreso con "Modelo de depósito en cuenta".
    return this.createCashMovement(companyId, {
      cashRegisterId,
      movementType: 'expense',
      documentType: 'deposito_cuenta',
      bankAccountId,
      amount,
      description,
    });
  }

  async findCashMovements(companyId: number, cashRegisterId: string, filters?: any) {
    const qb = this.cashMovementRepo
      .createQueryBuilder('cm')
      .where('cm.company_id = :companyId', { companyId })
      .andWhere('cm.cash_register_id = :cashRegisterId', { cashRegisterId })
      .orderBy('cm.created_at', 'DESC');

    if (filters?.fromDate) qb.andWhere('cm.movement_date >= :from', { from: filters.fromDate });
    if (filters?.toDate) qb.andWhere('cm.movement_date <= :to', { to: filters.toDate });
    if (filters?.movementType) qb.andWhere('cm.movement_type = :type', { type: filters.movementType });

    return qb.getMany();
  }

  /**
   * Registra un comprobante de caja.
   *
   * - Liquidación de documentos de cobro / de pago: liquida las CxC o CxP
   *   elegidas con un `Payment` en efectivo (rebaja cada obligación y genera el
   *   comprobante contable de cobro/pago, como desde Pagos).
   * - Modelo de depósito en cuenta: el efectivo sale de la caja y entra al
   *   banco elegido en un comprobante Banco - Ingreso (concepto 24), generado
   *   por Caja y bloqueado en Banco.
   * - El resto solo mueve el saldo de la caja.
   */
  async createCashMovement(companyId: number, data: any, manager?: EntityManager) {
    const movementType = data.movementType;
    if (!['income', 'expense'].includes(movementType)) {
      throw new BadRequestException('Tipo de movimiento inválido; use income o expense');
    }
    if (!(Number(data.amount) > 0)) {
      throw new BadRequestException('El monto debe ser mayor que cero');
    }
    // Tipo de comprobante: si no se indica (movimientos generados por otros
    // flujos), se usa el genérico de siempre.
    const documentType = data.documentType ? (String(data.documentType) as NonNullable<CashMovement['documentType']>) : null;
    if (documentType && !CASH_DOCUMENT_TYPES[movementType as 'income' | 'expense'][documentType]) {
      throw new BadRequestException(
        `Tipo de comprobante no válido para Caja - ${movementType === 'income' ? 'Ingreso' : 'Egreso'}; use ` +
          Object.values(CASH_DOCUMENT_TYPES[movementType as 'income' | 'expense']).join(', '),
      );
    }
    // En los ingresos de caja el concepto es un código del catálogo (24/80/81).
    if (movementType === 'income' && data.concept && !CASH_INCOME_CONCEPTS.includes(String(data.concept))) {
      throw new BadRequestException(
        `Concepto no válido para Caja - Ingreso; use ${CASH_INCOME_CONCEPTS.join(', ')}`,
      );
    }

    if (documentType === 'liquidacion_cobro' || documentType === 'liquidacion_pago') {
      return this.settleObligationFromCash(companyId, { ...data, documentType });
    }
    if (documentType === 'transferencia_fondos') {
      return this.transferCashBetweenFunds(companyId, { ...data, documentType });
    }
    if (!manager) {
      return this.dataSource.transaction((mgr) =>
        this.createCashMovementInTx(companyId, { ...data, documentType }, mgr),
      );
    }
    return this.createCashMovementInTx(companyId, { ...data, documentType }, manager);
  }

  /** Caja abierta de la empresa, con saldo suficiente si es un egreso. */
    private async findOpenCashRegisterFor(
    companyId: number,
    cashRegisterId: string,
    expenseAmount: number | null,
    manager?: EntityManager,
    forUpdate = false,
  ): Promise<CashRegister> {
    const crRepo = manager ? manager.getRepository(CashRegister) : this.cashRegisterRepo;
    const cr = await crRepo.findOne({
      where: { id: cashRegisterId, companyId },
      ...(forUpdate ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!cr) throw new NotFoundException(`Caja ${cashRegisterId} no encontrada`);
    if (cr.status !== 'open') {
      throw new BadRequestException(`La caja ${cr.registerCode} no está abierta`);
    }
    if (expenseAmount !== null && Number(cr.currentBalance) < expenseAmount) {
      throw new BadRequestException(`Saldo insuficiente en caja ${cr.registerCode}. Disponible: $${cr.currentBalance}`);
    }
    return cr;
  }

  /** Liquidación de documentos de cobro/pago en efectivo desde Caja. */
  private async settleObligationFromCash(companyId: number, data: any) {
    const isIncome = data.movementType === 'income';
        const obligationIds = isIncome
      ? (Array.isArray(data.accountReceivableIds) && data.accountReceivableIds.length
          ? data.accountReceivableIds
          : data.accountReceivableId ? [data.accountReceivableId] : [])
      : (Array.isArray(data.accountPayableIds) && data.accountPayableIds.length
          ? data.accountPayableIds
          : data.accountPayableId ? [data.accountPayableId] : []);
    if (!obligationIds.length) {
      throw new BadRequestException(
        isIncome ? 'Seleccione la cuenta por cobrar a liquidar' : 'Seleccione la cuenta por pagar a liquidar',
      );
    }
    const amount = Number(data.amount);
    const cr = await this.findOpenCashRegisterFor(companyId, data.cashRegisterId, isIncome ? null : amount);

    // Liquidación de documentos de cobro/pago: Nro. de documento, fecha de
    // emisión, tasa y cuenta de contrapartida (con subcuenta) del asiento.
    const manager = this.dataSource.manager;
    const doc = await this.resolveCashReceipt(
      companyId,
      data,
      cr,
      manager,
      isIncome ? 'liquidacion_cobro' : 'liquidacion_pago',
    );

    const payment = await this.createPayment(
      companyId,
      {
        paymentType: isIncome ? 'receivable' : 'payable',
        paymentMethod: 'cash',
        amount,
        currency: cr.currency,
        exchangeRate: doc.exchangeRate,
        paymentDate: data.movementDate || new Date().toISOString().split('T')[0],
        description: data.description,
        counterpartyName: data.counterpartyName,
        ...(isIncome ? { accountReceivableIds: obligationIds } : { accountPayableIds: obligationIds }),
        cashRegisterId: cr.id,
        documentType: data.documentType,
        concept: data.concept,
      },
      await this.cashSettlementVoucherExtras(companyId, cr, doc, manager),
      doc,
    );

    const cashMovement = await this.cashMovementRepo.findOne({ where: { companyId, paymentId: payment.id } });
    const cashRegister = await this.cashRegisterRepo.findOne({ where: { id: cr.id, companyId } });
    return { cashMovement, cashRegister, payment };
  }

  /**
   * Transferencia de efectivo entre fondos de la empresa: egreso en el fondo
   * origen e ingreso en el destino, con un solo Nro. de documento (TF) y un
   * asiento (débito a la cuenta del fondo destino, crédito a la del origen).
   * La caja del formulario es el destino en ingreso y el origen en egreso; el
   * otro fondo llega en `sourceCashRegisterId` o `destinationCashRegisterId`.
   * Solo entre fondos de la misma moneda (como el depósito a banco); el asiento
   * se lleva a CUP con la tasa del fondo origen.
   */
  private async transferCashBetweenFunds(companyId: number, data: any) {
    const isIncome = data.movementType === 'income';
    const amount = Number(data.amount);
    const sourceId = data.sourceCashRegisterId || (!isIncome ? data.cashRegisterId : null);
    const destinationId = data.destinationCashRegisterId || (isIncome ? data.cashRegisterId : null);
    if (!sourceId || !destinationId) {
      throw new BadRequestException('Seleccione el fondo origen y el fondo destino de la transferencia');
    }
    if (sourceId === destinationId) {
      throw new BadRequestException('El fondo origen y el fondo destino deben ser diferentes');
    }
    if (!data.issueDate) {
      throw new BadRequestException('Indique la fecha de emisión');
    }
    const comment = String(data.description ?? '').trim();
    if (!comment) {
      throw new BadRequestException('Indique el comentario');
    }

    return this.dataSource.transaction(async (manager) => {
      const crRepo = manager.getRepository(CashRegister);
      const cmRepo = manager.getRepository(CashMovement);
      const source = await this.findOpenCashRegisterFor(companyId, sourceId, amount, manager);
      const destination = await this.findOpenCashRegisterFor(companyId, destinationId, null, manager);

      if ((destination.currency || 'CUP') !== (source.currency || 'CUP')) {
        throw new BadRequestException(
          `La caja ${source.registerCode} es en ${source.currency} y la ${destination.registerCode} en ${destination.currency}; transfiera entre fondos de la misma moneda`,
        );
      }
      const srcRate = (source.currency || 'CUP') === 'USD' ? Number(source.exchangeRate) || 0 : 1;
      const dstRate = (destination.currency || 'CUP') === 'USD' ? Number(destination.exchangeRate) || 0 : 1;
      if (!(srcRate > 0) || !(dstRate > 0)) {
        throw new BadRequestException('Los fondos en USD necesitan una tasa de cambio válida');
      }
      const cupAmount = Math.round(amount * srcRate * 100) / 100;

      const docNumber = await this.sequenceService.nextFormatted(
        companyId,
        'cash-doc-transferencia_fondos',
        'TF',
        { year: 0, padding: 6, manager },
      );
      const issueDate = String(data.issueDate).substring(0, 10);
      const movementDate = data.movementDate || new Date();

      // Egreso en el fondo origen.
      source.currentBalance = Math.round((Number(source.currentBalance) - amount) * 100) / 100;
      await crRepo.save(source);
      const outCm = await cmRepo.save(
        cmRepo.create({
          movementNumber: await this.sequenceService.nextFormatted(companyId, 'cash-movement', 'CAJ', { manager }),
          movementDate,
          movementType: 'expense' as const,
          amount,
          balanceAfter: Number(source.currentBalance),
          description: `Transferencia a ${destination.registerName} (${destination.registerCode}) - ${comment}`,
          documentType: 'transferencia_fondos' as const,
          receiptNumber: docNumber,
          issueDate,
          exchangeRate: srcRate,
          counterpartyName: destination.registerName,
          cashRegisterId: source.id,
          companyId,
        }),
      );

      // Ingreso en el fondo destino.
      destination.currentBalance = Math.round((Number(destination.currentBalance) + amount) * 100) / 100;
      await crRepo.save(destination);
      const inCm = await cmRepo.save(
        cmRepo.create({
          movementNumber: await this.sequenceService.nextFormatted(companyId, 'cash-movement', 'CAJ', { manager }),
          movementDate,
          movementType: 'income' as const,
          amount,
          balanceAfter: Number(destination.currentBalance),
          description: `Transferencia desde ${source.registerName} (${source.registerCode}) - ${comment}`,
          documentType: 'transferencia_fondos' as const,
          receiptNumber: docNumber,
          issueDate,
          exchangeRate: dstRate,
          counterpartyName: source.registerName,
          cashRegisterId: destination.id,
          companyId,
        }),
      );

      // Asiento: débito a la cuenta del fondo destino, crédito a la del origen (en CUP).
      const label = `Transferencia entre fondos ${docNumber}`;
      await this.voucherService.createVoucherFromModule(
        companyId,
        'finance',
        outCm.id,
        {
          date: issueDate,
          description: `${label} - ${source.registerName} → ${destination.registerName}`,
          type: 'otro',
          reference: outCm.movementNumber,
          createdBy: 'Sistema',
          lines: [
            {
              accountCode: await this.cashAccountingCode(companyId, destination),
              debit: cupAmount,
              credit: 0,
              description: `${label} - ${destination.registerName}`,
            },
            {
              accountCode: await this.cashAccountingCode(companyId, source),
              debit: 0,
              credit: cupAmount,
              description: `${label} - ${source.registerName}`,
            },
          ],
        },
        manager,
      );

      this.logger.log(
        `Transferencia ${docNumber}: $${amount} ${source.currency || 'CUP'} de caja ${source.registerCode} a ${destination.registerCode}`,
      );
      return { cashMovement: isIncome ? inCm : outCm, cashRegister: isIncome ? destination : source };
    });
  }

  /** El otro movimiento de una transferencia entre fondos (mismo Nro. de documento). */
  private async findTransferSibling(
    companyId: number,
    cm: CashMovement,
    manager: EntityManager,
  ): Promise<CashMovement | null> {
    if (cm.documentType !== 'transferencia_fondos' || !cm.receiptNumber) return null;
    return manager.getRepository(CashMovement).findOne({
      where: { companyId, documentType: 'transferencia_fondos', receiptNumber: cm.receiptNumber, id: Not(cm.id) },
    });
  }

  private async createCashMovementInTx(companyId: number, data: any, manager: EntityManager) {
    const movementType = data.movementType;
    const amount = Number(data.amount);
    const documentType = data.documentType as CashMovement['documentType'];
    const crRepo = manager.getRepository(CashRegister);
    const cr = await this.findOpenCashRegisterFor(
      companyId,
      data.cashRegisterId,
      movementType === 'expense' ? amount : null,
      manager,
    );

    const receipt = documentType && CASH_OWN_VOUCHER_TYPES.has(documentType)
      ? await this.resolveCashReceipt(companyId, data, cr, manager, documentType as CashDocumentKind)
      : null;

    const isDeposit = documentType === 'deposito_cuenta';
    let depositBank: BankAccount | null = null;
    if (isDeposit) {
      if (!data.bankAccountId) {
        throw new BadRequestException('Seleccione la cuenta bancaria donde se deposita el efectivo');
      }
      depositBank = await this.findOneBankAccount(companyId, data.bankAccountId, manager);
      if ((depositBank.currency || 'CUP') !== (cr.currency || 'CUP')) {
        throw new BadRequestException(
          `La caja ${cr.registerCode} es en ${cr.currency} y la cuenta ${depositBank.accountNumber} en ${depositBank.currency}; deposite en una cuenta de la misma moneda`,
        );
      }
    }

    const movementNumber = await this.sequenceService.nextFormatted(
      companyId,
      'cash-movement',
      'CAJ',
      { manager },
    );

    const delta = movementType === 'income' ? amount : -amount;
    cr.currentBalance = Number(cr.currentBalance) + delta;
    await crRepo.save(cr);

    const cmRepo = manager.getRepository(CashMovement);
    const description =
      data.description ||
      (depositBank ? `Depósito a banco ${depositBank.bankName} - ${depositBank.accountNumber}` : '');
    const cm = cmRepo.create({
      movementNumber,
      movementDate: data.movementDate || new Date(),
      movementType,
      amount,
      balanceAfter: Number(cr.currentBalance),
      description,
      concept: data.concept || null,
      counterpartyName: data.counterpartyName || null,
      documentType: documentType || (movementType === 'income' ? 'recibo_cobro' : 'vale_caja'),
      cashRegisterId: cr.id,
      companyId,
      ...(receipt ?? {}),
    });
    const saved = await cmRepo.save(cm);

    if (receipt) {
      await this.createCashReceiptVoucher(companyId, saved, cr, manager);
    }

    let bankTransaction: BankTransaction | null = null;
    if (depositBank) {
      const date = data.movementDate
        ? String(data.movementDate).substring(0, 10)
        : new Date().toISOString().split('T')[0];
      bankTransaction = await this.createBankTransaction(
        companyId,
        {
          bankAccountId: depositBank.id,
          transactionType: 'credit',
          transactionCode: 'Otros cobros',
          counterpartConceptCode: CASH_DEPOSIT_CONCEPT,
          amount,
          currency: depositBank.currency,
          transactionDate: date,
          description: `Depósito desde caja ${cr.registerCode}${data.description ? ` - ${data.description}` : ''}`,
          referenceNumber: saved.movementNumber,
          sourceModule: 'cash',
        },
        manager,
      );
      saved.documentNumber = bankTransaction.transactionNumber;
      await cmRepo.save(saved);
      this.logger.log(`Depósito $${amount} desde caja ${cr.registerCode} a banco ${depositBank.accountNumber}`);
    }

    return { cashMovement: saved, cashRegister: cr, bankTransaction };
  }

  /**
   * Valida los datos del Recibo de ingreso o de la Liquidación de documentos
   * de cobro y devuelve los campos a guardar. La tasa solo aplica en cajas en
   * USD; en el resto es 1. En la liquidación `receiptNumber` es el Nro. de
   * documento.
   */
  private async resolveCashReceipt(
    companyId: number,
    data: any,
    cr: CashRegister,
    manager: EntityManager,
    kind: CashDocumentKind = 'recibo_ingreso',
    existingNumber?: string | null,
  ) {
    const isReceipt = kind === 'recibo_ingreso';
    const isOther = kind === 'otros_cobros' || kind === 'otros_pagos';
    const isExpenseDoc = kind === 'otros_pagos' || kind === 'liquidacion_pago';
    // Las liquidaciones no llevan contrapartida: la cuenta la da la obligación
    // (135 en cobro, la accountCode de la CxP en pago).
    const needsCounterpart = kind !== 'liquidacion_cobro' && kind !== 'liquidacion_pago';
    const required: [string, string][] = [
      ['counterpartyName', isExpenseDoc ? 'el proveedor o el trabajador' : 'el cliente o trabajador'],
      ...(isReceipt ? ([['deliveredBy', 'quién entrega el efectivo']] as [string, string][]) : []),
      ...(isOther ? ([['performedBy', 'quién elabora el documento']] as [string, string][]) : []),
      ['issueDate', 'la fecha de emisión'],
      ...(isReceipt ? ([['receivedBy', 'quién recibe el efectivo']] as [string, string][]) : []),
      ['description', 'el comentario'],
      ...(needsCounterpart ? ([['counterpartAccount', 'la cuenta de contrapartida']] as [string, string][]) : []),
    ];
    for (const [key, label] of required) {
      if (!String(data[key] ?? '').trim()) throw new BadRequestException(`Indique ${label}`);
    }

    const isUsd = (cr.currency || 'CUP') === 'USD';
    const exchangeRate = isUsd ? Number(data.exchangeRate) : 1;
    if (isUsd && !(exchangeRate > 1)) {
      throw new BadRequestException(`La caja ${cr.registerCode} es en USD: indique la tasa de cambio`);
    }

    // Nro. de documento automático, consecutivo por tipo; al editar se conserva.
    // Se pide al final, ya validado todo, para no dejar huecos en la serie.
    const documentNumber = async () =>
      String(existingNumber ?? '').trim() ||
      this.sequenceService.nextFormatted(companyId, `cash-doc-${kind}`, CASH_DOCUMENT_PREFIX[kind] || 'DOC', {
        year: 0,
        padding: 6,
        manager,
      });
    const issueDate = String(data.issueDate).substring(0, 10);
    if (!needsCounterpart) {
      return { exchangeRate, issueDate, receiptNumber: await documentNumber(), counterpartAccount: null, counterpartSubaccount: null };
    }

    const accountRepo = manager.getRepository(Account);
    const counterpartAccount = String(data.counterpartAccount).trim();
    const account = await accountRepo.findOneBy({ companyId, code: counterpartAccount });
    if (!account) {
      throw new BadRequestException(`La cuenta ${counterpartAccount} no existe en el nomenclador de la empresa`);
    }
    const counterpartSubaccount = String(data.counterpartSubaccount ?? '').trim() || null;
    if (counterpartSubaccount) {
      const sub = await accountRepo.findOneBy({ companyId, code: counterpartSubaccount });
      if (!sub || sub.parentCode !== counterpartAccount) {
        throw new BadRequestException(
          `La subcuenta ${counterpartSubaccount} no existe o no pertenece a la ${counterpartAccount}`,
        );
      }
    } else if (await accountRepo.count({ where: { companyId, parentCode: counterpartAccount } })) {
      throw new BadRequestException(
        `La cuenta ${counterpartAccount} - ${account.name} tiene subcuentas: seleccione una`,
      );
    }

    return {
      exchangeRate,
      issueDate,
      receiptNumber: await documentNumber(),
      counterpartAccount,
      counterpartSubaccount,
      ...(isReceipt
        ? { deliveredBy: String(data.deliveredBy).trim(), receivedBy: String(data.receivedBy).trim() }
        : {}),
      ...(isOther ? { performedBy: String(data.performedBy).trim() } : {}),
    };
  }

  /**
   * Datos del asiento de una liquidación de cobro desde Caja: la cuenta de
   * efectivo de la caja, la contrapartida con su subcuenta y la tasa (USD).
   */
  private async cashSettlementVoucherExtras(
    companyId: number,
    cr: CashRegister,
    fields: { exchangeRate: number; counterpartAccount: string | null; counterpartSubaccount: string | null },
    manager: EntityManager,
  ): Promise<PaymentVoucherExtras> {
    const sub = fields.counterpartSubaccount
      ? await manager.getRepository(Account).findOneBy({ companyId, code: fields.counterpartSubaccount })
      : null;
    return {
      cashAccountCode: await this.cashAccountingCode(companyId, cr),
      counterpartAccount: fields.counterpartAccount || undefined,
      counterpartSubaccount: sub?.code,
      counterpartSubaccountName: sub?.name,
      voucherRate: (cr.currency || 'CUP') === 'USD' ? Number(fields.exchangeRate) : 1,
    };
  }

  /**
   * Asiento del Recibo de ingreso:
   *   Débito:  cuenta de efectivo de la caja
   *   Crédito: cuenta de contrapartida (con su subcuenta)
   * En cajas en USD el importe se convierte a CUP con la tasa del recibo.
   */
  private async createCashReceiptVoucher(
    companyId: number,
    cm: CashMovement,
    cr: CashRegister,
    manager: EntityManager,
  ): Promise<void> {
    if (!cm.counterpartAccount) return;
    const cashAccount = await this.cashAccountingCode(companyId, cr);
    const rate = (cr.currency || 'CUP') === 'USD' ? Number(cm.exchangeRate) : 1;
    const amount = Math.round(Number(cm.amount) * rate * 100) / 100;
    const sub = cm.counterpartSubaccount
      ? await manager.getRepository(Account).findOneBy({ companyId, code: cm.counterpartSubaccount })
      : null;
        const typeLabel =
      cm.documentType === 'otros_cobros' ? 'Otros cobros'
      : cm.documentType === 'otros_pagos' ? 'Otros pagos'
      : 'Recibo de ingreso';
    const label = `${typeLabel} ${cm.receiptNumber || cm.movementNumber}`;
    const party = cm.counterpartyName || null;
    // En egresos (Otros pagos) la contrapartida se debita y la caja se acredita.
    const isExpense = cm.movementType === 'expense';
    const counterpartLine = {
      accountCode: cm.counterpartAccount,
      debit: isExpense ? amount : 0,
      credit: isExpense ? 0 : amount,
      description: cm.description || label,
      reference: party,
      ...(sub ? { subaccountCode: sub.code, subaccountName: sub.name } : {}),
    };
    const cashLine = {
      accountCode: cashAccount,
      debit: isExpense ? 0 : amount,
      credit: isExpense ? amount : 0,
      description: `${label} - ${cr.registerName}`,
    };

    await this.voucherService.createVoucherFromModule(
      companyId,
      'finance',
      cm.id,
      {
        date: new Date(cm.movementDate).toISOString().split('T')[0],
        description: `${label}${party ? ` - ${party}` : ''}`,
        type: isExpense ? 'otro' : 'recibo',
        reference: cm.movementNumber,
        createdBy: cm.receivedBy || cm.performedBy || 'Sistema',
        lines: isExpense ? [counterpartLine, cashLine] : [cashLine, counterpartLine],
      },
      manager,
    );
  }
  // ── Edición y anulación de comprobantes de caja ──

  /** Tipos que arrastran otra operación y no pueden convertirse en otro tipo al editar. */
  private static readonly LINKED_CASH_DOCUMENT_TYPES = new Set([
    'liquidacion_cobro',
    'liquidacion_pago',
    'deposito_cuenta',
    'deposito_banco',
    'transferencia_fondos',
  ]);

  /**
   * Solo se editan y anulan los ingresos y egresos; la apertura, el cierre y
   * el arqueo los genera la propia caja.
   */
  private async loadMutableCashMovement(companyId: number, id: string, action: string, manager: EntityManager) {
    const cm = await manager.getRepository(CashMovement).findOne({ where: { id, companyId } });
    if (!cm) throw new NotFoundException('Movimiento de caja no encontrado');
    if (!['income', 'expense'].includes(cm.movementType)) {
      throw new BadRequestException(
        `El movimiento ${cm.movementNumber} lo generó la caja (apertura, cierre o arqueo) y no puede ${action}se`,
      );
    }
    return cm;
  }

  /**
   * Comprobante Banco - Ingreso generado por un depósito de esta caja: el
   * actual (concepto 24, origen Caja) o el del flujo anterior de depósito,
   * que se enlazaba por el número del movimiento.
   */
  private async findCashDepositTransaction(companyId: number, cm: CashMovement, manager: EntityManager) {
    const txRepo = manager.getRepository(BankTransaction);
    if (cm.documentType === 'deposito_cuenta' && cm.documentNumber) {
      // Origen Caja o Banco: en ambos el egreso lleva el número del comprobante.
      return txRepo.findOne({ where: { companyId, transactionNumber: cm.documentNumber } });
    }
    if (cm.documentType === 'deposito_banco') {
      return txRepo.findOne({ where: { companyId, referenceNumber: cm.movementNumber, transactionType: 'credit' } });
    }
    return null;
  }

  /**
   * Aplica `delta` al saldo de la caja y desplaza el "saldo después" de los
   * movimientos posteriores (y del propio, si `includeSelf`).
   */
  private async shiftCashBalances(
    cr: CashRegister,
    cm: CashMovement,
    delta: number,
    includeSelf: boolean,
    manager: EntityManager,
  ) {
    if (Math.abs(delta) < 0.005) return;
    const balance = Math.round((Number(cr.currentBalance) + delta) * 100) / 100;
    if (balance < -0.009) {
      throw new BadRequestException(
        `Saldo insuficiente en caja ${cr.registerCode}: la operación la dejaría en ${balance.toFixed(2)}`,
      );
    }
    cr.currentBalance = balance;
    await manager.getRepository(CashRegister).save(cr);
    await manager
      .createQueryBuilder()
      .update(CashMovement)
      .set({ balanceAfter: () => 'balance_after + :delta' })
      .where('cash_register_id = :crId', { crId: cr.id })
      .andWhere(includeSelf ? 'created_at >= :createdAt' : 'created_at > :createdAt', { createdAt: cm.createdAt })
      .setParameter('delta', delta)
      .execute();
  }

    /** Comprueba que cada obligación del pago admita su porción (al restaurar o aumentar el cobro/pago). */
  private async assertObligationCanAbsorb(companyId: number, payment: Payment, _amount: number, manager: EntityManager) {
    const allocs = await this.loadPaymentAllocations(companyId, payment, manager);
    for (const a of allocs) {
      const ob = a.accountReceivableId
        ? await manager.getRepository(AccountReceivable).findOne({ where: { id: a.accountReceivableId, companyId } })
        : a.accountPayableId
          ? await manager.getRepository(AccountPayable).findOne({ where: { id: a.accountPayableId, companyId } })
          : null;
      if (ob && Number(a.amount) - Number(ob.balanceAmount) > 0.01) {
        const number = (ob as AccountReceivable).arNumber || (ob as AccountPayable).apNumber;
        throw new BadRequestException(
          `El importe (${Number(a.amount).toFixed(2)}) excede el saldo pendiente de ${number} (${Number(ob.balanceAmount).toFixed(2)})`,
        );
      }
    }
  }

  /**
   * Anula un comprobante de caja: devuelve el saldo de la caja, revierte la
   * CxC/CxP que liquidó (anulando el pago y su comprobante contable) y, si fue
   * un depósito, anula el ingreso que generó en Banco.
   */
  async cancelCashMovement(companyId: number, id: string) {
    return this.dataSource.transaction(async (manager) => {
      const cm = await this.loadMutableCashMovement(companyId, id, 'anular', manager);
      if (cm.status === 'cancelled') {
        throw new BadRequestException(`El movimiento ${cm.movementNumber} ya está anulado`);
      }
      await this.cancelCashMovementInTx(companyId, cm, manager);
      // Una transferencia entre fondos se anula completa: el otro movimiento del par también.
      const sibling = await this.findTransferSibling(companyId, cm, manager);
      if (sibling && sibling.status !== 'cancelled') {
        await this.cancelCashMovementInTx(companyId, sibling, manager);
      }
      return { cancelled: true };
    });
  }

  /** Anula un movimiento de caja dentro de la transacción de {@link cancelCashMovement}. */
  private async cancelCashMovementInTx(companyId: number, cm: CashMovement, manager: EntityManager) {
    const cr = await this.findOpenCashRegisterFor(companyId, cm.cashRegisterId, null, manager);

    const snapshot = {
      paymentVouchers: [] as { id: string; status: string }[],
      vouchers: [] as { id: string; status: string }[],
    };
    if (cm.paymentId) {
      const paymentRepo = manager.getRepository(Payment);
      const payment = await paymentRepo.findOne({ where: { id: cm.paymentId, companyId } });
      if (payment && payment.status !== 'cancelled') {
        await this.revertPaymentObligation(companyId, payment, manager);
        snapshot.paymentVouchers = await this.cancelFinanceVouchers(
          companyId,
          payment.id,
          manager,
          `Payment ${payment.paymentNumber}`,
        );
        payment.status = 'cancelled';
        await paymentRepo.save(payment);
      }
    }

    // Asiento propio del movimiento (Recibo de ingreso / transferencia).
    snapshot.vouchers = await this.cancelFinanceVouchers(
      companyId,
      cm.id,
      manager,
      `CashMovement ${cm.movementNumber}`,
    );

    const amount = Number(cm.amount);
    await this.shiftCashBalances(cr, cm, cm.movementType === 'income' ? -amount : amount, false, manager);

    cm.status = 'cancelled';
    cm.cancelSnapshot = snapshot;
    await manager.getRepository(CashMovement).save(cm);

    // El ingreso en Banco del depósito se anula al final, con el movimiento ya
    // marcado, para que la anulación del comprobante no reprocese este egreso.
      const deposit = await this.findCashDepositTransaction(companyId, cm, manager);
    if (deposit && deposit.operationStatus !== 'cancelled') {
      await this.cancelBankTransactionInTx(companyId, deposit, manager);
    }

    // Fondeo desde Caja (recibo de fondo / "Otros cobros" 35-37-40): el
    // comprobante bancario vinculado se anula con el movimiento.
    if (cm.bankTransactionId) {
      const linkedTx = await manager.getRepository(BankTransaction).findOne({
        where: { id: cm.bankTransactionId, companyId },
      });
      if (linkedTx && linkedTx.operationStatus !== 'cancelled') {
        await this.cancelBankTransactionInTx(companyId, linkedTx, manager);
      }
    }
  }   

  /** Deshace la anulación de un comprobante de caja (operación inversa de {@link cancelCashMovement}). */
  async restoreCashMovement(companyId: number, id: string) {
    return this.dataSource.transaction(async (manager) => {
      const cm = await this.loadMutableCashMovement(companyId, id, 'restaurar', manager);
      if (cm.status !== 'cancelled') {
        throw new BadRequestException(`El movimiento ${cm.movementNumber} no está anulado`);
      }
      await this.restoreCashMovementInTx(companyId, cm, manager);
      // Una transferencia entre fondos se restaura completa.
      const sibling = await this.findTransferSibling(companyId, cm, manager);
      if (sibling && sibling.status === 'cancelled') {
        await this.restoreCashMovementInTx(companyId, sibling, manager);
      }
      return { restored: true };
    });
  }

  /** Restaura un movimiento de caja dentro de la transacción de {@link restoreCashMovement}. */
  private async restoreCashMovementInTx(companyId: number, cm: CashMovement, manager: EntityManager) {
    const amount = Number(cm.amount);
    const cr = await this.findOpenCashRegisterFor(
      companyId,
      cm.cashRegisterId,
      cm.movementType === 'expense' ? amount : null,
      manager,
    );

    if (cm.paymentId) {
      const paymentRepo = manager.getRepository(Payment);
      const payment = await paymentRepo.findOne({ where: { id: cm.paymentId, companyId } });
      if (payment && payment.status === 'cancelled') {
        await this.assertObligationCanAbsorb(companyId, payment, Number(payment.amount), manager);
        for (const entry of cm.cancelSnapshot?.paymentVouchers || []) {
          await this.voucherService.updateVoucherStatus(companyId, entry.id, entry.status, manager);
        }
        payment.status = 'completed';
        await paymentRepo.save(payment);
        await this.applyPaymentObligation(companyId, payment, manager);
      }
    }

    for (const entry of cm.cancelSnapshot?.vouchers || []) {
      await this.voucherService.updateVoucherStatus(companyId, entry.id, entry.status, manager);
    }

    await this.shiftCashBalances(cr, cm, cm.movementType === 'income' ? amount : -amount, false, manager);

    cm.status = 'active';
    cm.cancelSnapshot = null;
    await manager.getRepository(CashMovement).save(cm);

    // El ingreso en Banco del depósito se restaura al final, con el movimiento
    // ya activo, para que la restauración del comprobante no lo reprocese.
        const deposit = await this.findCashDepositTransaction(companyId, cm, manager);
    if (deposit && deposit.operationStatus === 'cancelled') {
      await this.restoreBankTransactionInTx(companyId, deposit, manager);
    }

    // El comprobante bancario del fondeo se restaura con el movimiento.
    if (cm.bankTransactionId) {
      const linkedTx = await manager.getRepository(BankTransaction).findOne({
        where: { id: cm.bankTransactionId, companyId },
      });
      if (linkedTx && linkedTx.operationStatus === 'cancelled') {
        await this.restoreBankTransactionInTx(companyId, linkedTx, manager);
      }
    }
  }  

  /**
   * Edita un comprobante de caja. El cambio de importe o fecha se propaga al
   * saldo de la caja, al pago y a la CxC/CxP que liquidó (con su comprobante
   * contable regenerado) y al ingreso en Banco de un depósito.
   */
  async updateCashMovement(companyId: number, id: string, data: any) {
    return this.dataSource.transaction(async (manager) => {
      const cmRepo = manager.getRepository(CashMovement);
      const cm = await this.loadMutableCashMovement(companyId, id, 'editar', manager);
      if (cm.status === 'cancelled') {
        throw new BadRequestException(`El movimiento ${cm.movementNumber} está anulado; deshaga la anulación para editarlo`);
      }
      // La transferencia mueve dos cajas a la vez: editar solo una desbalancearía el par.
      if (cm.documentType === 'transferencia_fondos') {
        throw new BadRequestException(
          'Las transferencias entre fondos no se editan; anule el comprobante y regístrelo de nuevo',
        );
      }
      // Los recibos de fondo no se editan: anule y registre de nuevo.
      if (cm.fundReceiptKind) {
        throw new BadRequestException(
          'Los recibos de fondo no se editan; anule el comprobante y registre la operación de nuevo',
        );
      }
      const cr = await this.findOpenCashRegisterFor(companyId, cm.cashRegisterId, null, manager);
      const movementType = cm.movementType as 'income' | 'expense';
      // Datos que determinan el asiento del Recibo de ingreso; si cambian, se regenera.
      const receiptSnapshot = (m: CashMovement) =>
        [
          Number(m.amount), new Date(m.movementDate).toISOString().split('T')[0], m.counterpartyName,
          m.description, Number(m.exchangeRate), m.receiptNumber, m.receivedBy, m.performedBy,
          m.counterpartAccount, m.counterpartSubaccount,
        ].join('|');
      const previousReceipt = receiptSnapshot(cm);

      // Tipo de comprobante: los que arrastran otra operación no se convierten.
      if (data.documentType !== undefined && data.documentType !== cm.documentType) {
        const linked = FinanceService.LINKED_CASH_DOCUMENT_TYPES;
        if (linked.has(cm.documentType || '') || linked.has(data.documentType)) {
          throw new BadRequestException(
            'Las liquidaciones y los depósitos no pueden cambiar de tipo de comprobante; anule el movimiento y regístrelo de nuevo',
          );
        }
        if (CASH_OWN_VOUCHER_TYPES.has(cm.documentType || '') || CASH_OWN_VOUCHER_TYPES.has(data.documentType)) {
          throw new BadRequestException(
            'El Recibo de ingreso y Otros cobros no pueden cambiar de tipo de comprobante; anule el movimiento y regístrelo de nuevo',
          );
        }
        if (!CASH_DOCUMENT_TYPES[movementType][data.documentType]) {
          throw new BadRequestException('Tipo de comprobante no válido para este movimiento');
        }
        cm.documentType = data.documentType;
      }
      if (data.concept !== undefined) {
        if (movementType === 'income' && data.concept && !CASH_INCOME_CONCEPTS.includes(String(data.concept))) {
          throw new BadRequestException(`Concepto no válido para Caja - Ingreso; use ${CASH_INCOME_CONCEPTS.join(', ')}`);
        }
        cm.concept = data.concept || null;
      }
      if (data.description !== undefined) {
        if (!String(data.description).trim()) throw new BadRequestException('La descripción es obligatoria');
        cm.description = data.description;
      }

      const paymentRepo = manager.getRepository(Payment);
      const payment = cm.paymentId ? await paymentRepo.findOne({ where: { id: cm.paymentId, companyId } }) : null;
      const settlesObligation = !!(payment && (payment.accountReceivableId || payment.accountPayableId));

      if (data.counterpartyName !== undefined && (data.counterpartyName || null) !== cm.counterpartyName) {
        if (settlesObligation) {
          throw new BadRequestException(
            'El cliente o proveedor de una liquidación no se cambia: anule el movimiento y liquide la obligación correcta',
          );
        }
        cm.counterpartyName = data.counterpartyName || null;
      }

      const oldAmount = Number(cm.amount);
      const newAmount = data.amount !== undefined ? Math.round(Number(data.amount) * 100) / 100 : oldAmount;
      if (!(newAmount > 0)) throw new BadRequestException('El monto debe ser mayor que cero');
      const newDate = data.movementDate ? new Date(data.movementDate) : cm.movementDate;
      const dateOnly = new Date(newDate).toISOString().split('T')[0];
      const amountChanged = Math.abs(newAmount - oldAmount) >= 0.005;
      const dateChanged = new Date(newDate).getTime() !== new Date(cm.movementDate).getTime();

      // Liquidación de documentos de cobro/pago: datos del documento y de la
      // contrapartida. Las anteriores sin contrapartida se editan sin ellos.
      let docChanged = false;
      if (CASH_SETTLEMENT_TYPES.has(cm.documentType || '')) {
        const merged: any = { ...pick(cm, CASH_RECEIPT_FIELDS), ...pick(data, CASH_RECEIPT_FIELDS) };
        // El Nro. de documento es automático: se conserva el guardado.
        if (this.hasCashSettlementDoc({ ...merged, receiptNumber: cm.receiptNumber, documentType: cm.documentType })) {
          const before = receiptSnapshot(cm);
          Object.assign(
            cm,
            await this.resolveCashReceipt(
              companyId,
              { ...merged, counterpartyName: cm.counterpartyName, description: cm.description },
              cr,
              manager,
              cm.documentType as CashDocumentKind,
              cm.receiptNumber,
            ),
          );
          docChanged = receiptSnapshot(cm) !== before;
        }
      }

      
            // Pago vinculado (liquidación o cobro/pago en efectivo desde Pagos).
      if (payment && payment.status !== 'cancelled' && (amountChanged || dateChanged || docChanged)) {
        if (settlesObligation && amountChanged) {
          // Revertir porciones, recomputar el reparto del nuevo total entre
          // las mismas obligaciones (mismo orden) y reaplicar.
          const arIds = await this.getPaymentArIds(companyId, payment, manager);
          const isAr = arIds.length > 0;
          const ids = isAr ? arIds : await this.getPaymentApIds(companyId, payment, manager);
          await this.revertPaymentObligation(companyId, payment, manager);
          const newAllocs = await this.resolveObligationAllocations(
            companyId, isAr ? ids : undefined, isAr ? undefined : ids, newAmount, manager,
          );
          const allocRepo = manager.getRepository(PaymentAllocation);
          await allocRepo.delete({ paymentId: payment.id, companyId });
          for (const a of newAllocs) {
            await allocRepo.save(
              allocRepo.create({
                paymentId: payment.id,
                companyId,
                accountReceivableId: a.ar?.id || null,
                accountPayableId: a.ap?.id || null,
                amount: a.amount,
              }),
            );
          }
          payment.amount = newAmount;
          payment.paymentDate = dateOnly as any;
          if (CASH_SETTLEMENT_TYPES.has(cm.documentType || '')) payment.exchangeRate = Number(cm.exchangeRate || 1);
          await paymentRepo.save(payment);
          for (const a of newAllocs) {
            await this.applyObligationPortion(
              companyId,
              payment,
              { accountReceivableId: a.ar?.id, accountPayableId: a.ap?.id, amount: a.amount },
              manager,
            );
          }
        } else {
          payment.amount = newAmount;
          payment.paymentDate = dateOnly as any;
          if (CASH_SETTLEMENT_TYPES.has(cm.documentType || '')) payment.exchangeRate = Number(cm.exchangeRate || 1);
          await paymentRepo.save(payment);
        }
        if (payment.accountPayableId || payment.paymentType === 'payable') {
          await this.regeneratePayablePaymentVoucher(companyId, payment, manager, cm);
        } else {
          // Contrapartida, subcuenta y tasa: las ya editadas del movimiento.
          await this.regenerateReceivablePaymentVoucher(companyId, payment, manager, cm);
        }
      }

      // Depósito: el ingreso en Banco acompaña el importe y la fecha.
      const deposit = await this.findCashDepositTransaction(companyId, cm, manager);
      if (deposit && deposit.operationStatus !== 'cancelled' && (amountChanged || dateChanged)) {
        if (deposit.reconciled) {
          throw new BadRequestException(
            `El ingreso ${deposit.transactionNumber} del depósito está conciliado en banco; no se puede modificar`,
          );
        }
        if (amountChanged) {
          await this.applyBankBalanceDelta(companyId, deposit.bankAccountId, newAmount - oldAmount, manager);
          deposit.amount = newAmount;
        }
        deposit.transactionDate = dateOnly;
        deposit.operationStatus = 'edited';
        await manager.getRepository(BankTransaction).save(deposit);
        // El asiento del depósito (débito banco / crédito fondo) se regenera.
        if (deposit.counterpartConceptCode === CASH_DEPOSIT_CONCEPT) {
          const depositBank = await manager
            .getRepository(BankAccount)
            .findOneBy({ id: deposit.bankAccountId, companyId });
          if (depositBank) {
            await this.cancelSourceVouchers(
              companyId,
              deposit.id,
              `BankTransaction ${deposit.transactionNumber}`,
              manager,
            );
            await this.createCashDepositVoucher(companyId, deposit, depositBank, cr, manager);
          }
        }
      }

      if (amountChanged) {
        const delta = newAmount - oldAmount;
        await this.shiftCashBalances(cr, cm, movementType === 'income' ? delta : -delta, true, manager);
        // El "saldo después" propio ya lo desplazó shiftCashBalances.
        const fresh = await cmRepo.findOne({ where: { id: cm.id, companyId } });
        if (fresh) cm.balanceAfter = fresh.balanceAfter;
        cm.amount = newAmount;
      }
      cm.movementDate = newDate;

      // Recibo de ingreso y Otros cobros: validar sus datos y mantener el
      // asiento alineado. Los anteriores sin contrapartida no llevan asiento.
      const ownVoucher = CASH_OWN_VOUCHER_TYPES.has(cm.documentType || '');
      if (ownVoucher) {
        const merged: any = { ...pick(cm, CASH_RECEIPT_FIELDS), ...pick(data, CASH_RECEIPT_FIELDS) };
        if (String(merged.counterpartAccount ?? '').trim()) {
          Object.assign(
            cm,
            await this.resolveCashReceipt(
              companyId,
              { ...merged, counterpartyName: cm.counterpartyName, description: cm.description },
              cr,
              manager,
              cm.documentType as CashDocumentKind,
              cm.receiptNumber,
            ),
          );
        }
      }
      const saved = await cmRepo.save(cm);
      if (ownVoucher && receiptSnapshot(saved) !== previousReceipt) {
        await this.cancelSourceVouchers(companyId, saved.id, `CashMovement ${saved.movementNumber}`, manager);
        await this.createCashReceiptVoucher(companyId, saved, cr, manager);
      }
      return saved;
    });
  }

  async getCashStatistics(companyId: number) {
    const registers = await this.cashRegisterRepo.find({ where: { companyId } });
    const totalBalance = registers.reduce((s, r) => s + Number(r.currentBalance), 0);
    const openRegisters = registers.filter(r => r.status === 'open').length;
    return { total: registers.length, openRegisters, totalBalance };
  }

  // ══════════════════════════════════════════════════════════
  // ── DASHBOARD FINANCIERO ──
  // ══════════════════════════════════════════════════════════

  async getFinanceDashboard(companyId: number) {
    const [arStats, apStats, bankStats, payStats, cashStats] = await Promise.all([
      this.getReceivableStatistics(companyId),
      this.getPayableStatistics(companyId),
      this.getBankStatistics(companyId),
      this.getPaymentStatistics(companyId),
      this.getCashStatistics(companyId),
    ]);

    return {
      receivables: arStats,
      payables: apStats,
      banks: bankStats,
      payments: payStats,
      cash: cashStats,
    };
  }

  // ══════════════════════════════════════════════════════════
  // ── CLIENTES / ENTIDADES ──
  // ══════════════════════════════════════════════════════════

  async findCustomers(companyId: number) {
    return this.customerRepo.find({
      where: { companyId, isActive: true },
      order: { name: 'ASC' },
    });
  }

  private async nextCustomerCode(): Promise<string> {
    const rows: { code: string }[] = await this.customerRepo.query(
      `SELECT code FROM customers WHERE code ~ '^CLE-[0-9]+$'
       ORDER BY LENGTH(code) DESC, code DESC LIMIT 1`,
    );
    const last = rows[0] ? parseInt(rows[0].code.split('-')[1], 10) : 0;
    return `CLE-${String(last + 1).padStart(6, '0')}`;
  }

  async createCustomer(companyId: number, data: any) {
    if (!data.name?.trim()) throw new BadRequestException('El nombre del cliente es obligatorio');
    const customer = this.customerRepo.create({
      companyId,
      code: data.code || (await this.nextCustomerCode()),
      reeupCode: data.reeupCode || null,
      name: data.name.trim(),
      abbreviation: data.abbreviation || null,
      taxId: data.taxId || null,
      phone: data.phone || null,
      email: data.email || null,
      ircc: data.ircc || null,
      province: data.province || null,
      country: data.country || 'Cuba',
      address: data.address || null,
    });
    return this.customerRepo.save(customer);
  }

  async updateCustomer(companyId: number, id: string, data: any) {
    const customer = await this.customerRepo.findOneBy({ id, companyId });
    if (!customer) throw new NotFoundException('Cliente no encontrado');
    Object.assign(
      customer,
      pick(data, ['name', 'reeupCode', 'abbreviation', 'taxId', 'phone', 'email', 'ircc', 'province', 'country', 'address', 'isActive'] as const),
    );
    return this.customerRepo.save(customer);
  }

  async deleteCustomer(companyId: number, id: string) {
    const customer = await this.customerRepo.findOneBy({ id, companyId });
    if (!customer) throw new NotFoundException('Cliente no encontrado');
    customer.isActive = false;
    return this.customerRepo.save(customer);
  }

  // ══════════════════════════════════════════════════════════
  // ── CONCILIACIÓN BANCARIA ──
  // ══════════════════════════════════════════════════════════

    async createReconciliation(companyId: number, data: any) {
    return this.dataSource.transaction(async (manager) => {
      const bank = await manager.getRepository(BankAccount).findOneBy({ id: data.bankAccountId, companyId });
      if (!bank) throw new NotFoundException('Cuenta bancaria no encontrada');

      // Sin ajustes manuales: se comparan directo el saldo inicial del libro
      // y el saldo final del estado de cuenta.
      const bookBalance = Number(bank.balance);
      const statementBalance = Number(data.statementBalance);

      const statementNumber = await this.sequenceService.nextFormatted(
        companyId,
        'bank-statement',
        'EC',
        { manager },
      );

      const reconciliation = await manager.getRepository(BankReconciliation).save(
        manager.getRepository(BankReconciliation).create({
          companyId,
          statementNumber,
          bankAccountId: data.bankAccountId,
          reconciliationDate: data.reconciliationDate,
          statementBalance,
          bookBalance,
          adjustedStatementBalance: statementBalance,
          adjustedBookBalance: bookBalance,
          difference: Math.abs(statementBalance - bookBalance),
          depositsInTransit: 0,
          outstandingChecks: 0,
          bankCharges: 0,
          interestEarned: 0,
          notes: null,
          reconciledBy: data.reconciledBy || 'Sistema',
          status: Math.abs(statementBalance - bookBalance) < 0.01 ? 'reconciled' : 'difference',
        }),
      );

      // Marcar como conciliados los movimientos del extracto seleccionados.
      const txIds: string[] = Array.isArray(data.transactionIds)
        ? data.transactionIds.filter(Boolean)
        : [];
      if (txIds.length) {
        const txRepo = manager.getRepository(BankTransaction);
        const txs = await txRepo.find({
          where: { companyId, bankAccountId: bank.id, id: In(txIds) },
        });
        for (const tx of txs) {
          tx.reconciled = true;
          tx.reconciliationDate = String(data.reconciliationDate).substring(0, 10);
          tx.reconciliationNotes = statementNumber;
        }
        await txRepo.save(txs);
      }

      bank.isReconciled = true;
      bank.lastReconciliationDate = String(data.reconciliationDate).substring(0, 10);
      bank.reconciliationBalance = statementBalance;
      await manager.getRepository(BankAccount).save(bank);

      return reconciliation;
    });
  }
  
  async getReconciliations(companyId: number, bankAccountId?: string) {
    const where: any = { companyId };
    if (bankAccountId) where.bankAccountId = bankAccountId;
    return this.reconciliationRepo.find({
      where,
      relations: ['bankAccount', 'company'],
      order: { reconciliationDate: 'DESC' },
    });
  }

  async getReconciliation(companyId: number, id: string) {
    const rec = await this.reconciliationRepo.findOneBy({ id, companyId });
    if (!rec) throw new NotFoundException('Conciliación no encontrada');
    return rec;
  }

  async completeReconciliation(companyId: number, id: string) {
    const rec = await this.getReconciliation(companyId, id);
    rec.status = rec.difference > 0.01 ? 'corrected' : 'reconciled';
    return this.reconciliationRepo.save(rec);
  }

  // ══════════════════════════════════════════════════════════
  // ── CONCEPTOS DE CONTRAPARTIDA ──
  // ══════════════════════════════════════════════════════════

  async findCounterpartConcepts(
    direction?: 'income' | 'expense',
  ): Promise<CounterpartConcept[]> {
    const qb = this.counterpartConceptRepo
      .createQueryBuilder('cc')
      .where('cc.is_active = :active', { active: true })
      .orderBy('cc.sort_order', 'ASC')
      .addOrderBy('cc.code', 'ASC');

    if (direction) {
      qb.andWhere('cc.direction IN (:...dirs)', { dirs: [direction, 'both'] });
    }
    return qb.getMany();
  }

  async findOneCounterpartConcept(code: string): Promise<CounterpartConcept | null> {
    return this.counterpartConceptRepo.findOneBy({ code, isActive: true });
  }
}