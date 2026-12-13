import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { FinanceService } from '../../../core/services/finance.service';
import { AccountingService } from '../../../core/services/accounting.service';
import { AuthService } from '../../../core/services/auth.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { SuppliersService } from '../../../core/services/suppliers.service';
import { HrService } from '../../../core/services/hr.service';
import { ModalComponent } from '../../../shared/components/modal/modal.component';
import { CustomerQuickCreateComponent } from '../../../shared/components/quick-create/customer-quick-create.component';
import { SupplierQuickCreateComponent } from '../../../shared/components/quick-create/supplier-quick-create.component';

interface CounterpartConcept {
  code: string;
  name: string;
  description: string | null;
  direction: 'income' | 'expense' | 'both';
  requiresCustomer: boolean;
  requiresSupplier: boolean;
  requiresEmployee: boolean;
  requiresDocument: boolean;
  requiresExpenseElement: boolean;
  requiresExchangeRate: boolean;
  isActive: boolean;
}

@Component({
  selector: 'app-bank-transactions',
  standalone: true,
  imports: [CommonModule, FormsModule, ModalComponent, CustomerQuickCreateComponent, SupplierQuickCreateComponent],
  templateUrl: './bank-transactions.component.html',
})
export class BankTransactionsComponent implements OnInit {
  private suppliersService = inject(SuppliersService);
  private hrService = inject(HrService);
  private financeService = inject(FinanceService);
  private accountingService = inject(AccountingService);
  private authService = inject(AuthService);
  private confirmDialog = inject(ConfirmDialogService);
  private route = inject(ActivatedRoute);

  type = this.route.snapshot.data['type'] as 'income' | 'expense';
  fixedConcept = this.route.snapshot.data['concept'] as string | undefined;
  private pendingOpenId: string | null = this.route.snapshot.queryParamMap.get('open');
  isIncome = this.type === 'income';
  transactionType = this.isIncome ? 'credit' : 'debit';
  get typeLabel(): string {
    if (this.fixedConcept === '26') return 'Cobro Anticipado';
    if (this.fixedConcept === '27') return 'Pago Anticipado';
    return this.isIncome ? 'Ingreso' : 'Egreso';
  }
  pageTitle = this.fixedConcept === '26'
    ? 'Cobros Anticipados'
    : this.fixedConcept === '27'
      ? 'Pagos Anticipados'
      : this.isIncome ? 'Banco - Ingreso' : 'Banco - Egreso';

  readonly voucherTypes = this.isIncome
    ? ['Carga Inicial', 'Transferencia Electrónica Recibida', 'Otros cobros']
    : ['Transferencia Electrónica Emitida', 'Otros pagos'];

  banks = signal<any[]>([]);
  cashRegisters = signal<any[]>([]);
  customers = signal<any[]>([]);
  counterpartConcepts = signal<CounterpartConcept[]>([]);
  selectedBankId = signal<string>('');
  transactions = signal<any[]>([]);
  isLoading = signal(false);
  saving = signal(false);
  isModalOpen = signal(false);
  isViewOpen = signal(false);
  viewTx = signal<any | null>(null);
  editingTx = signal<any | null>(null);
  toast = signal<{ message: string; type: 'success' | 'error' } | null>(null);

  receivables = signal<any[]>([]);
  loadingReceivables = signal(false);
  receivablesModalOpen = signal(false);
  selectedReceivableIds = signal<string[]>([]);
  /** Porción que cada obligación tenía en el pago original (para edición). */
  originalReceivableAmounts: Record<string, number> = {};

    form = {
    voucherType: '',
    counterpartConceptCode: '',
    counterpartyAccount: '',
    transactionDate: new Date().toISOString().split('T')[0],
    amount: 0,
    referenceNumber: '',
    counterpartyName: '',
    exchangeRate: 1,
    notes: '',
    incomeAccount: '',
    incomeSubaccount: '',
    /** Subcuenta elegida de la 146 en el concepto 27 (Pagos anticipados). */
    advanceDebitSubaccount: '',
    feeSubaccount: '',
    incomeAmount: 0,
    feeAccount: '',
    feeAmount: 0,
    cashRegisterId: '',
    authorizationReference: '',
  };

  get isOpeningEntry(): boolean {
    return this.form.voucherType === 'Carga Inicial';
  }

  get isCashDeposit(): boolean {
    return this.isIncome && !this.isOpeningEntry && this.form.counterpartConceptCode === '24';
  }
  
    get isPettyFund(): boolean {
    return (
      !this.isIncome &&
      !this.isOpeningEntry &&
      ['35', '37', '40'].includes(this.form.counterpartConceptCode)
    );
  }
 
    /** Concepto 40 (Ampliación del fondo fijo): sube el autorizado, exige referencia. */
  get isFundIncrease(): boolean {
    return this.isPettyFund && this.form.counterpartConceptCode === '40';
  }

  depositFundOptions = computed(() => {
    const currency = this.selectedBank()?.currency || 'CUP';
    return this.cashRegisters().filter(
      (r) => r.status === 'open' && (r.currency || 'CUP') === currency,
    );
  });

  get isOnlinePayment(): boolean {
    return this.isIncome && !this.isOpeningEntry && this.form.counterpartConceptCode === '19';
  }

  /** Concepto 33 — Ingresos financieros: cuenta acreedora fija 920. */
  get isFinancialIncome(): boolean {
    return this.isIncome && !this.isOpeningEntry && this.form.counterpartConceptCode === '33';
  }

  /** Conceptos con cuenta de ingreso FIJADA: solo se elige la subcuenta. */
  get isFixedIncomeAccount(): boolean {
    return this.isOnlinePayment || this.isFinancialIncome;
  }

  /** Código de la cuenta de ingreso fija: 900 (19) o 920 (33). */
  get fixedIncomeAccountCode(): string {
    if (this.isOnlinePayment) return '900';
    if (this.isFinancialIncome) return '920';
    return '';
  }

  /** Conceptos que piden cuenta de ingreso del nomenclador: 19, 22, 23 y 33. */
  get isIncomeAccountConcept(): boolean {
    return this.isIncome && !this.isOpeningEntry && ['19', '22', '23', '33'].includes(this.form.counterpartConceptCode);
  }

  private get defaultIncomeAccount(): string {
    if (this.isOnlinePayment) return '900';
    if (!this.isIncome || this.isOpeningEntry) return '';
    if (this.form.counterpartConceptCode === '22') return '950';
    if (this.form.counterpartConceptCode === '33') return '920';
    return '';
  }

  get onlineNetAmount(): number {
    const net = Number(this.form.incomeAmount || 0) - Number(this.form.feeAmount || 0);
    return Math.round(net * 100) / 100;
  }

  private static readonly BANK_INCOME_EXCLUDED = ['28', '80', '81'];
  private static readonly BANK_EXCLUDED = ['29', '34', '98', '100'];

  conceptOptions = computed(() =>
    this.counterpartConcepts().filter(
      (c) =>
        (c.direction === 'both' || c.direction === (this.isIncome ? 'income' : 'expense')) &&
        (c.code === this.editingTx()?.counterpartConceptCode ||
          (!BankTransactionsComponent.BANK_EXCLUDED.includes(c.code) &&
            !(this.isIncome && BankTransactionsComponent.BANK_INCOME_EXCLUDED.includes(c.code)))),
    ),
  );

  get selectedConcept(): CounterpartConcept | null {
    return this.counterpartConcepts().find((c) => c.code === this.form.counterpartConceptCode) || null;
  }

  get isReceivableSettlement(): boolean {
    return this.isIncome && ['20', '46'].includes(this.form.counterpartConceptCode);
  }

  get isAdvanceCollection(): boolean {
    return this.isIncome && this.form.counterpartConceptCode === '26';
  }

    /** Cuenta deudora fija del concepto 27 (Pagos anticipados). */
  readonly ADVANCE_PAYMENT_ACCOUNT = '146';

  /** Concepto "27" = Pagos anticipados: debita la 146 (o una de sus subcuentas). */
  get isAdvancePayment(): boolean {
    return !this.isIncome && this.form.counterpartConceptCode === '27';
  }

