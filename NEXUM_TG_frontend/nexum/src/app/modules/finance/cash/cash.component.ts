import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { FinanceService } from '../../../core/services/finance.service';
import { NotificationService } from '../../../core/services/notification.service';
import { AccountingService } from '../../../core/services/accounting.service';
import { ContextService } from '../../../core/services/context.service';
import { PaginationComponent, PaginationConfig } from '../../../shared/components/pagination/pagination.component';
import { ModalComponent } from '../../../shared/components/modal/modal.component';

@Component({
  selector: 'app-cash',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginationComponent, ModalComponent],
  templateUrl: './cash.component.html',
})
export class CashComponent implements OnInit, OnDestroy {
  private financeService = inject(FinanceService);
  private notificationService = inject(NotificationService);
  private accountingService = inject(AccountingService);
  private contextService = inject(ContextService);

  /** Unidad contable: la empresa activa. */
  companyName = computed(() => this.contextService.currentCompany()?.name || '');

  /** Único tipo de fondo. */
  static readonly FUND_TYPE = 'apertura';

  /** Los fondos antiguos pueden tener el tipo en texto libre: se muestra tal cual. */
  fundTypeLabel(value: string | null | undefined): string {
    if (!value) return '—';
    return value === CashComponent.FUND_TYPE ? 'Apertura' : value;
  }

  // ── Detalles del fondo (como en Bancos) ──
  isDetailOpen = signal(false);
  detailRegister = signal<any>(null);
  detailMovements = signal<any[]>([]);
  isDetailLoading = signal(false);
  protected readonly Number = Number;
  activeDetailTab = signal<'fondo' | 'operaciones'>('fondo');
  readonly detailTabs = [
    { key: 'fondo', label: 'Fondo de caja' },
    { key: 'operaciones', label: 'Operaciones efectuadas' },
  ] as const;

  private static readonly DOCUMENT_LABELS: Record<string, string> = {
    apertura: 'Apertura',
    carga_inicial: 'Carga inicial',
    recibo_ingreso: 'Recibo de ingreso',
    liquidacion_cobro: 'Liquidación de documentos de cobro',
    otros_cobros: 'Otros cobros',
    liquidacion_pago: 'Liquidación de documentos de pago',
    deposito_cuenta: 'Modelo de depósito en cuenta',
    modelo_dieta: 'Modelo de dieta',
    otros_pagos: 'Otros pagos',
    transferencia_fondos: 'Transferencia entre fondos',
  };

  documentTypeLabel(m: any): string {
    if (m?.fundReceiptKind) {
      return m.fundReceiptKind === 'apertura' ? 'Recibo de fondo — Apertura' : 'Recibo de fondo — Reposición';
    }
    return CashComponent.DOCUMENT_LABELS[m.documentType] || m.documentType || (m.movementType === 'opening' ? 'Apertura' : '-');
  }

  /** Signo del movimiento sobre el saldo: los egresos restan. */
  signedAmount(m: any): number {
    return m.movementType === 'expense' ? -Number(m.amount) : Number(m.amount);
  }

  balanceInCup(cr: any): number {
    return Math.round(Number(cr?.currentBalance || 0) * (Number(cr?.exchangeRate) || 1) * 100) / 100;
  }

  viewDetails(cr: any): void {
    this.detailRegister.set(cr);
    this.activeDetailTab.set('fondo');
    this.isDetailOpen.set(true);
    this.isDetailLoading.set(true);
    this.financeService.getCashMovements(cr.id).subscribe({
      next: (data: any) => {
        this.detailMovements.set(Array.isArray(data) ? data : []);
        this.isDetailLoading.set(false);
      },
      error: () => {
        this.detailMovements.set([]);
        this.isDetailLoading.set(false);
      },
    });
  }

  closeDetails(): void {
    this.isDetailOpen.set(false);
    this.detailRegister.set(null);
    this.detailMovements.set([]);
  }

  items = signal<any[]>([]);
  stats = signal<any>(null);
  isLoading = signal(false);
  hasError = signal(false);
  toast = signal<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  isCreateOpen = signal(false);
  isOpenModal = signal(false);
  isCloseModal = signal(false);
  isAuditModal = signal(false);
  isReplenishOpen = signal(false);
  isAuthOpen = signal(false);

