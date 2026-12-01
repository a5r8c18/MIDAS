import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { FinanceService } from '../../../core/services/finance.service';
import { SuppliersService } from '../../../core/services/suppliers.service';
import { HrService, Employee } from '../../../core/services/hr.service';
import { NotificationService } from '../../../core/services/notification.service';
import {
  CostCenter,
  Subelement,
} from '../../../core/services/accounting.service';
import { AccountingService } from '../../../core/services/accounting.service';
import { PaginationComponent, PaginationConfig } from '../../../shared/components/pagination/pagination.component';
import { ModalComponent } from '../../../shared/components/modal/modal.component';
import { SupplierQuickCreateComponent } from '../../../shared/components/quick-create/supplier-quick-create.component';

@Component({
  selector: 'app-payables',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginationComponent, ModalComponent, SupplierQuickCreateComponent],
  templateUrl: './payables.component.html',
})
export class PayablesComponent implements OnInit, OnDestroy {
  private financeService = inject(FinanceService);
  private notificationService = inject(NotificationService);
  private accountingService = inject(AccountingService);
  private route = inject(ActivatedRoute);
  private hrService = inject(HrService);
  private suppliersService = inject(SuppliersService);

  items = signal<any[]>([]);
  stats = signal<any>(null);
  totalPaid = computed(() => this.items().reduce((sum, ap) => sum + Number(ap.paidAmount || 0), 0));
  isLoading = signal(false);
  hasError = signal(false);
  toast = signal<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  searchTerm = signal('');
  statusFilter = signal('');
  agingFilter = signal('');
  currentPage = signal(1);
  pageSize = 20;

  isCreateOpen = signal(false);
  isEditOpen = signal(false);
  isPaymentOpen = signal(false);
  isViewOpen = signal(false);
  selectedPayable = signal<any>(null);
  viewPayable = signal<any>(null);
  formError = signal('');

    newPayable: any = {
    supplierName: '', supplierId: '', originalAmount: 0, dueDate: '', description: '',
    // Tipo de tercero: proveedor o trabajador
    thirdPartyType: 'supplier',
    // Cuenta por pagar (405): se acredita al reconocer la CxP
    accountCode: '405',
    counterpartSubaccount: '',
    // Cuenta de contrapartida (gasto, inventario, 699…): se debita al reconocer la CxP.
    counterpartAccount: '',
    // Solo aplican si la cuenta de contrapartida es de gasto.
    subelement: '',
    costCenterId: '',
  };
  editPayable: any = {};
    // ── Toggle proveedor/trabajador ──
  thirdPartyType = signal<'supplier' | 'worker'>('supplier');
  /** Cuenta por pagar: 405 para proveedores, 565 para trabajadores. */
  payableParent = computed(() => (this.thirdPartyType() === 'worker' ? '565' : '405'));
  workers = signal<Employee[]>([]);
  workerQuery = '';
  workerDrop = signal(false);
  paymentData: any = {};
  bankAccounts = signal<any[]>([]);
  suppliers = signal<any[]>([]);

  // ── Cuenta por pagar (405/410/406) ──
  accountOptions = signal<any[]>([]);
  subaccounts = signal<any[]>([]);
  counterpartAccountQuery = '';
  counterpartAccountDrop = signal(false);
  counterpartAccountCode = signal<string>('');
  counterpartSubaccount = signal<string>('');

  // ── Cuenta de contrapartida (origen del gasto) ──
  counterpartOriginQuery = '';
  counterpartOriginDrop = signal(false);
  counterpartOriginCode = signal<string>('');

  // ── Subelemento y centro de costo (solo si la contrapartida es de gasto) ──
  subelements = signal<Subelement[]>([]);
  costCenters = signal<CostCenter[]>([]);

  private refreshSub!: Subscription;
  private toastSub!: Subscription;

  /**
   * Cuentas del plan que se pueden usar para los selectores: se excluyen las
   * subcuentas (que se ofrecen aparte) y las agrupadoras sin hijos.
   */
  counterpartAccounts = computed(() =>
    this.accountOptions().filter((a) => {
      if (a.code?.includes('-') || Number(a.level) >= 4) return false;
      const children = this.subaccounts().filter(
        (s) => s.parentCode === a.code || s.code?.startsWith(`${a.code}-`),
      );
      return a.allowsMovements || children.length > 0;
    }),
  );