  get selectedReceivable(): any | null {
    const first = this.selectedReceivableIds()[0];
    return this.receivables().find((r) => r.id === first) || null;
  }

  get selectedReceivablesList(): any[] {
    const ids = this.selectedReceivableIds();
    return this.receivables().filter((r) => ids.includes(r.id));
  }

  get selectedReceivablesBalance(): number {
    return Math.round(
      this.selectedReceivablesList.reduce((s, r) => s + Number(r.balanceAmount || 0), 0) * 100,
    ) / 100;
  }

  thirdPartyType: 'customer' | 'employee' = 'customer';

  get isOtrosCobros(): boolean {
    return this.isIncome && this.form.voucherType === 'Otros cobros';
  }

  setThirdPartyType(kind: 'customer' | 'employee'): void {
    if (this.thirdPartyType === kind) return;
    this.thirdPartyType = kind;
    this.form.counterpartyName = '';
    this.customerQuery = '';
    this.employeeQuery = '';
  }

  counterpartyLabel(): string {
    const c = this.selectedConcept;
    if (!c) return 'Cliente/Entidad';
    if (c.requiresSupplier) return 'Proveedor';
    if (c.requiresEmployee) return 'Trabajador';
    if (this.isOtrosCobros && c.requiresCustomer && this.thirdPartyType === 'employee') {
      return 'Trabajador';
    }
    if (c.requiresCustomer) return 'Cliente/Entidad';
    return 'Cliente/Entidad';
  }

  counterpartyRequired(): boolean {
    const c = this.selectedConcept;
    return (
      !!(c?.requiresSupplier || c?.requiresEmployee) ||
      ['20', '21', '26', '27'].includes(this.form.counterpartConceptCode) ||
      (this.isOtrosCobros && !!c?.requiresCustomer)
    );
  }

  conceptLabel(code: string | null | undefined): string {
    if (!code) return '';
    const c = this.counterpartConcepts().find((x) => x.code === code);
    return c ? `${c.code} — ${c.name}` : code;
  }

  counterpartyDisplayLabel(tx: any): string {
    if (tx.counterpartConceptCode) return this.conceptLabel(tx.counterpartConceptCode);
    if (tx.counterpartyAccount) return this.accountingAccountLabel(tx.counterpartyAccount);
    return '-';
  }

  onVoucherTypeChange(): void {
    this.selectedReceivableIds.set([]);
    this.receivables.set([]);
    this.receivablesModalOpen.set(false);
    this.selectedPayableIds.set([]);
    this.payables.set([]);
    this.payablesModalOpen.set(false);
    if (this.isOpeningEntry) {
      this.form.counterpartConceptCode = '';
      this.customerQuery = '';
      this.supplierQuery = '';
      this.form.counterpartyName = '';
    } else {
      this.form.counterpartyAccount = '';
      this.accountQuery = '';
    }
  }

  onConceptChange(): void {
    this.selectedReceivableIds.set([]);
    this.receivables.set([]);
    this.receivablesModalOpen.set(false);
    this.selectedPayableIds.set([]);
    this.payables.set([]);
    this.payablesModalOpen.set(false);
    this.form.incomeAccount = this.defaultIncomeAccount;
    this.form.incomeSubaccount = '';
    this.form.feeSubaccount =
      (this.isOnlinePayment || this.isPayrollFee) && this.feeSubaccountOptions().some((o) => o.value === '835-0010') ? '835-0010' : '';
    this.form.incomeAmount = 0;
    this.form.feeAccount = this.isOnlinePayment || this.isPayrollFee ? '835' : '';
    this.form.feeAmount = 0;
    if (!this.isCashDeposit && !this.isPettyFund && !this.editingTx()?.cashRegisterId) {
      this.form.cashRegisterId = '';
    }
    // 19 → 900 fija; 33 → 920 fija; 22 → 950 propuesta; 23 → libre.
    this.incomeAccountQuery = this.isFixedIncomeAccount
      ? this.fixedIncomeAccountCode
      : this.accountingAccountLabel(this.form.incomeAccount);
    this.feeAccountQuery = this.isOnlinePayment || this.isPayrollFee ? '835' : '';
    if (this.isAdvanceCollection) {
      this.form.counterpartyAccount = '430';
      this.accountQuery = '430';
    } else if (this.isDietAdvance) {
      this.form.counterpartyAccount = '';
      this.accountQuery = '';
      this.form.advanceDebitSubaccount = '';
    }else if (this.isAdvancePayment) {
      // Concepto 27: la cuenta deudora queda fija en la 146; solo se elige subcuenta.
      this.form.counterpartyAccount = this.ADVANCE_PAYMENT_ACCOUNT;
      this.accountQuery = this.ADVANCE_PAYMENT_ACCOUNT;
      this.form.advanceDebitSubaccount = '';
        } else if (
      this.form.counterpartyAccount === '430' ||
      this.form.counterpartyAccount === this.ADVANCE_PAYMENT_ACCOUNT
    ) {
      this.form.counterpartyAccount = '';
      this.accountQuery = '';
      this.form.advanceDebitSubaccount = '';
    }
    if (this.isStateBudgetSettlement && !this.editingTx()) {
      this.form.counterpartyName = 'Presupuesto del Estado (ONAT)';
    }
  }

  bankQuery = '';
  bankDrop = signal(false);

  filteredBanks(query: string) {
    const q = (query || '').toLowerCase();
    const list = this.banks();
    const label = (b: any) => `${b.bankName} - ${b.accountNumber} (${b.currency})`;
    return q ? list.filter((b) => label(b).toLowerCase().includes(q)) : list;
  }

  bankLabel(bank: any): string {
    return `${bank.bankName} - ${bank.accountNumber} (${bank.currency})`;
  }

  selectBank(bank: any): void {
    this.selectedBankId.set(bank.id);
    this.bankQuery = this.bankLabel(bank);
    this.bankDrop.set(false);
    if (bank.currency !== 'USD') this.form.exchangeRate = 1;
  }

  onBankBlur(): void {
    setTimeout(() => this.bankDrop.set(false), 150);
  }

  isUsdAccount(): boolean {
    return this.selectedBank()?.currency === 'USD';
  }

  montoCup(): number {
    return Number(this.form.amount || 0) * Number(this.form.exchangeRate || 1);
  }

  voucherPrefix(): string {
    const map: Record<string, string> = {
      'Carga Inicial': 'CI',
      'Transferencia Electrónica Recibida': 'TER',
      'Otros cobros': 'OC',
      'Transferencia Electrónica Emitida': 'TEE',
      'Otros pagos': 'OP',
    };
    return map[this.form.voucherType] || '';
  }

  voucherNumberPreview(): string {
    const editing = this.editingTx();
    if (editing) return editing.transactionNumber;
    const p = this.voucherPrefix();
    return p ? `${p}-(auto)` : '-';
  }

  contabilizadoPor(): string {
    const u: any = this.authService.currentUser();
    if (!u) return '-';
    const full = `${u.firstName || ''} ${u.lastName || ''}`.trim();
    return full || u.email || '-';
  }

  showTransferFields(): boolean {
    return !!this.form.voucherType && this.form.voucherType !== 'Carga Inicial';
  }

  showExchangeFields(): boolean {
    return this.showTransferFields() || (this.isOpeningEntry && this.isUsdAccount());
  }

  customerQuery = '';
  customerDrop = signal(false);

  filteredCustomers(query: string) {
    const q = (query || '').toLowerCase();
    const list = this.customers();
    return q ? list.filter((c) => c.name.toLowerCase().includes(q)) : list;
  }

  selectCustomer(customer: any): void {
    this.form.counterpartyName = customer.name;
    this.customerQuery = customer.name;
    this.customerDrop.set(false);
    this.selectedReceivableIds.set([]);
    this.receivables.set([]);
    this.receivablesModalOpen.set(false);
    this.selectedPayableIds.set([]);
    this.payables.set([]);
    this.payablesModalOpen.set(false);
  }