  selectedRegister = signal<any>(null);
  formError = signal('');
  auditResult = signal<any>(null);

  newCashRegister: any = this.emptyFund();
  isEditOpen = signal(false);
  editCashRegister: any = {};
  banks = signal<any[]>([]);
  replenishRegister = signal<any>(null);
  authRegister = signal<any>(null);

  // ── Cuenta contable de la caja (Efectivo en Caja 101-108 y sus subcuentas) ──
  accountOptions = signal<any[]>([]);
  subaccounts = signal<any[]>([]);
  accountQuery = '';
  accountDrop = signal(false);

  private childrenOf(code: string): any[] {
    return this.subaccounts().filter(s => s.parentCode === code || s.code?.startsWith(`${code}-`));
  }

  /** Cuentas de Efectivo en Caja (101-108) postables o con subcuentas. */
  cashAccounts = computed(() =>
    this.accountOptions().filter(a => {
      if (a.code?.includes('-') || Number(a.level) >= 4) return false;
      const num = parseInt(a.code, 10);
      if (isNaN(num) || num < 101 || num > 108) return false;
      return a.allowsMovements || this.childrenOf(a.code).length > 0;
    }),
  );

  filteredCashAccounts(query: string): any[] {
    const q = (query || '').toLowerCase();
    const list = this.cashAccounts();
    return q ? list.filter(a => `${a.code} - ${a.name}`.toLowerCase().includes(q)) : list;
  }

  /** Subcuentas de la cuenta elegida, con su código completo `<cuenta>-<subcuenta>`. */
  cashSubOptions(parent: string): { value: string; label: string }[] {
    if (!parent) return [];
    return this.childrenOf(parent).map(s => ({
      value: s.code?.includes('-') ? s.code : `${parent}-${s.code}`,
      label: `${s.code} - ${s.name}`,
    }));
  }

  private accountLabel(code: string): string {
    const a = this.accountOptions().find(x => x.code === code);
    return a ? `${a.code} - ${a.name}` : code;
  }

  /** Cuenta y subcuenta para mostrar en la tabla. */
  accountingAccountLabel(value: string): string {
    if (!value) return '';
    const sub = this.subaccounts().find(s => s.code === value);
    if (!sub && !value.includes('-')) return this.accountLabel(value);
    const parent = sub?.parentCode || value.split('-')[0];
    return `${this.accountLabel(parent)} → ${sub ? `${sub.code} - ${sub.name}` : value}`;
  }

  selectCashAccount(target: any, code: string): void {
    target.account = code;
    target.subaccount = '';
    this.accountQuery = this.accountLabel(code);
    this.accountDrop.set(false);
  }

  /** Separa la cuenta guardada (cuenta o subcuenta completa) en los dos campos. */
  private splitAccount(value: string | null | undefined): { account: string; subaccount: string } {
    if (!value) return { account: '', subaccount: '' };
    const sub = this.subaccounts().find(s => s.code === value);
    if (sub || value.includes('-')) return { account: sub?.parentCode || value.split('-')[0], subaccount: value };
    return { account: value, subaccount: '' };
  }

  onAccountBlur(): void {
    setTimeout(() => this.accountDrop.set(false), 150);
  }
  openingBalance = 0;
  openReceipt: any = {};
  physicalBalance = 0;

  private refreshSub!: Subscription;
  private toastSub!: Subscription;

  currentPage = signal(1);
  pageSize = 10;