  filteredItems = computed(() => {
    let list = this.items();
    const term = this.searchTerm().toLowerCase();
    if (term) {
      list = list.filter(ap =>
        ap.supplierName?.toLowerCase().includes(term) ||
        ap.apNumber?.toLowerCase().includes(term) ||
        ap.supplierId?.toLowerCase().includes(term)
      );
    }
    const status = this.statusFilter();
    if (status) list = list.filter(ap => ap.status === status);
    const aging = this.agingFilter();
    if (aging) list = list.filter(ap => ap.agingCategory === aging);
    return list;
  });

  pagedItems = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.filteredItems().slice(start, start + this.pageSize);
  });

  paginationConfig = computed<PaginationConfig>(() => ({
    currentPage: this.currentPage(),
    totalItems: this.filteredItems().length,
    pageSize: this.pageSize,
    totalPages: Math.ceil(this.filteredItems().length / this.pageSize),
    itemsPerPage: this.pageSize,
  }));

  ngOnInit(): void {
    const openId = this.route.snapshot.queryParamMap.get('open');
    if (openId) this.openView({ id: openId });
    this.loadData();
    this.loadStats();
    this.loadBankAccounts();
    this.suppliersService.getAll().subscribe({
      next: (data: any) => this.suppliers.set(Array.isArray(data) ? data : (data?.data ?? data?.items ?? [])),
      error: () => {},
    });
    this.accountingService.getAccounts({ activeOnly: 'true' }).subscribe({
      next: (accounts) => this.accountOptions.set(Array.isArray(accounts) ? accounts : []),
      error: () => {},
    });
    this.accountingService.getSubaccounts().subscribe({
      next: (subs) => this.subaccounts.set(Array.isArray(subs) ? subs : []),
      error: () => {},
    });
        this.hrService.getEmployees({ status: 'active' }).subscribe({
      next: (data) => this.workers.set(Array.isArray(data) ? data : []),
      error: () => {},
    });
    this.accountingService.getSubelements({ activeOnly: true }).subscribe({
      next: (subs) => this.subelements.set(Array.isArray(subs) ? subs : []),
      error: () => {},
    });
    this.accountingService.getCostCenters({ activeOnly: 'true' }).subscribe({
      next: (ccs) => this.costCenters.set(Array.isArray(ccs) ? ccs : []),
      error: () => {},
    });
    this.refreshSub = this.notificationService.refresh$.subscribe(() => {
      this.loadData();
      this.loadStats();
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
    this.financeService.getPayables().subscribe({
      next: (data: any) => {
        this.items.set(Array.isArray(data) ? data : (data?.data ?? data?.items ?? []));
        this.currentPage.set(1);
        this.isLoading.set(false);
      },
      error: () => { this.hasError.set(true); this.isLoading.set(false); },
    });
  }

  loadStats(): void {
    this.financeService.getPayableStats().subscribe({
      next: (s: any) => this.stats.set(s),
      error: () => {},
    });
  }

  loadBankAccounts(): void {
    this.financeService.getBanks().subscribe({
      next: (data: any) => {
        this.bankAccounts.set(Array.isArray(data) ? data : (data?.data ?? data?.items ?? []));
      },
      error: () => {},
    });
  }

  onSearch(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value);
    this.currentPage.set(1);
  }

  onFilterChange(): void {
    this.currentPage.set(1);
  }

  onPageChange(page: number): void {
    this.currentPage.set(page);
  }

  // ── Cuenta por pagar + cuenta de contrapartida (selectores) ──

  filteredCounterpartAccounts(query: string): any[] {
    const q = (query || '').toLowerCase();
    const list = this.counterpartAccounts();
    return q ? list.filter(a => `${a.code} - ${a.name}`.toLowerCase().includes(q)) : list;
  }

  counterpartSubOptions(parentCode: string): { value: string; label: string }[] {
    if (!parentCode) return [];
    return this.subaccounts()
      .filter(s => s.parentCode === parentCode || s.code?.startsWith(`${parentCode}-`))
      .map(s => ({
        value: s.code?.includes('-') ? s.code : `${parentCode}-${s.code}`,
        label: `${s.code} - ${s.name}`,
      }));
  }

  /** CxP manual (con tipo de tercero) sin pagos aplicados: candidata a anular. */
  canAnnul(ap: any): boolean {
    return !!ap.thirdPartyType && Number(ap.paidAmount || 0) <= 0;
  }


    /** Al cambiar proveedor/trabajador se reinicia la cuenta por pagar y su subcuenta. */
    onThirdPartyTypeChange(type: 'supplier' | 'worker'): void {
    this.thirdPartyType.set(type);
    this.counterpartAccountCode.set(this.payableParent());
    this.counterpartSubaccount.set('');
    const a = this.accountOptions().find(x => x.code === this.payableParent());
    this.counterpartAccountQuery = a ? `${a.code} - ${a.name}` : this.payableParent();
  }
 
  selectPayableAccount(code: string): void {
    // Solo permitir la cuenta por pagar del tipo de tercero (405/565)
    if (code !== this.payableParent()) return;
    this.counterpartAccountCode.set(code);
    this.counterpartSubaccount.set('');
    const a = this.accountOptions().find(x => x.code === code);
    this.counterpartAccountQuery = a ? `${a.code} - ${a.name}` : code;
    this.counterpartAccountDrop.set(false);
  }

  onCounterpartAccountBlur(): void {
    setTimeout(() => this.counterpartAccountDrop.set(false), 150);
  }

  /** Cuenta de contrapartida (origen del gasto) — se debita al reconocer. */
  selectCounterpartOrigin(code: string): void {
    this.counterpartOriginCode.set(code);
    const a = this.counterpartAccounts().find(x => x.code === code);
    this.counterpartOriginQuery = a ? `${a.code} - ${a.name}` : code;
    this.counterpartOriginDrop.set(false);
    // Al cambiar la cuenta, limpiar subelemento y CC si la nueva no es gasto.
    if (!this.isOriginAccountExpense()) {
      this.newPayable.subelement = '';
      this.newPayable.costCenterId = '';
    }
  }

  onCounterpartOriginBlur(): void {
    setTimeout(() => this.counterpartOriginDrop.set(false), 150);
  }

  /** ¿La cuenta de contrapartida elegida es de gasto? (Para mostrar los campos condicionales.) */
  isOriginAccountExpense(): boolean {
    const code = this.counterpartOriginCode();
    if (!code) return false;
    const acc = this.accountOptions().find(a => a.code === code)
      || this.accountOptions().find(a => a.parentCode === code)
      || null;
    return acc?.type === 'expense';
  }

  /** Subelementos del clasificador (solo activos). */
  filteredSubelements(): Subelement[] {
    return this.subelements().filter(s => s.isActive !== false);
  }

  /** Etiqueta del subelemento en el `<select>`: `50100 — Salarios`. */
  subelementLabel(s: Subelement): string {
    return `${s.code} — ${s.name}`;
  }

    openCreate(): void {
    this.newPayable = {
      supplierName: '', supplierId: '', originalAmount: 0, dueDate: '', description: '',
      thirdPartyType: 'supplier',
      accountCode: '405',
      counterpartSubaccount: '',
      counterpartAccount: '',
      subelement: '',
      costCenterId: '',
    };
    this.supplierQuery = '';
    this.workerQuery = '';
    this.thirdPartyType.set('supplier');
    this.counterpartAccountQuery = '';
    this.counterpartAccountCode.set('405');
    this.counterpartSubaccount.set('');
    this.counterpartOriginQuery = '';
    this.counterpartOriginCode.set('');
    this.formError.set('');
    this.isCreateOpen.set(true);
  }
  closeCreate(): void {
    this.isCreateOpen.set(false);
    this.formError.set('');
  }

  // ── Buscador de proveedores con alta rápida ──
  supplierQuery = '';
  supplierDrop = signal(false);
  isSupplierCreateOpen = signal(false);

  supplierLabel(s: any): string {
    return s?.businessName || s?.tradeName || s?.name || '';
  }

  filteredSuppliers(query: string): any[] {
    const q = (query || '').toLowerCase();
    const list = this.suppliers();
    return q
      ? list.filter((s) =>
          [this.supplierLabel(s), s.tradeName, s.supplierCode, s.code, s.nit].some((v) => v?.toLowerCase().includes(q)),
        )
      : list;
  }

  supplierExists(query: string): boolean {
    const q = (query || '').trim().toLowerCase();
    return this.suppliers().some((s) => this.supplierLabel(s).toLowerCase() === q);
  }

  /** Al escribir se pierde la selección: el proveedor debe elegirse de la lista. */
  onSupplierInput(value: string): void {
    this.supplierQuery = value;
    this.newPayable.supplierId = '';
    this.newPayable.supplierName = '';
    this.newPayable.supplierNit = '';
    this.supplierDrop.set(true);
  }

  selectSupplier(s: any): void {
    this.newPayable.supplierId = s.id;
    this.newPayable.supplierName = this.supplierLabel(s);
    this.newPayable.supplierNit = s.nit || '';
    this.newPayable.supplierPhone = s.contactPhone || undefined;
    this.newPayable.supplierEmail = s.contactEmail || undefined;
    this.newPayable.supplierAddress = s.address || undefined;
    this.supplierQuery = this.supplierLabel(s);
    this.supplierDrop.set(false);
  }

  // ── Buscador de trabajadores ──
  filteredWorkers(query: string): Employee[] {
    const q = (query || '').toLowerCase();
    const list = this.workers();
    return q
      ? list.filter(
          (w) =>
            `${w.firstName} ${w.lastName}`.toLowerCase().includes(q) ||
            w.employeeCode?.toLowerCase().includes(q) ||
            w.documentId?.toLowerCase().includes(q),
        )
      : list;
  }

  onWorkerInput(value: string): void {
    this.workerQuery = value;
    this.newPayable.supplierId = '';
    this.newPayable.supplierName = '';
    this.newPayable.supplierNit = '';
    this.workerDrop.set(true);
  }

  selectWorker(w: Employee): void {
    this.newPayable.supplierId = w.employeeCode;
    this.newPayable.supplierName = `${w.firstName} ${w.lastName}`.trim();
    this.newPayable.supplierNit = w.documentId || '';
    this.newPayable.supplierPhone = w.phone || undefined;
    this.newPayable.supplierEmail = w.email || undefined;
    this.workerQuery = this.newPayable.supplierName;
    this.workerDrop.set(false);
  }

  onWorkerBlur(): void {
    setTimeout(() => this.workerDrop.set(false), 150);
  }

  onSupplierBlur(): void {
    setTimeout(() => this.supplierDrop.set(false), 150);
  }

    annulPayable(ap: any): void {
    if (!confirm(`¿Anular la CxP ${ap.apNumber}? Se cancelará su comprobante contable y el movimiento bancario si existe.`)) return;
    this.financeService.annulPayable(ap.id).subscribe({
      next: () => { this.showToast('Cuenta por pagar anulada', 'success'); this.loadData(); },
      error: (e) => this.showToast(e?.error?.message || 'Error al anular', 'error'),
    });
  }
 
  restorePayableAnnulment(ap: any): void {
    if (!confirm(`¿Deshacer la anulación de la CxP ${ap.apNumber}?`)) return;
    this.financeService.restorePayableAnnulment(ap.id).subscribe({
      next: () => { this.showToast('Anulación deshecha', 'success'); this.loadData(); },
      error: (e) => this.showToast(e?.error?.message || 'Error al restaurar', 'error'),
    });
  }

  createSupplierInline(): void {
    this.supplierDrop.set(false);
    this.isSupplierCreateOpen.set(true);
  }

  onSupplierCreated(s: any): void {
    this.suppliers.set([...this.suppliers(), s]);
    this.selectSupplier(s);
    this.isSupplierCreateOpen.set(false);
    this.showToast(`Proveedor "${this.supplierLabel(s)}" creado`, 'success');
  }

  

    savePayable(): void {
    // Validar según tipo de tercero
    const isWorker = this.thirdPartyType() === 'worker';
    if (!this.newPayable.supplierName?.trim() || !this.newPayable.originalAmount || !this.newPayable.dueDate) {
      this.formError.set(
        isWorker 
          ? 'Trabajador, monto y fecha de vencimiento son obligatorios'
          : 'Proveedor, monto y fecha de vencimiento son obligatorios'
      );
      return;
    }

    // 1. Cuenta por pagar (405)
    // 1. Cuenta por pagar (405 proveedor / 565 trabajador)
    const payableParent = this.payableParent();
    const payableCode = this.counterpartAccountCode();
    if (!payableCode || payableCode !== payableParent) {
      this.formError.set(`La cuenta por pagar debe ser ${payableParent}`);
      return;
    }
    const payableSub = this.counterpartSubaccount();
    if (this.counterpartSubOptions(payableParent).length && !payableSub) {
      this.formError.set(`Seleccione la subcuenta de la ${payableParent}`);
      return;
    }

    // 2. Cuenta de contrapartida (origen del gasto/activo)
    const counterpartCode = this.counterpartOriginCode();
    if (!counterpartCode) {
      this.formError.set('Seleccione la cuenta de contrapartida (origen del gasto)');
      return;
    }

    // 3. Si la contrapartida es de gasto, exigir subelemento y CC.
    if (this.isOriginAccountExpense()) {
      if (!this.newPayable.subelement) {
        this.formError.set('Seleccione el subelemento de gasto');
        return;
      }
      if (this.costCenters().length > 0 && !this.newPayable.costCenterId) {
        this.formError.set('Seleccione el centro de costo');
        return;
      }
    } else {
      // En cuentas no-gasto se limpian por seguridad.
      this.newPayable.subelement = '';
      this.newPayable.costCenterId = '';
    }

    this.newPayable.accountCode = payableSub || payableCode;
    this.newPayable.counterpartAccount = counterpartCode;
    this.newPayable.thirdPartyType = this.thirdPartyType();

    this.formError.set('');
    this.financeService.createPayable(this.newPayable).subscribe({
      next: () => {
        this.closeCreate();
        this.loadData();
        this.loadStats();
        this.showToast('Cuenta por pagar creada exitosamente', 'success');
      },
      error: (err: any) => this.formError.set(err?.error?.message || 'Error al crear cuenta por pagar'),
    });
  }
  
  openView(payable: any): void {
    this.viewPayable.set(null);
    this.isViewOpen.set(true);
    this.financeService.getPayable(payable.id).subscribe({
      next: (data: any) => this.viewPayable.set(data),
      error: () => {
        this.isViewOpen.set(false);
        this.showToast('Error al cargar el detalle de la cuenta por pagar', 'error');
      },
    });
  }

  closeView(): void {
    this.isViewOpen.set(false);
    this.viewPayable.set(null);
  }

  openEdit(payable: any): void {
    this.selectedPayable.set(payable);
    this.editPayable = { ...payable };
    this.formError.set('');
    this.isEditOpen.set(true);
  }

  closeEdit(): void {
    this.isEditOpen.set(false);
    this.selectedPayable.set(null);
    this.formError.set('');
  }

  updatePayable(): void {
    if (!this.editPayable.supplierName?.trim()) {
      this.formError.set('Proveedor es obligatorio');
      return;
    }
    this.formError.set('');
    this.financeService.updatePayable(this.selectedPayable()!.id, this.editPayable).subscribe({
      next: () => {
        this.closeEdit();
        this.loadData();
        this.showToast('Cuenta por pagar actualizada exitosamente', 'success');
      },
      error: (err: any) => this.formError.set(err?.error?.message || 'Error al actualizar cuenta por pagar'),
    });
  }

  openPaymentModal(payable: any): void {
    this.selectedPayable.set(payable);
    this.paymentData = {
      amount: payable.balanceAmount,
      paymentMethod: 'bank_transfer',
      bankAccountId: '',
      paymentDate: new Date().toISOString().split('T')[0],
      description: `Liquidación ${payable.apNumber} - ${payable.supplierName}`,
    };
    this.formError.set('');
    this.isPaymentOpen.set(true);
  }

  closePaymentModal(): void {
    this.isPaymentOpen.set(false);
    this.selectedPayable.set(null);
    this.formError.set('');
  }

  processPayment(): void {
    const ap = this.selectedPayable();
    if (!ap) return;
    const data = this.paymentData;
    if (!data.amount || Number(data.amount) <= 0) {
      this.formError.set('El monto a pagar debe ser mayor que cero');
      return;
    }
    if ((data.paymentMethod === 'bank_transfer' || data.paymentMethod === 'check' ||
         data.paymentMethod === 'credit_card' || data.paymentMethod === 'debit_card') && !data.bankAccountId) {
      this.formError.set('Seleccione una cuenta bancaria para este método de pago');
      return;
    }
    this.formError.set('');
    this.financeService.createPayment({
      paymentType: 'payable',
      accountPayableId: ap.id,
      amount: Number(data.amount),
      paymentMethod: data.paymentMethod,
      bankAccountId: data.bankAccountId || null,
      paymentDate: data.paymentDate,
      description: data.description,
      counterpartyName: ap.supplierName,
      performedBy: 'Usuario',
    }).subscribe({
      next: () => {
        this.closePaymentModal();
        this.loadData();
        this.loadStats();
        this.showToast('Cuenta por pagar liquidada exitosamente', 'success');
      },
      error: (err: any) => this.formError.set(err?.error?.message || 'Error al liquidar cuenta por pagar'),
    });
  }

  private showToast(message: string, type: 'success' | 'error' | 'info'): void {
    this.toast.set({ message, type });
    setTimeout(() => this.toast.set(null), 4000);
  }

  getStatusClass(status: string): string {
    const map: Record<string, string> = {
      pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400',
      partial: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400',
      paid: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
      cancelled: 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300',
      overdue: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
    };
    return map[status] || 'bg-slate-100 text-slate-800';
  }

  getStatusLabel(status: string): string {
    const map: Record<string, string> = { pending: 'Pendiente', partial: 'Parcial', paid: 'Pagada', overdue: 'Vencida', cancelled: 'Anulada' };
    return map[status] || status;
  }

  formatCurrency(value: number | undefined): string {
    if (!value) return '$0.00';
    return new Intl.NumberFormat('es-CU', { style: 'currency', currency: 'CUP' }).format(value);
  }

  formatDate(date: string | undefined): string {
    if (!date) return '-';
    return new Date(date).toLocaleDateString('es-CU');
  }
}