  isCustomerCreateOpen = signal(false);
  createCustomerInline(): void {
    this.customerDrop.set(false);
    this.isCustomerCreateOpen.set(true);
  }

  onCustomerCreated(c: any): void {
    this.customers.set([...this.customers(), c]);
    this.selectCustomer(c);
    this.isCustomerCreateOpen.set(false);
    this.showToast(`Cliente "${c.name}" creado`, 'success');
  }

  onCustomerBlur(): void {
    setTimeout(() => this.customerDrop.set(false), 150);
  }

  suppliers = signal<any[]>([]);
  supplierQuery = '';
  supplierDrop = signal(false);
  isSupplierCreateOpen = signal(false);

  supplierName(s: any): string {
    return s?.businessName || s?.tradeName || s?.name || '';
  }

  filteredSuppliers(query: string) {
    const q = (query || '').toLowerCase();
    const list = this.suppliers();
    return q
      ? list.filter((s) =>
          [this.supplierName(s), s.tradeName, s.supplierCode, s.nit].some((v) => v?.toLowerCase().includes(q)),
        )
      : list;
  }

  supplierExists(query: string): boolean {
    const q = (query || '').trim().toLowerCase();
    return this.suppliers().some((s) => this.supplierName(s).toLowerCase() === q);
  }

  selectSupplier(s: any): void {
    const name = this.supplierName(s);
    this.form.counterpartyName = name;
    this.supplierQuery = name;
    this.supplierDrop.set(false);
    this.selectedPayableIds.set([]);
    this.payables.set([]);
    this.payablesModalOpen.set(false);
  }

  onSupplierInput(value: string): void {
    this.form.counterpartyName = value;
    this.supplierDrop.set(true);
  }

  createSupplierInline(): void {
    this.supplierDrop.set(false);
    this.isSupplierCreateOpen.set(true);
  }

  onSupplierCreated(s: any): void {
    this.suppliers.set([...this.suppliers(), s]);
    this.selectSupplier(s);
    this.isSupplierCreateOpen.set(false);
    this.showToast(`Proveedor "${this.supplierName(s)}" creado`, 'success');
  }

  onSupplierBlur(): void {
    setTimeout(() => this.supplierDrop.set(false), 150);
  }

  employees = signal<any[]>([]);
  employeeQuery = '';
  employeeDrop = signal(false);

  employeeName(e: any): string {
    return `${e?.firstName || ''} ${e?.lastName || ''}`.trim();
  }

  filteredEmployees(query: string) {
    const q = (query || '').toLowerCase();
    const list = this.employees();
    return q
      ? list.filter(
          (e) =>
            this.employeeName(e).toLowerCase().includes(q) ||
            (e.employeeCode || '').toLowerCase().includes(q),
        )
      : list;
  }

  selectEmployee(e: any): void {
    const name = this.employeeName(e);
    this.form.counterpartyName = name;
    this.employeeQuery = name;
    this.employeeDrop.set(false);
  }

  onEmployeeInput(value: string): void {
    this.form.counterpartyName = value;
    this.employeeDrop.set(true);
  }

  onEmployeeBlur(): void {
    setTimeout(() => this.employeeDrop.set(false), 150);
  }

  receivableFilter = '';

  openReceivablesModal(): void {
    const customerName = this.form.counterpartyName?.trim();
    if (!customerName) {
      this.showToast('Seleccione primero el cliente', 'error');
      return;
    }
    this.receivableFilter = '';
    this.selectedReceivableIds.set([]);
    this.loadingReceivables.set(true);
    this.receivablesModalOpen.set(true);
    this.financeService.getReceivables({ customerName }).subscribe({
      next: (data) => {
        const all = Array.isArray(data) ? data : [];
        const filtered = all.filter(
          (r) => !['paid', 'written_off', 'cancelled'].includes(r.status),
        );
        this.receivables.set(filtered);
        this.loadingReceivables.set(false);
      },
      error: () => {
        this.loadingReceivables.set(false);
        this.showToast('Error cargando obligaciones de cobro', 'error');
      },
    });
  }

    selectReceivable(rec: any): void {
    const ids = this.selectedReceivableIds();
    this.selectedReceivableIds.set(
      ids.includes(rec.id) ? ids.filter((x) => x !== rec.id) : [...ids, rec.id],
    );
  }

  confirmReceivablesSelection(): void {
    if (!this.selectedReceivableIds().length) {
      this.showToast('Seleccione al menos una obligación', 'error');
      return;
    }
    this.receivablesModalOpen.set(false);
    if (!this.form.amount || Number(this.form.amount) <= 0) {
      this.form.amount = this.receivableAvailable();
    }
  }

  clearSelectedReceivable(): void {
    this.selectedReceivableIds.set([]);
  }

    receivableAvailable(): number {
    const editing = this.editingTx();
    const total = this.selectedReceivableIds().reduce((sum, id) => {
      const rec = this.receivables().find((r) => r.id === id);
      if (!rec) return sum;
      const own = editing ? (this.originalReceivableAmounts[id] ?? 0) : 0;
      return sum + Number(rec.balanceAmount) + own;
    }, 0);
    return Math.round(total * 100) / 100;
  }

  remainingAfterPayment(): number {
    return Math.round((this.receivableAvailable() - Number(this.form.amount || 0)) * 100) / 100;
  }

  closeReceivablesModal(): void {
    this.receivablesModalOpen.set(false);
  }

  filteredReceivables(): any[] {
    const q = this.receivableFilter.trim().toLowerCase();
    const list = this.receivables();
    if (!q) return list;
    return list.filter((r) =>
      `${r.arNumber || ''} ${r.invoiceNumber || ''}`.toLowerCase().includes(q),
    );
  }

  isReceivableOverdue(rec: any): boolean {
    return (
      rec.status === 'overdue' ||
      (!!rec.dueDate && rec.dueDate < new Date().toISOString().split('T')[0] && Number(rec.balanceAmount) > 0)
    );
  }