  pagedItems = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.items().slice(start, start + this.pageSize);
  });

  paginationConfig = computed<PaginationConfig>(() => ({
    currentPage: this.currentPage(),
    totalItems: this.items().length,
    totalPages: Math.ceil(this.items().length / this.pageSize),
    itemsPerPage: this.pageSize,
  }));

  onPageChange(page: number): void {
    this.currentPage.set(page);
  }

  ngOnInit(): void {
    this.loadData();
    this.accountingService.getAccounts({ activeOnly: 'true' }).subscribe({
      next: (accounts: any) => this.accountOptions.set(Array.isArray(accounts) ? accounts : []),
      error: () => {},
    });
    this.accountingService.getSubaccounts().subscribe({
      next: (subs: any) => this.subaccounts.set(Array.isArray(subs) ? subs : []),
      error: () => {},
    });
    this.financeService.getBanks().subscribe({
      next: (data: any) => this.banks.set(Array.isArray(data) ? data : []),
      error: () => {},
    });    
    this.refreshSub = this.notificationService.refresh$.subscribe(() => {
      this.loadData();
    });
    this.toastSub = this.notificationService.toasts$.subscribe(t => {
      this.toast.set(t);
      setTimeout(() => this.toast.set(null), 4000);
    });
  }

  ngOnDestroy(): void {
    this.refreshSub?.unsubscribe();
    this.toastSub?.unsubscribe();
  }

  loadData(): void {
    this.isLoading.set(true);
    this.hasError.set(false);
    Promise.all([
      this.financeService.getCashRegisters().toPromise(),
      this.financeService.getCashStats().toPromise(),
    ]).then(([registers, stats]) => {
      this.items.set(registers || []);
      this.stats.set(stats || {});
      this.currentPage.set(1);
      this.isLoading.set(false);
    }).catch(() => { this.hasError.set(true); this.isLoading.set(false); });
  }

  private emptyFund(): any {
    return {
      registerCode: '', registerName: '', currency: 'CUP', exchangeRate: 1, fondo: CashComponent.FUND_TYPE,
      account: '', subaccount: '',
      authorizedAmount: 0, bankAccountId: '', authorizationReference: '',
      openingDate: new Date().toISOString().split('T')[0],
        cashBalanceCup: 0, bookOpeningBalance: 0, bookBalance: 0,
      ...this.emptyReceiptFields(),
    };
  }
  private emptyReceiptFields() {
    return {
      bankDocumentNumber: '',
      deliveredBy: '',
      receivedBy: '',
      issueDate: new Date().toISOString().split('T')[0],
      description: '',
    };
  }

  replenishForm: any = {};
  authForm: any = {};

  /** Cuentas bancarias activas/no cerradas de la moneda indicada. */
  bankOptionsFor(currency: string): any[] {
    return this.banks().filter(
      (b) => b.status !== 'closed' && (b.currency || 'CUP') === (currency || 'CUP'),
    );
  }

  bankLabel(b: any): string {
    if (!b) return '';
    return `${b.bankName || ''} · ${b.accountNumber || ''} — ${b.accountName || ''}`.trim();
  }  

  /** En CUP la tasa es siempre 1. */
  onCurrencyChange(target: any): void {
    if (target.currency === 'CUP') target.exchangeRate = 1;
  }

  /** Errores comunes de alta y edición del fondo. */
  private fundError(f: any): string {
    if (!f.registerName?.trim()) return 'El nombre es obligatorio';
    if (!f.account) return 'Seleccione la cuenta contable del fondo';
    if (this.cashSubOptions(f.account).length && !f.subaccount) return 'Seleccione la subcuenta de la cuenta contable';
    if (f.currency === 'USD' && !(Number(f.exchangeRate) > 1)) return 'La tasa de cambio en USD debe ser mayor que 1';
    if (['cashBalanceCup', 'bookOpeningBalance', 'bookBalance'].some(k => f[k] !== undefined && Number(f[k]) < 0)) {
      return 'Los saldos no pueden ser negativos';
    }
    return '';
  }

  openCreate(): void {
    this.newCashRegister = this.emptyFund();
    this.accountQuery = '';
    this.formError.set('');
    this.isCreateOpen.set(true);
  }

  openEdit(cr: any): void {
    this.editCashRegister = {
      id: cr.id,
      registerCode: cr.registerCode,
      registerName: cr.registerName || '',
      currency: cr.currency || 'CUP',
      exchangeRate: Number(cr.exchangeRate) || 1,
      fondo: cr.fondo || CashComponent.FUND_TYPE,
      ...this.splitAccount(cr.accountingAccount),
      bookOpeningBalance: Number(cr.bookOpeningBalance) || 0,
      bookBalance: Number(cr.bookBalance) || 0,
    };
    this.accountQuery = this.editCashRegister.account ? this.accountLabel(this.editCashRegister.account) : '';
    this.formError.set('');
    this.isEditOpen.set(true);
  }

  closeEdit(): void {
    this.isEditOpen.set(false);
    this.formError.set('');
  }

  saveEdit(): void {
    const e = this.editCashRegister;
    const error = this.fundError(e);
    if (error) {
      this.formError.set(error);
      return;
    }
    this.formError.set('');
    this.financeService.updateCashRegister(e.id, {
      registerName: e.registerName,
      fondo: e.fondo,
      accountingAccount: e.subaccount || e.account,
      exchangeRate: Number(e.exchangeRate) || 1,
      bookOpeningBalance: Number(e.bookOpeningBalance) || 0,
      bookBalance: Number(e.bookBalance) || 0,
    }).subscribe({
      next: () => {
        this.closeEdit();
        this.loadData();
        this.showToast('Fondo actualizado', 'success');
      },
      error: (err: any) => this.formError.set(err?.error?.message || 'Error al actualizar el fondo'),
    });
  }

  closeCreate(): void {
    this.isCreateOpen.set(false);
    this.formError.set('');
  }

  saveCashRegister(): void {
    const f = this.newCashRegister;
    const error = !f.registerCode?.trim() ? 'El código es obligatorio' : !f.openingDate ? 'La fecha de apertura es obligatoria' : this.fundError(f);
    if (error) {
      this.formError.set(error);
      return;
    }
    // Autorización del fondo (Res. 494/2016): obligatoria para crear.
    if (!(Number(f.authorizedAmount) > 0)) {
      this.formError.set('Indique el importe autorizado del fondo');
      return;
    }
    if (!f.bankAccountId) {
      this.formError.set('Seleccione la cuenta bancaria que financia el fondo');
      return;
    }
    if (!f.authorizationReference?.trim()) {
      this.formError.set('Indique la referencia de la autorización del importe del fondo');
      return;
    }
    // Con saldo inicial se genera el recibo de apertura: exige sus datos.
    const opening = Number(f.cashBalanceCup) || 0;
    if (opening > 0) {
      const missing = [
        ['bankDocumentNumber', 'el número del documento bancario'],
        ['deliveredBy', 'quién entrega el efectivo'],
        ['receivedBy', 'quién recibe el efectivo'],
        ['issueDate', 'la fecha de emisión'],
        ['description', 'el comentario'],
      ].find(([k]) => !String(f[k] ?? '').trim());
      if (missing) {
        this.formError.set(`Con saldo inicial indique ${missing[1]}`);
        return;
      }
    }
    this.formError.set('');
    const { account, subaccount, ...fund } = f;
    this.financeService.createCashRegister({
      ...fund,
      accountingAccount: subaccount || account,
      exchangeRate: Number(f.exchangeRate) || 1,
      cashBalanceCup: opening,
      bookOpeningBalance: Number(f.bookOpeningBalance) || 0,
      bookBalance: Number(f.bookBalance) || 0,
    }).subscribe({
      next: () => {
        this.closeCreate();
        this.loadData();
        this.showToast('Fondo creado exitosamente', 'success');
      },
      error: (err: any) => this.formError.set(err?.error?.message || 'Error al crear el fondo'),
    });
  }  

  openOpenModal(register: any): void {
    this.selectedRegister.set(register);
    // Por defecto se reabre con el mismo saldo: no genera recibo.
    this.openingBalance = Number(register.currentBalance) || 0;
    this.openReceipt = this.emptyReceiptFields();
    this.formError.set('');
    this.isOpenModal.set(true);
  }

  closeOpenModal(): void {
    this.isOpenModal.set(false);
    this.selectedRegister.set(null);
    this.formError.set('');
    this.openReceipt = {};
  }

  confirmOpen(): void {
    const cr = this.selectedRegister()!;
    const delta = Math.round((Number(this.openingBalance) - Number(cr.currentBalance)) * 100) / 100;
    if (delta > 0.009) {
      // La diferencia se fondea con un recibo de fondo: exige sus datos.
      const missing = [
        ['bankDocumentNumber', 'el número del documento bancario'],
        ['deliveredBy', 'quién entrega el efectivo'],
        ['receivedBy', 'quién recibe el efectivo'],
        ['issueDate', 'la fecha de emisión'],
        ['description', 'el comentario'],
      ].find(([k]) => !String(this.openReceipt[k] ?? '').trim());
      if (missing) {
        this.formError.set(`Para aumentar el saldo indique ${missing[1]}`);
        return;
      }
      if (cr.currency === 'USD' && !(Number(cr.exchangeRate) > 1)) {
        this.formError.set('La caja es en USD: el recibo usa su tasa de cambio');
        return;
      }
    }
    this.financeService.openCashRegister(cr.id, {
      openingBalance: Number(this.openingBalance) || 0,
      exchangeRate: cr.currency === 'USD' ? Number(cr.exchangeRate) || 1 : undefined,
      ...(delta > 0.009 ? this.openReceipt : {}),
    }).subscribe({
      next: () => {
        this.closeOpenModal();
        this.loadData();
        this.showToast('Caja abierta exitosamente', 'success');
      },
      error: (err: any) => this.formError.set(err?.error?.message || 'Error al abrir caja'),
    });
  }

  openCloseModal(register: any): void {
    this.selectedRegister.set(register);
    this.formError.set('');
    this.isCloseModal.set(true);
  }

  closeCloseModal(): void {
    this.isCloseModal.set(false);
    this.selectedRegister.set(null);
    this.formError.set('');
  }

  confirmClose(): void {
    this.financeService.closeCashRegister(this.selectedRegister()!.id).subscribe({
      next: () => {
        this.closeCloseModal();
        this.loadData();
        this.showToast('Caja cerrada exitosamente', 'success');
      },
      error: (err: any) => this.formError.set(err?.error?.message || 'Error al cerrar caja'),
    });
  }

  openAuditModal(register: any): void {
    this.selectedRegister.set(register);
    this.physicalBalance = 0;
    this.auditResult.set(null);
    this.formError.set('');
    this.isAuditModal.set(true);
  }

  closeAuditModal(): void {
    this.isAuditModal.set(false);
    this.selectedRegister.set(null);
    this.auditResult.set(null);
    this.formError.set('');
  }

  confirmAudit(): void {
    this.financeService.performCashAudit(this.selectedRegister()!.id, this.physicalBalance).subscribe({
      next: (result) => {
        this.auditResult.set(result);
        this.loadData();
        if (result.difference === 0) {
          this.showToast('Arqueo correcto. No hay diferencias.', 'success');
        } else {
          this.showToast(`Diferencia detectada: ${result.difference > 0 ? '+' : ''}${this.formatCurrency(result.difference)}`, 'error');
        }
      },
      error: (err: any) => this.formError.set(err?.error?.message || 'Error al realizar arqueo'),
    });
  }

    /** Importe sugerido de reposición: autorizado − saldo. */
  replenishSuggested(cr: any): number {
    return Math.round((Number(cr?.authorizedAmount || 0) - Number(cr?.currentBalance || 0)) * 100) / 100;
  }

  openReplenish(cr: any): void {
    this.replenishRegister.set(cr);
    this.replenishForm = {
      amount: this.replenishSuggested(cr),
      confirmOverride: false,
      exchangeRate: Number(cr.exchangeRate) || 1,
      ...this.emptyReceiptFields(),
    };
    if (cr.responsibleName) {
      this.replenishForm.deliveredBy = cr.responsibleName;
      this.replenishForm.receivedBy = cr.responsibleName;
    }
    this.formError.set('');
    this.isReplenishOpen.set(true);
  }

  closeReplenish(): void {
    this.isReplenishOpen.set(false);
    this.replenishRegister.set(null);
    this.formError.set('');
  }

  /** La reposición exige confirmación si el monto difiere del sugerido. */
  replenishNeedsConfirm(): boolean {
    const cr = this.replenishRegister();
    if (!cr) return false;
    return Math.abs(Number(this.replenishForm.amount) - this.replenishSuggested(cr)) > 0.009;
  }

  confirmReplenish(): void {
    const cr = this.replenishRegister();
    if (!cr) return;
    if (!(Number(this.replenishForm.amount) > 0)) {
      this.formError.set('Indique el importe del recibo');
      return;
    }
    const missing = [
      ['bankDocumentNumber', 'el número del documento bancario'],
      ['deliveredBy', 'quién entrega el efectivo'],
      ['receivedBy', 'quién recibe el efectivo'],
      ['description', 'el comentario'],
    ].find(([k]) => !String(this.replenishForm[k] ?? '').trim());
    if (missing) {
      this.formError.set(`Indique ${missing[1]}`);
      return;
    }
    if (this.replenishNeedsConfirm() && !this.replenishForm.confirmOverride) {
      this.formError.set('El importe difiere del sugerido por reposición: confirme el importe manual');
      return;
    }
    this.financeService.replenishCashFund(cr.id, {
      amount: Number(this.replenishForm.amount),
      confirmOverride: this.replenishNeedsConfirm() ? true : undefined,
      exchangeRate: cr.currency === 'USD' ? Number(this.replenishForm.exchangeRate) : undefined,
      ...this.replenishForm,
    }).subscribe({
      next: () => {
        this.closeReplenish();
        this.loadData();
        this.showToast('Fondo repuesto', 'success');
      },
      error: (err: any) => this.formError.set(err?.error?.message || 'Error al reponer el fondo'),
    });
  }

  openAuth(cr: any): void {
    this.authRegister.set(cr);
    this.authForm = {
      authorizedAmount: Number(cr.authorizedAmount) || 0,
      bankAccountId: cr.bankAccountId || '',
      authorizationReference: cr.authorizationReference || '',
      reason: '',
      confirmDecrease: false,
    };
    this.formError.set('');
    this.isAuthOpen.set(true);
  }

  closeAuth(): void {
    this.isAuthOpen.set(false);
    this.authRegister.set(null);
    this.formError.set('');
  }

  /** El nuevo autorizado queda por debajo del saldo: exige confirmación. */
  authNeedsConfirm(): boolean {
    const cr = this.authRegister();
    return !!cr && Number(this.authForm.authorizedAmount) < Number(cr.currentBalance) - 0.009;
  }

  saveAuth(): void {
    const cr = this.authRegister();
    if (!cr) return;
    if (!(Number(this.authForm.authorizedAmount) > 0)) {
      this.formError.set('El importe autorizado debe ser mayor que cero');
      return;
    }
    if (!this.authForm.authorizationReference?.trim()) {
      this.formError.set('Indique la referencia de la autorización');
      return;
    }
    if (this.authNeedsConfirm() && !this.authForm.confirmDecrease) {
      this.formError.set('El nuevo importe es menor que el saldo: confirme la devolución del exceso al banco');
      return;
    }
    this.financeService.updateCashFundAuthorization(cr.id, {
      authorizedAmount: Number(this.authForm.authorizedAmount),
      bankAccountId: this.authForm.bankAccountId || undefined,
      authorizationReference: this.authForm.authorizationReference,
      reason: this.authForm.reason || undefined,
      confirmDecrease: this.authNeedsConfirm() ? true : undefined,
    }).subscribe({
      next: () => {
        this.closeAuth();
        this.loadData();
        this.showToast('Autorización del fondo actualizada', 'success');
      },
      error: (err: any) => this.formError.set(err?.error?.message || 'Error al actualizar la autorización'),
    });
  }

  private showToast(message: string, type: 'success' | 'error' | 'info'): void {
    this.toast.set({ message, type });
    setTimeout(() => this.toast.set(null), 4000);
  }

  getStatusClass(status: string): string {
    const map: Record<string, string> = {
      open: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
      closed: 'bg-slate-100 text-slate-800 dark:bg-slate-900/30 dark:text-slate-400',
      suspended: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
    };
    return map[status] || 'bg-slate-100 text-slate-800';
  }

  getStatusLabel(status: string): string {
    const map: Record<string, string> = { open: 'Abierta', closed: 'Cerrada', suspended: 'Suspendida' };
    return map[status] || status;
  }

  formatCurrency(value: number | undefined): string {
    if (!value) return '$0.00';
    return new Intl.NumberFormat('es-CU', { style: 'currency', currency: 'CUP' }).format(value);
  }
}