  receivableStatus(rec: any): { label: string; css: string } {
    if (rec.status === 'paid') return { label: 'Cobrada', css: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' };
    if (this.isReceivableOverdue(rec)) return { label: 'Vencida', css: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' };
    if (rec.status === 'partial') return { label: 'Parcial', css: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' };
    if (rec.status === 'disputed') return { label: 'En disputa', css: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300' };
    return { label: 'Pendiente', css: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300' };
  }

    /** Proveedor que usa Finanzas para las CxP del Presupuesto del Estado (las registra RRHH). */
  private static readonly STATE_BUDGET_SUPPLIER = 'Presupuesto del Estado';

  get isPayableSettlement(): boolean {
    return !this.isIncome && ['21', '32', '47'].includes(this.form.counterpartConceptCode);
  }
 
    /** Concepto 36 — Liquidaciones de nómina: débito fijo a la 455 + comisión opcional en la 835. */
  get isPayrollFee(): boolean {
    return !this.isIncome && this.form.counterpartConceptCode === '36';
  }

  /** Total que sale del banco: nómina + comisión (espejo del neto del concepto 19). */
  get payrollBankTotal(): number {
    return Math.round((Number(this.form.amount || 0) + Number(this.form.feeAmount || 0)) * 100) / 100;
  }

    /** Concepto 30 — Intereses y Comisiones Bancarias: débito fijo a la 835-0010. */
    get isBankCharge(): boolean {
    return !this.isIncome && this.form.counterpartConceptCode === '30';
  }

  /** Concepto 94 (Anticipo de dietas): débito a una subcuenta de la 161. */
  readonly DIET_ADVANCE_ACCOUNT = '161';
  get isDietAdvance(): boolean {
    return !this.isIncome && !this.isOpeningEntry && this.form.counterpartConceptCode === '94';
  }

  /** Concepto 32 — Oblig. con Presupuesto (sí oblig.): liquida CxP del presupuesto estatal. */
  get isStateBudgetSettlement(): boolean {
    return !this.isIncome && this.form.counterpartConceptCode === '32';
  }

  get payablePartyLabel(): string {
    return this.isStateBudgetSettlement
      ? 'Presupuesto del Estado'
      : this.form.counterpartyName || '';
  }

  payables = signal<any[]>([]);
  loadingPayables = signal(false);
  payablesModalOpen = signal(false);
  selectedPayableIds = signal<string[]>([]);
  /** Porción que cada obligación tenía en el pago original (para edición). */
  originalPayableAmounts: Record<string, number> = {};
  payableFilter = '';

  get selectedPayable(): any | null {
    const first = this.selectedPayableIds()[0];
    return this.payables().find((p) => p.id === first) || null;
  }

  get selectedPayablesList(): any[] {
    const ids = this.selectedPayableIds();
    return this.payables().filter((p) => ids.includes(p.id));
  }

  get selectedPayablesBalance(): number {
    return Math.round(
      this.selectedPayablesList.reduce((s, p) => s + Number(p.balanceAmount || 0), 0) * 100,
    ) / 100;
  }
  
    openPayablesModal(): void {
    const supplierName = this.isStateBudgetSettlement
      ? BankTransactionsComponent.STATE_BUDGET_SUPPLIER
      : this.form.counterpartyName?.trim();
    if (!supplierName) {
      this.showToast('Indique primero el proveedor', 'error');
      return;
    }
    this.payableFilter = '';
    this.selectedPayableIds.set([]);
    this.loadingPayables.set(true);
    this.payablesModalOpen.set(true);
    this.financeService.getPayables({ supplierName }).subscribe({
      next: (data) => {
        const all = Array.isArray(data) ? data : [];
        const filtered = all.filter((p) => !['paid', 'cancelled'].includes(p.status));
        this.payables.set(filtered);
        this.loadingPayables.set(false);
      },
      error: () => {
        this.loadingPayables.set(false);
        this.showToast('Error cargando obligaciones de pago', 'error');
      },
    });
  }

    selectPayable(p: any): void {
    const ids = this.selectedPayableIds();
    this.selectedPayableIds.set(
      ids.includes(p.id) ? ids.filter((x) => x !== p.id) : [...ids, p.id],
    );
  }

  confirmPayablesSelection(): void {
    if (!this.selectedPayableIds().length) {
      this.showToast('Seleccione al menos una obligación', 'error');
      return;
    }
        this.payablesModalOpen.set(false);
    if (!this.form.amount || Number(this.form.amount) <= 0) {
      this.form.amount = this.payableAvailable();
    }
  }

  clearSelectedPayable(): void {
    this.selectedPayableIds.set([]);
  }

    payableAvailable(): number {
    const editing = this.editingTx();
    const total = this.selectedPayableIds().reduce((sum, id) => {
      const p = this.payables().find((x) => x.id === id);
      if (!p) return sum;
      const own = editing ? (this.originalPayableAmounts[id] ?? 0) : 0;
      return sum + Number(p.balanceAmount) + own;
    }, 0);
    return Math.round(total * 100) / 100;
  }

  payableRemaining(): number {
    return Math.round((this.payableAvailable() - Number(this.form.amount || 0)) * 100) / 100;
  }

  closePayablesModal(): void {
    this.payablesModalOpen.set(false);
  }

  filteredPayables(): any[] {
    const q = this.payableFilter.trim().toLowerCase();
    const list = this.payables();
    if (!q) return list;
    return list.filter((p) =>
      `${p.apNumber || ''} ${p.invoiceNumber || ''} ${p.purchaseNumber || ''}`.toLowerCase().includes(q),
    );
  }

  payableStatus(p: any): { label: string; css: string } {
    if (p.status === 'paid') return { label: 'Saldada', css: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' };
    if (p.status === 'partial') return { label: 'Parcial', css: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' };
    if (p.status === 'overdue' ||
        (!!p.dueDate && p.dueDate < new Date().toISOString().split('T')[0] && Number(p.balanceAmount) > 0)) {
      return { label: 'Vencida', css: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300' };
    }
    return { label: 'Pendiente', css: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300' };
  }

  private loadPayablesForEdit(tx: any): void {
    this.loadingPayables.set(true);
    this.financeService.getLinkedPayable(tx.id).subscribe({
            next: (linked) => {
        // El backend devuelve payments[] con la porción de cada obligación.
        const linkedPayments = Array.isArray(linked?.payments) && linked.payments.length
          ? linked.payments
          : linked?.accountPayable
            ? [{ accountPayable: linked.accountPayable, amount: linked.paymentAmount }]
            : [];
        const linkedObs = linkedPayments
          .map((p: any) => p.accountPayable || p.accountPayableId)
          .filter(Boolean);
        const linkedEntities = linkedPayments
          .map((p: any) => p.accountPayable)
          .filter(Boolean) as any[];
        this.originalPayableAmounts = Object.fromEntries(
          linkedPayments.map((p: any) => [
            (p.accountPayable || p.accountPayableId)?.id || p.accountPayableId,
            Number(p.amount) || 0,
          ]),
        );
        const query = tx.counterpartConceptCode === '32'
          ? BankTransactionsComponent.STATE_BUDGET_SUPPLIER
          : tx.counterpartyName?.trim();
        const all$ = query ? this.financeService.getPayables({ supplierName: query }) : of([]);
        all$.subscribe({
          next: (all) => {
            const list = (Array.isArray(all) ? all : []).filter(
              (p) => !['paid', 'cancelled'].includes(p.status),
            );
            for (const ob of linkedEntities) {
              if (ob && !list.some((p) => p.id === ob.id)) list.unshift(ob);
            }
            this.payables.set(list);
            this.selectedPayableIds.set(linkedObs.map((o: any) => o.id || o));
            this.loadingPayables.set(false);
          },
          error: () => {
            if (linkedEntities.length) {
              this.payables.set(linkedEntities);
              this.selectedPayableIds.set(linkedObs.map((o: any) => o.id || o));
            }
            this.loadingPayables.set(false);
          },
        });
      },
      error: () => {
        this.loadingPayables.set(false);
      },
    });
  }

  isAdvanceTx(tx: any): boolean {
    return ['26', '27'].includes(tx.counterpartConceptCode);
  }

  advancePending(tx: any): number {
    return Math.max(
      0,
      Math.round((Number(tx.amount || 0) - Number(tx.advanceAppliedAmount || 0)) * 100) / 100,
    );
  }

  canLiquidateAdvance(tx: any): boolean {
    return (
      !!this.fixedConcept &&
      this.isAdvanceTx(tx) &&
      !this.isCancelled(tx) &&
      this.advancePending(tx) > 0.009
    );
  }

  hasAdvanceApplied(tx: any): boolean {
    return Number(tx.advanceAppliedAmount || 0) > 0.009;
  }

  advanceModalOpen = signal(false);
  advanceTx = signal<any | null>(null);
  advanceObligations = signal<any[]>([]);
  advanceApplications = signal<any[]>([]);
  loadingAdvanceData = signal(false);
  applyingAdvance = signal(false);
  undoingApplication = signal<string | null>(null);
  advanceObligationId = signal<string>('');
  advanceAmount = 0;

  get selectedAdvanceObligation(): any | null {
    return this.advanceObligations().find((o) => o.id === this.advanceObligationId()) || null;
  }

  openAdvanceModal(tx: any): void {
    this.advanceTx.set(tx);
    this.advanceObligationId.set('');
    this.advanceAmount = this.advancePending(tx);
    this.advanceObligations.set([]);
    this.advanceApplications.set([]);
    this.advanceModalOpen.set(true);
    this.loadingAdvanceData.set(true);

    const isReceivable = tx.counterpartConceptCode === '26';
    const name = (tx.counterpartyName || '').trim().toLowerCase();
    const obligations$ = isReceivable
      ? this.financeService.getReceivables({ customerName: tx.counterpartyName || undefined })
      : this.financeService.getPayables({ supplierName: tx.counterpartyName || undefined });
    obligations$.subscribe({
      next: (data) => {
        const all = Array.isArray(data) ? data : [];
        const sameParty = (o: any) => {
          if (!name) return true;
          const party = (o.customerName || o.supplierName || '').trim().toLowerCase();
          const nit = (o.customerNit || o.supplierNit || '').trim().toLowerCase();
          return party === name || nit === name;
        };
        this.advanceObligations.set(
          all.filter(
            (o) => sameParty(o) && !['paid', 'written_off', 'cancelled'].includes(o.status),
          ),
        );
        this.loadingAdvanceData.set(false);
      },
      error: () => {
        this.loadingAdvanceData.set(false);
        this.showToast('Error cargando obligaciones del tercero', 'error');
      },
    });
    this.financeService.getAdvanceApplications(tx.id).subscribe({
      next: (apps) => this.advanceApplications.set(Array.isArray(apps) ? apps : []),
      error: () => {},
    });
  }

  closeAdvanceModal(): void {
    this.advanceModalOpen.set(false);
    this.advanceTx.set(null);
    this.advanceObligations.set([]);
    this.advanceApplications.set([]);
    this.advanceObligationId.set('');
  }

  selectAdvanceObligation(o: any): void {
    this.advanceObligationId.set(o.id);
    const tx = this.advanceTx();
    const pending = tx ? this.advancePending(tx) : 0;
    this.advanceAmount = Math.min(pending, Number(o.balanceAmount));
  }

  applyAdvance(): void {
    const tx = this.advanceTx();
    const ob = this.selectedAdvanceObligation;
    if (!tx || !ob || !(Number(this.advanceAmount) > 0)) {
      this.showToast('Seleccione la obligación y el monto a aplicar', 'error');
      return;
    }
    const payload: any = { amount: Number(this.advanceAmount) };
    if (tx.counterpartConceptCode === '26') payload.accountReceivableId = ob.id;
    else payload.accountPayableId = ob.id;

    this.applyingAdvance.set(true);
    this.financeService.applyAdvance(tx.id, payload).subscribe({
      next: () => {
        this.applyingAdvance.set(false);
        this.showToast('Anticipo aplicado a la obligación', 'success');
        this.closeAdvanceModal();
        this.loadTransactions();
      },
      error: (err) => {
        this.applyingAdvance.set(false);
        this.showToast(err?.error?.message || 'Error aplicando el anticipo', 'error');
      },
    });
  }

  async undoAdvanceApplication(app: any): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Deshacer liquidación',
      message: `¿Deshacer la aplicación ${app.paymentNumber} por ${this.formatCurrency(app.amount)}? El saldo volverá al anticipo y a la obligación.`,
      confirmText: 'Deshacer',
      cancelText: 'Volver',
      type: 'warning',
    });
    if (!confirmed) return;
    this.undoingApplication.set(app.id);
    this.financeService.cancelAdvanceApplication(app.id).subscribe({
      next: () => {
        this.undoingApplication.set(null);
        this.showToast('Liquidación deshecha', 'success');
        this.closeAdvanceModal();
        this.loadTransactions();
      },
      error: (err) => {
        this.undoingApplication.set(null);
        this.showToast(err?.error?.message || 'Error deshaciendo la liquidación', 'error');
      },
    });
  }

  accountOptions = signal<any[]>([]);
  subaccounts = signal<any[]>([]);
  accountQuery = '';
  accountDrop = signal(false);

  accountSelectOptions = computed(() => {
    const opts: { value: string; label: string; isSub: boolean; parentCode?: string; type?: string }[] = [];
    const subs = this.subaccounts();
    for (const a of this.accountOptions()) {
      if (a.code?.includes('-') || Number(a.level) >= 4) continue;
      const children = subs.filter(s => s.parentCode === a.code || s.code?.startsWith(`${a.code}-`));
      if (!a.allowsMovements && children.length === 0) continue;
      opts.push({ value: a.code, label: `${a.code} - ${a.name}`, isSub: false, type: a.type });
      for (const s of children) {
        const value = s.code?.includes('-') ? s.code : `${a.code}-${s.code}`;
        opts.push({ value, label: `${s.code} - ${s.name}`, isSub: true, parentCode: a.code, type: a.type });
      }
    }
    return opts;
  });

  filteredAccountOptions(query: string) {
    const q = (query || '').toLowerCase();
    const opts = this.accountSelectOptions();
    return q ? opts.filter(o => o.label.toLowerCase().includes(q)) : opts;
  }

  accountingAccountLabel(value: string): string {
    if (!value) return '';
    const opt = this.accountSelectOptions().find(o => o.value === value);
    if (!opt) return value;
    if (!opt.isSub) return opt.label;
    const parent = this.accountSelectOptions().find(o => o.value === opt.parentCode);
    return parent ? `${parent.label} → ${opt.label}` : opt.label;
  }

  selectCounterpartyAccount(value: string): void {
    this.form.counterpartyAccount = value;
    this.accountQuery = this.accountingAccountLabel(value);
    this.accountDrop.set(false);
  }

  onAccountBlur(): void {
    setTimeout(() => this.accountDrop.set(false), 150);
  }

  incomeAccountQuery = '';
  incomeAccountDrop = signal(false);
  feeAccountQuery = '';
  feeAccountDrop = signal(false);

  typedAccountOptions(accountType: string, query: string) {
    const q = (query || '').toLowerCase();
    const opts = this.accountSelectOptions().filter((o) => o.type === accountType);
    return q ? opts.filter((o) => o.label.toLowerCase().includes(q)) : opts;
  }

  incomeAccountOptions() {
    return this.typedAccountOptions('income', this.incomeAccountQuery).filter((o) => !o.isSub);
  }

  incomeSubaccountOptions() {
    const parent = this.form.incomeAccount;
    return parent ? this.accountSelectOptions().filter((o) => o.isSub && o.parentCode === parent) : [];
  }

  feeSubaccountOptions = computed(() =>
    this.accountSelectOptions().filter((o) => o.isSub && o.parentCode === '835'),
  );

  advanceSubOptions = computed(() =>
    this.accountSelectOptions().filter((o) => o.isSub && o.parentCode === '430'),
  );


    /** Subcuentas de la 146 (cuenta deudora fijada por el concepto 27). */
  advanceDebitSubOptions = computed(() =>
    this.accountSelectOptions().filter((o) => o.isSub && o.parentCode === this.ADVANCE_PAYMENT_ACCOUNT),
  );

    /** Opciones de cuenta deudora del concepto 94: la 161 o sus subcuentas. */
  dietAccountOptions = computed(() => {
    const all = this.accountSelectOptions();
    const parent = all.find((o) => o.value === this.DIET_ADVANCE_ACCOUNT && !o.isSub);
    const subs = all.filter((o) => o.isSub && o.parentCode === this.DIET_ADVANCE_ACCOUNT);
    const opts = subs.length ? subs : parent ? [parent] : [];
    return opts.map((o) => ({ value: o.value, label: `${o.label}` }));
  });

  feeAccountOptions() {
    return this.typedAccountOptions('expense', this.feeAccountQuery);
  }

  selectIncomeAccount(value: string): void {
    if (this.form.incomeAccount !== value) this.form.incomeSubaccount = '';
    this.form.incomeAccount = value;
    this.incomeAccountQuery = this.accountingAccountLabel(value);
    this.incomeAccountDrop.set(false);
  }

  selectFeeAccount(value: string): void {
    this.form.feeAccount = value;
    this.feeAccountQuery = this.accountingAccountLabel(value);
    this.feeAccountDrop.set(false);
  }

  onIncomeAccountBlur(): void {
    setTimeout(() => this.incomeAccountDrop.set(false), 150);
  }

  onFeeAccountBlur(): void {
    setTimeout(() => this.feeAccountDrop.set(false), 150);
  }

  selectedBank = computed(() => this.banks().find((b) => b.id === this.selectedBankId()) || null);

  generatingOpening = signal(false);
  hasOpeningEntries = computed(() =>
    this.isIncome && this.transactions().some((tx) => tx.transactionCode === 'Carga Inicial'),
  );

  generateOpeningVouchers(): void {
    this.generatingOpening.set(true);
    this.financeService.generateMissingOpeningVouchers().subscribe({
      next: (res) => {
        this.generatingOpening.set(false);
        if (res.errors.length) {
          const detail = res.errors.map((e) => `${e.transactionNumber}: ${e.message}`).join(' | ');
          this.showToast(`Generados: ${res.created.length}. Con error: ${detail}`, 'error');
        } else if (res.created.length) {
          this.showToast(`Se generaron ${res.created.length} comprobante(s) en Contabilidad (pendientes de contabilizar)`, 'success');
        } else {
          this.showToast('Todas las Cargas Iniciales ya tienen su comprobante contable', 'success');
        }
      },
      error: (err) => {
        this.generatingOpening.set(false);
        this.showToast(err?.error?.message || 'Error generando los comprobantes', 'error');
      },
    });
  }

  ngOnInit(): void {
    this.loadBanks();
    this.loadCounterpartConcepts();
    this.loadAccountingAccounts();
    this.financeService.getCashRegisters().subscribe({
      next: (data) => this.cashRegisters.set(Array.isArray(data) ? data : []),
      error: () => {},
    });
    this.financeService.getCustomers().subscribe({
      next: (data) => this.customers.set(Array.isArray(data) ? data : []),
      error: () => {},
    });
    this.suppliersService.getAll().subscribe({
      next: (data: any) => this.suppliers.set(Array.isArray(data) ? data : (data?.data ?? data?.items ?? [])),
      error: () => {},
    });
    this.hrService.getEmployees({ status: 'active' }).subscribe({
      next: (data) => this.employees.set(Array.isArray(data) ? data : []),
      error: () => {},
    });
  }

  loadCounterpartConcepts(): void {
    this.financeService.getCounterpartConcepts().subscribe({
      next: (data) => this.counterpartConcepts.set(Array.isArray(data) ? data : []),
      error: () => {},
    });
  }

  loadAccountingAccounts(): void {
    this.accountingService.getAccounts({ activeOnly: 'true' }).subscribe({
      next: (accounts) => this.accountOptions.set(Array.isArray(accounts) ? accounts : []),
      error: (err) => this.showToast(err?.error?.message || 'Error cargando cuentas contables', 'error'),
    });
    this.accountingService.getSubaccounts().subscribe({
      next: (subs) => this.subaccounts.set(Array.isArray(subs) ? subs : []),
      error: () => {},
    });
  }

  loadBanks(): void {
    this.isLoading.set(true);
    this.financeService.getBanks().subscribe({
      next: (data) => {
        this.banks.set(Array.isArray(data) ? data : []);
        this.isLoading.set(false);
        this.loadTransactions();
      },
      error: () => {
        this.isLoading.set(false);
        this.showToast('Error cargando cuentas bancarias', 'error');
      },
    });
  }

  loadTransactions(): void {
    this.isLoading.set(true);
    this.financeService.getAllBankTransactions(this.transactionType).subscribe({
      next: (data) => {
        const list = (Array.isArray(data) ? data : []).filter(
          (t: any) => !this.fixedConcept || t.counterpartConceptCode === this.fixedConcept,
        );
        this.transactions.set(list);
        this.isLoading.set(false);
        if (this.pendingOpenId) {
          const tx = this.transactions().find((t) => t.id === this.pendingOpenId);
          this.pendingOpenId = null;
          if (tx) this.openEditModal(tx);
        }
      },
      error: () => {
        this.isLoading.set(false);
        this.showToast('Error cargando transacciones', 'error');
      },
    });
  }

  openViewTx(tx: any): void {
    this.viewTx.set(tx);
    this.isViewOpen.set(true);
  }

  closeViewTx(): void {
    this.isViewOpen.set(false);
    this.viewTx.set(null);
  }

  bankLabelFor(tx: any): string {
    const b = this.banks().find((x) => x.id === tx.bankAccountId);
    return b ? this.bankLabel(b) : tx.bankAccountId || '-';
  }

  isCancelled(tx: any): boolean {
    return tx.operationStatus === 'cancelled';
  }

  canEditTx(tx: any): boolean {
    return (
      (tx.sourceModule || 'manual') === 'manual' &&
      !this.isCancelled(tx) &&
      !tx.reconciled
    );
  }

  canCancelTx(tx: any): boolean {
    const source = tx.sourceModule || 'manual';
    const advanceBlocked = this.isAdvanceTx(tx) && (!!this.fixedConcept || this.hasAdvanceApplied(tx));
    return (
      (source === 'manual' || source === 'payment') &&
      !this.isCancelled(tx) &&
      !tx.reconciled &&
      !advanceBlocked
    );
  }

  canRestoreTx(tx: any): boolean {
    const source = tx.sourceModule || 'manual';
    return this.isCancelled(tx) && (source === 'manual' || source === 'payment');
  }

  moduleSourceHint(tx: any): string {
    if (this.isCancelled(tx)) return 'Anulado en la operación de origen';
    if (tx.reconciled) return 'Comprobante conciliado en banco';
    if (this.isAdvanceTx(tx) && this.hasAdvanceApplied(tx)) {
      return 'Anticipo con liquidaciones aplicadas: deshágalas desde Cobros/Pagos anticipados antes de anularlo';
    }
    const origins: Record<string, string> = {
      payroll: 'un pago de nómina',
      'fixed-assets': 'una operación de activos fijos',
      transfer: 'una transferencia entre cuentas (espejo)',
      reversal: 'un reverso de comprobante',
      payment: 'un pago registrado',
      cash: 'un depósito desde Caja',
    };
    return `Generado por ${origins[tx.sourceModule] || tx.sourceModule}: anule la operación de origen`;
  }

    openModal(): void {
    this.editingTx.set(null);
    this.resetForm();
    if (this.fixedConcept) {
      this.form.counterpartConceptCode = this.fixedConcept;
      if (this.fixedConcept === '26') {
        this.form.counterpartyAccount = '430';
        this.accountQuery = '430';
      } else if (this.fixedConcept === '27') {
        this.form.counterpartyAccount = this.ADVANCE_PAYMENT_ACCOUNT;
        this.accountQuery = this.ADVANCE_PAYMENT_ACCOUNT;
        this.form.advanceDebitSubaccount = '';
      }
    }
    this.isModalOpen.set(true);
  }
  openEditModal(tx: any): void {
    this.editingTx.set(tx);
        // Concepto 27: separar cuenta base ('146') y subcuenta ('146-XXXX') al cargar.
    let formCounterpartyAccount = tx.counterpartyAccount || '';
    let formAdvanceDebitSub = '';
    if (tx.counterpartConceptCode === '27' && formCounterpartyAccount) {
      if (formCounterpartyAccount.startsWith(`${this.ADVANCE_PAYMENT_ACCOUNT}-`)) {
        formAdvanceDebitSub = formCounterpartyAccount;
        formCounterpartyAccount = this.ADVANCE_PAYMENT_ACCOUNT;
      } else if (formCounterpartyAccount === this.ADVANCE_PAYMENT_ACCOUNT) {
        formAdvanceDebitSub = '';
      }
    }

    this.form = {
      voucherType: tx.transactionCode || '',
      counterpartConceptCode: tx.counterpartConceptCode || '',
      counterpartyAccount: formCounterpartyAccount,
      transactionDate: tx.transactionDate,
      amount:
        tx.counterpartConceptCode === '36'
          ? Math.round((Number(tx.amount || 0) - Number(tx.feeAmount || 0)) * 100) / 100
          : Number(tx.amount || 0),
      referenceNumber: tx.referenceNumber || '',
      counterpartyName: tx.counterpartyName || '',
      exchangeRate: Number(tx.exchangeRate || 1),
      notes: tx.notes || '',
      incomeAccount: tx.incomeAccount || (() => {
        if (tx.transactionType !== 'credit') return '';
        if (tx.counterpartConceptCode === '19') return '900';
        if (tx.counterpartConceptCode === '22') return '950';
        if (tx.counterpartConceptCode === '33') return '920';
        return '';
      })(),
      incomeSubaccount: tx.incomeSubaccount || '',
      advanceDebitSubaccount: formAdvanceDebitSub,
      feeSubaccount: tx.feeSubaccount || '',
      incomeAmount: Number(tx.incomeAmount || tx.amount || 0),
      feeAccount: tx.feeAccount || '',
      feeAmount: Number(tx.feeAmount || 0),
      cashRegisterId: tx.cashRegisterId || '',
    authorizationReference: '',
    };
    this.accountQuery = tx.counterpartyAccount
      ? this.accountingAccountLabel(tx.counterpartyAccount)
      : '';
    this.incomeAccountQuery = this.form.incomeAccount
      ? (this.isFixedIncomeAccount ? this.fixedIncomeAccountCode : this.accountingAccountLabel(this.form.incomeAccount))
      : '';
    this.feeAccountQuery = tx.feeAccount ? this.accountingAccountLabel(tx.feeAccount) : '';
    this.customerQuery = tx.counterpartyName || '';
    this.supplierQuery = tx.counterpartyName || '';
    this.employeeQuery = tx.counterpartyName || '';
    this.thirdPartyType = this.employees().some(
      (e) => this.employeeName(e) === tx.counterpartyName,
    )
      ? 'employee'
      : 'customer';
    this.selectedBankId.set(tx.bankAccountId);
    const bank = this.banks().find((b) => b.id === tx.bankAccountId);
    this.bankQuery = bank ? this.bankLabel(bank) : '';
        this.selectedReceivableIds.set([]);
    this.originalReceivableAmounts = {};
    this.receivables.set([]);
    this.receivablesModalOpen.set(false);
    this.selectedPayableIds.set([]);
    this.originalPayableAmounts = {};
    this.payables.set([]);
    this.payablesModalOpen.set(false);

     if (this.isIncome && ['20', '46'].includes(tx.counterpartConceptCode)) {
      this.loadReceivablesForEdit(tx);
    }
    if (!this.isIncome && ['21', '47'].includes(tx.counterpartConceptCode)) {
      this.loadPayablesForEdit(tx);
    }
  }

  private loadReceivablesForEdit(tx: any): void {
    this.loadingReceivables.set(true);
    this.financeService.getLinkedReceivable(tx.id).subscribe({
                        next: (linked) => {
        // El backend devuelve payments[] con la porción de cada obligación.
        const linkedPayments = Array.isArray(linked?.payments) && linked.payments.length
          ? linked.payments
          : linked?.accountReceivable
            ? [{ accountReceivable: linked.accountReceivable, amount: linked.paymentAmount }]
            : [];
        const linkedObs = linkedPayments
          .map((p: any) => p.accountReceivable || p.accountReceivableId)
          .filter(Boolean);
        const linkedEntities = linkedPayments
          .map((p: any) => p.accountReceivable)
          .filter(Boolean) as any[];
        this.originalReceivableAmounts = Object.fromEntries(
          linkedPayments.map((p: any) => [
            (p.accountReceivable || p.accountReceivableId)?.id || p.accountReceivableId,
            Number(p.amount) || 0,
          ]),
        );
        const query = tx.counterpartyName?.trim();
        const all$ = query ? this.financeService.getReceivables({ customerName: query }) : of([]);
        all$.subscribe({
          next: (all) => {
            const list = (Array.isArray(all) ? all : []).filter(
              (r) => !['paid', 'written_off', 'cancelled'].includes(r.status),
            );
            for (const ob of linkedEntities) {
              if (ob && !list.some((r) => r.id === ob.id)) list.unshift(ob);
            }
            this.receivables.set(list);
            this.selectedReceivableIds.set(linkedObs.map((o: any) => o.id || o));
            this.loadingReceivables.set(false);
          },
          error: () => {
            if (linkedEntities.length) {
              this.receivables.set(linkedEntities);
              this.selectedReceivableIds.set(linkedObs.map((o: any) => o.id || o));
            }
            this.loadingReceivables.set(false);
          },
        });
      },
      error: () => {
        this.loadingReceivables.set(false);
      },
    });
  }

  closeModal(): void {
    this.receivablesModalOpen.set(false);
    this.payablesModalOpen.set(false);
    this.isModalOpen.set(false);
    this.editingTx.set(null);
  }

  async cancelTransaction(tx: any): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Anular comprobante',
      message: `¿Anular el comprobante ${tx.transactionNumber}? Se revertirá su efecto en el saldo y podrá deshacerse después.`,
      confirmText: 'Anular',
      cancelText: 'Volver',
      type: 'danger',
    });
    if (!confirmed) return;
    this.financeService.cancelBankTransaction(tx.id).subscribe({
      next: () => {
        this.showToast('Comprobante anulado', 'success');
        this.loadTransactions();
      },
      error: (err) => this.showToast(err?.error?.message || 'Error anulando el comprobante', 'error'),
    });
  }

  async restoreAnnulment(tx: any): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Deshacer anulación',
      message: `¿Deshacer la anulación del comprobante ${tx.transactionNumber}? Se restaurará su efecto en el saldo.`,
      confirmText: 'Deshacer anulación',
      cancelText: 'Volver',
      type: 'info',
    });
    if (!confirmed) return;
    this.financeService.restoreBankTransactionAnnulment(tx.id).subscribe({
      next: () => {
        this.showToast('Anulación deshecha', 'success');
        this.loadTransactions();
      },
      error: (err) => this.showToast(err?.error?.message || 'Error deshaciendo la anulación', 'error'),
    });
  }

  submit(): void {
    const id = this.selectedBankId();
    if (!id) {
      this.showToast('Seleccione una cuenta bancaria', 'error');
      return;
    }
    if (!this.form.voucherType) {
      this.showToast('Seleccione el tipo de comprobante', 'error');
      return;
    }

    const opening = this.isOpeningEntry;
    const editing = this.editingTx();

    if (opening) {
      if (!this.form.counterpartyAccount?.trim()) {
        this.showToast('Seleccione una cuenta contable', 'error');
        return;
      }
      if (this.isUsdAccount() && !(Number(this.form.exchangeRate) > 1)) {
        this.showToast('Indique la tasa de cambio de la cuenta en USD', 'error');
        return;
      }
    } else {
      if (!this.form.counterpartConceptCode) {
        this.showToast('Seleccione un concepto de contrapartida', 'error');
        return;
      }
      if (this.counterpartyRequired() && !this.form.counterpartyName?.trim()) {
        this.showToast(`Indique ${this.counterpartyLabel().toLowerCase()}`, 'error');
        return;
      }
      if (this.isCashDeposit && !this.form.cashRegisterId) {
        this.showToast('Seleccione el fondo de caja de donde sale el efectivo', 'error');
        return;
      }
      if (this.isPettyFund && !this.form.cashRegisterId) {
        this.showToast('Seleccione el fondo de pagos menores que recibe el financiamiento', 'error');
        return;
      }
      if (this.isFundIncrease && !this.editingTx() && !this.form.authorizationReference?.trim()) {
        this.showToast('Indique la referencia de la autorización del nuevo importe del fondo', 'error');
        return;
      }  
      if (this.isReceivableSettlement && !this.selectedReceivableIds().length) {
        this.showToast('Seleccione la(s) obligación(es) de cobro a liquidar', 'error');
        return;
      }
      if (this.isReceivableSettlement && this.remainingAfterPayment() < -0.009) {
        this.showToast(
          `El monto excede el saldo pendiente de la obligación (${this.formatCurrency(this.receivableAvailable())})`,
          'error',
        );
        return;
      }
      if (this.isPayableSettlement && !this.selectedPayableIds().length) {
  this.showToast('Seleccione la(s) obligación(es) de pago a liquidar', 'error');
  return;
}
      if (this.isPayableSettlement && this.payableRemaining() < -0.009) {
        this.showToast(
          `El monto excede el saldo pendiente de la obligación (${this.formatCurrency(this.payableAvailable())})`,
          'error',
        );
        return;
      }
            if (this.isAdvancePayment && this.advanceDebitSubOptions().length && !this.form.advanceDebitSubaccount) {
        this.showToast(`Seleccione la subcuenta de la ${this.ADVANCE_PAYMENT_ACCOUNT}`, 'error');
        return;
      }
            if (this.isDietAdvance && !this.form.counterpartyAccount) {
        this.showToast('Seleccione la subcuenta de Anticipos a Justificar (161)', 'error');
        return;
      }

            if (this.isIncomeAccountConcept) {
        if (!this.form.incomeAccount) {
          this.showToast('Seleccione la cuenta de ingreso', 'error');
          return;
        }
        if (this.incomeSubaccountOptions().length && !this.form.incomeSubaccount) {
          this.showToast(`Seleccione la subcuenta de la ${this.form.incomeAccount}`, 'error');
          return;
        }
        if (!(Number(this.form.incomeAmount) > 0)) {
          this.showToast('Indique el importe del ingreso', 'error');
          return;
        }
        if (this.isOnlinePayment) {
          if (!this.form.feeAccount) {
            this.showToast('Seleccione la cuenta de gasto de la comisión', 'error');
            return;
          }
          if (!(Number(this.form.feeAmount) > 0)) {
            this.showToast('Indique el importe de la comisión bancaria', 'error');
            return;
          }
          if (this.onlineNetAmount <= 0) {
            this.showToast('La comisión no puede ser mayor o igual que el ingreso', 'error');
            return;
          }
        }
        if (this.isUsdAccount() && !(Number(this.form.exchangeRate) > 1)) {
          this.showToast('Indique la tasa de cambio de la cuenta en USD', 'error');
          return;
        }
        this.form.amount = this.onlineNetAmount;
      }
            if (this.isPayrollFee) {
        const fee = Number(this.form.feeAmount || 0);
        if (fee < 0) {
          this.showToast('La comisión no puede ser negativa', 'error');
          return;
        }
        if (fee >= Number(this.form.amount || 0)) {
          this.showToast('La comisión debe ser menor que el importe de la nómina', 'error');
          return;
        }
      }
    }

    if (!this.form.amount || Number(this.form.amount) <= 0 || !this.form.notes?.trim()) {
      this.showToast('Monto y comentario son obligatorios', 'error');
      return;
    }

    this.saving.set(true);

    const basePayload: any = {
      transactionCode: this.form.voucherType,
      transactionDate: this.form.transactionDate,
      amount: Number(this.form.amount),
      referenceNumber: this.form.referenceNumber || undefined,
      exchangeRate: Number(this.form.exchangeRate) || 1,
      notes: this.form.notes || undefined,
    };

        if (opening) {
      basePayload.counterpartyAccount = this.form.counterpartyAccount;
      basePayload.counterpartConceptCode = null;
      basePayload.counterpartyName = null;
    } else {
      basePayload.counterpartConceptCode = this.form.counterpartConceptCode;

      // Concepto 27: se envía la subcuenta elegida (o la 146 si no hay subcuenta).
      // Concepto 26: se envía la 430 fija y la subcuenta va en `incomeSubaccount`.
            if (this.isAdvancePayment) {
        basePayload.counterpartyAccount =
          this.form.advanceDebitSubaccount || this.ADVANCE_PAYMENT_ACCOUNT;
      } else if (this.isAdvanceCollection || this.isDietAdvance) {
        basePayload.counterpartyAccount = this.form.counterpartyAccount || null;
      } else {
        basePayload.counterpartyAccount = null;
      }
      basePayload.cashRegisterId = this.isCashDeposit || this.isPettyFund
        ? this.form.cashRegisterId || null
        : null;

      if (this.isFundIncrease) {
        basePayload.authorizationReference = this.form.authorizationReference?.trim() || null;
      }

      basePayload.counterpartyName = this.form.counterpartyName || null;

      if (this.isAdvanceCollection) {
        basePayload.incomeSubaccount = this.form.incomeSubaccount || null;
      }

      if (this.isIncomeAccountConcept) {
        basePayload.incomeAccount = this.form.incomeAccount;
        basePayload.incomeSubaccount = this.form.incomeSubaccount || null;
        basePayload.feeSubaccount = this.isOnlinePayment ? this.form.feeSubaccount || null : null;
        basePayload.incomeAmount = Number(this.form.incomeAmount);
        basePayload.feeAccount = this.isOnlinePayment ? this.form.feeAccount : null;
        basePayload.feeAmount = this.isOnlinePayment ? Number(this.form.feeAmount) : null;
      } else {
        basePayload.incomeAccount = null;
        basePayload.incomeAmount = null;
        basePayload.feeAccount = null;
        basePayload.feeAmount = null;
              if (this.isPayrollFee) {
        // El banco paga nómina + comisión: `amount` es el total del cargo.
        basePayload.amount = this.payrollBankTotal;
        basePayload.incomeAccount = null;
        basePayload.incomeAmount = null;
        basePayload.incomeSubaccount = null;
        basePayload.feeAccount = '835';
        basePayload.feeSubaccount = this.form.feeSubaccount || null;
        basePayload.feeAmount = Number(this.form.feeAmount || 0);
      }
      }

const wasReceivable = ['20', '46'].includes(editing?.counterpartConceptCode ?? '');
const wasPayable = ['21', '32', '47'].includes(editing?.counterpartConceptCode ?? '');
const isPayableNow = this.isPayableSettlement;
const isReceivableNow = this.isReceivableSettlement;
if (wasReceivable || isReceivableNow) {
  basePayload.accountReceivableIds = isReceivableNow ? this.selectedReceivableIds() : [];
}
if (wasPayable || isPayableNow) {
  basePayload.accountPayableIds = isPayableNow ? this.selectedPayableIds() : [];
}
    }

    const payloadForUpdate =
      editing && this.selectedBankId() && this.selectedBankId() !== editing.bankAccountId
        ? { ...basePayload, bankAccountId: this.selectedBankId() }
        : basePayload;

    const request$ = editing
      ? this.financeService.updateBankTransaction(editing.id, payloadForUpdate)
      : this.financeService.createBankTransaction(id, {
          ...basePayload,
          transactionType: this.transactionType,
          currency: this.selectedBank()?.currency || 'CUP',
        });

    request$.subscribe({
      next: () => {
        this.saving.set(false);
        this.showToast(
          editing ? 'Comprobante actualizado' : this.isIncome ? 'Ingreso registrado' : 'Egreso registrado',
          'success',
        );
        this.closeModal();
        this.resetForm();
        this.loadTransactions();
      },
      error: (err) => {
        this.saving.set(false);
        this.showToast(err?.error?.message || 'Error guardando la transacción', 'error');
      },
    });
  }

  resetForm(): void {
       this.form = {
      voucherType: '',
      counterpartConceptCode: '',
      counterpartyAccount: '',
      transactionDate: new Date().toISOString().split('T')[0],
      amount: 0,
      referenceNumber: '',
      counterpartyName: '',
      exchangeRate: 1,
      notes: '',
      incomeAccount: '',
      incomeSubaccount: '',
      advanceDebitSubaccount: '',
      feeSubaccount: '',
      incomeAmount: 0,
      feeAccount: '',
      feeAmount: 0,
      cashRegisterId: '',
      authorizationReference: '',
    };
    this.accountQuery = '';
    this.incomeAccountQuery = '';
    this.feeAccountQuery = '';
    this.customerQuery = '';
    this.supplierQuery = '';
    this.employeeQuery = '';
    this.thirdPartyType = 'customer';
    this.bankQuery = '';
    this.selectedReceivableIds.set([]);
    this.originalReceivableAmounts = {};
    this.receivables.set([]);
    this.receivablesModalOpen.set(false);
    this.selectedPayableIds.set([]);
    this.originalPayableAmounts = {};
    this.payables.set([]);
    this.payablesModalOpen.set(false);
  }

  showToast(message: string, type: 'success' | 'error'): void {
    this.toast.set({ message, type });
    setTimeout(() => this.toast.set(null), 4000);
  }

  formatCurrency(value: number): string {
    return Number(value || 0).toLocaleString('es-CU', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
}