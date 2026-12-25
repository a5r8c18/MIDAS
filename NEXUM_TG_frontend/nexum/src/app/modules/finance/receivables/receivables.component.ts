import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { FinanceService } from '../../../core/services/finance.service';
import { NotificationService } from '../../../core/services/notification.service';
import { PaginationComponent, PaginationConfig } from '../../../shared/components/pagination/pagination.component';
import { ModalComponent } from '../../../shared/components/modal/modal.component';
import { CustomerQuickCreateComponent } from '../../../shared/components/quick-create/customer-quick-create.component';
import { AccountingService } from '../../../core/services/accounting.service';
import { HrService, Employee } from '../../../core/services/hr.service';
import { ExchangeRatesService } from '../../../core/services/exchange-rates.service';

@Component({
  selector: 'app-receivables',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginationComponent, ModalComponent,
            CustomerQuickCreateComponent],
  templateUrl: './receivables.component.html',
})
export class ReceivablesComponent implements OnInit, OnDestroy {
   private financeService = inject(FinanceService);
  private notificationService = inject(NotificationService);
  private hrService = inject(HrService);
  private accountingService = inject(AccountingService);
  private exchangeRatesService = inject(ExchangeRatesService);  
  private route = inject(ActivatedRoute);

  items = signal<any[]>([]);
  stats = signal<any>(null);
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
  selectedReceivable = signal<any>(null);
  viewReceivable = signal<any>(null);
  formError = signal('');

    newReceivable: any = { 
    customerName: '', customerId: '', originalAmount: 0, dueDate: '', description: '',
    receivableSubaccount: ''
  };
  usdRate = signal<number | null>(null);  
  editReceivable: any = {};
  paymentData: any = {};
  bankAccounts = signal<any[]>([]);
  customers = signal<any[]>([]);

    // ── CxC manual: cliente/trabajador + cuenta de contrapartida (cuenta + subcuenta) ──
  thirdPartyType = signal<'customer' | 'worker'>('customer');
  workers = signal<Employee[]>([]);
  workerQuery = '';
  workerDrop = signal(false);

  accountOptions = signal<any[]>([]);
  subaccounts = signal<any[]>([]);
  counterpartAccountQuery = '';
  receivableSubaccount = signal<string>('');
  counterpartAccountDrop = signal(false);
  counterpartAccountCode = signal<string>('');   // código de la cuenta (agrupadora o postable)
  counterpartSubaccount = signal<string>('');    // código de la subcuenta elegida (si la hay)

  /** Solo cuentas del plan que pueden usarse como contrapartida (postables o con subcuentas). */
  counterpartAccounts = computed(() =>
    this.accountOptions().filter(a => {
      if (a.code?.includes('-') || Number(a.level) >= 4) return false;
      const children = this.subaccounts().filter(
        s => s.parentCode === a.code || s.code?.startsWith(`${a.code}-`),
      );
      return a.allowsMovements || children.length > 0;
    }),
  );

  // AGREGAR:
  /** Cuenta padre de la CxC: 135 para clientes, 334 para trabajadores. */
  receivableParent = computed(() =>
    this.thirdPartyType() === 'worker' ? '334' : '135',
  );

onThirdPartyTypeChange(type: 'customer' | 'worker'): void {
    this.thirdPartyType.set(type);
    this.receivableSubaccount.set('');
  }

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

  selectCounterpartAccount(code: string): void {
    this.counterpartAccountCode.set(code);
    this.counterpartSubaccount.set('');
    const a = this.counterpartAccounts().find(x => x.code === code);
    this.counterpartAccountQuery = a ? `${a.code} - ${a.name}` : code;
    this.counterpartAccountDrop.set(false);
  }

  onCounterpartAccountBlur(): void {
    setTimeout(() => this.counterpartAccountDrop.set(false), 150);
  }

  private refreshSub!: Subscription;
  private toastSub!: Subscription;

  filteredItems = computed(() => {
    let list = this.items();
    const term = this.searchTerm().toLowerCase();
    if (term) {
      list = list.filter(ar =>
        ar.customerName?.toLowerCase().includes(term) ||
        ar.arNumber?.toLowerCase().includes(term) ||
        ar.customerId?.toLowerCase().includes(term)
      );
    }
    const status = this.statusFilter();
    if (status) list = list.filter(ar => ar.status === status);
    const aging = this.agingFilter();
    if (aging) list = list.filter(ar => ar.agingCategory === aging);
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
        this.financeService.getCustomers().subscribe({
      next: (data: any) => this.customers.set(Array.isArray(data) ? data : (data?.data ?? [])),
      error: () => {},
    });
        this.hrService.getEmployees({ status: 'active' }).subscribe({
      next: (data) => this.workers.set(Array.isArray(data) ? data : []),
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
    this.financeService.getReceivables().subscribe({
      next: (data: any) => {
        this.items.set(Array.isArray(data) ? data : (data?.data ?? data?.items ?? []));
        this.currentPage.set(1);
        this.isLoading.set(false);
      },
      error: () => { this.hasError.set(true); this.isLoading.set(false); },
    });
  }

  loadStats(): void {
    this.financeService.getReceivableStats().subscribe({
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

         openCreate(): void {
    this.newReceivable = {
      customerName: '', customerId: '', originalAmount: 0, dueDate: '', description: '',
      thirdPartyType: 'customer', counterpartAccount: '', currency: 'CUP', exchangeRate: 1, counterpartSubaccount: '', receivableSubaccount: '',
    };
    this.customerQuery = '';
    this.workerQuery = '';
    this.thirdPartyType.set('customer');
    this.counterpartAccountQuery = '';
    this.counterpartAccountCode.set('');
    this.counterpartSubaccount.set('');
    this.receivableSubaccount.set('');
    this.formError.set('');
    this.isCreateOpen.set(true);
    this.usdRate.set(null);
  }

  closeCreate(): void {
    this.isCreateOpen.set(false);
    this.formError.set('');
  }

  // ── Buscador de clientes con alta rápida ──
  customerQuery = '';
  customerDrop = signal(false);
  isCustomerCreateOpen = signal(false);

  filteredCustomers(query: string): any[] {
    const q = (query || '').toLowerCase();
    const list = this.customers();
    return q
      ? list.filter((c) => [c.name, c.code, c.taxId].some((v) => v?.toLowerCase().includes(q)))
      : list;
  }

  customerExists(query: string): boolean {
    const q = (query || '').trim().toLowerCase();
    return this.customers().some((c) => c.name?.toLowerCase() === q);
  }

  /** Al escribir se pierde la selección: el cliente debe elegirse de la lista. */
  onCustomerInput(value: string): void {
    this.customerQuery = value;
    this.newReceivable.customerId = '';
    this.newReceivable.customerName = '';
    this.newReceivable.customerNit = '';
    this.customerDrop.set(true);
  }

   onCurrencyChange(): void {
    if (this.newReceivable.currency === 'USD') {
      this.exchangeRatesService.getUsdRates().subscribe({
        next: (r) => {
          this.usdRate.set(r.segmentoIII);
          if (r.segmentoIII && !(Number(this.newReceivable.exchangeRate) > 1)) {
            this.newReceivable.exchangeRate = r.segmentoIII;
          }
        },
        error: () => this.showToast('No se pudo obtener la tasa del BCC', 'error'),
      });
    } else {
      this.newReceivable.exchangeRate = 1;
      this.usdRate.set(null);
    }
  } 

  selectCustomer(c: any): void {
    this.newReceivable.customerId = c.code;
    this.newReceivable.customerName = c.name;
    this.newReceivable.customerNit = c.taxId || undefined;
    this.newReceivable.customerPhone = c.phone || undefined;
    this.newReceivable.customerEmail = c.email || undefined;
    this.newReceivable.customerAddress = c.address || undefined;
    this.customerQuery = c.name;
    this.customerDrop.set(false);
  }

  onCustomerBlur(): void {
    setTimeout(() => this.customerDrop.set(false), 150);
  }

  createCustomerInline(): void {
    this.customerDrop.set(false);
    this.isCustomerCreateOpen.set(true);
  }

  annulReceivable(ar: any): void {
    if (!confirm(`¿Anular la CxC ${ar.arNumber}? Se cancelará su comprobante contable y el movimiento bancario si existe.`)) return;
    this.financeService.annulReceivable(ar.id).subscribe({
      next: () => { this.showToast('Cuenta por cobrar anulada', 'success'); this.loadData(); },
      error: (e) => this.showToast(e?.error?.message || 'Error al anular', 'error'),
    });
  }
 
  restoreReceivableAnnulment(ar: any): void {
    if (!confirm(`¿Deshacer la anulación de la CxC ${ar.arNumber}?`)) return;
    this.financeService.restoreReceivableAnnulment(ar.id).subscribe({
      next: () => { this.showToast('Anulación deshecha', 'success'); this.loadData(); },
      error: (e) => this.showToast(e?.error?.message || 'Error al restaurar', 'error'),
    });
  }


  onCustomerCreated(c: any): void {
    this.customers.set([...this.customers(), c]);
    this.selectCustomer(c);
    this.isCustomerCreateOpen.set(false);
    this.showToast(`Cliente "${c.name}" creado`, 'success');
  }

            saveReceivable(): void {
    const ar = this.newReceivable;
    if (!ar.customerName?.trim()) {
      this.formError.set(
        this.thirdPartyType() === 'worker' ? 'Seleccione el trabajador' : 'Seleccione el cliente',
      );
      return;
    }
      if (!ar.originalAmount || Number(ar.originalAmount) <= 0) {
      this.formError.set('El monto debe ser mayor que cero');
      return;
    }
    if (ar.currency === 'USD' && !(Number(ar.exchangeRate) > 1)) {
      this.formError.set('Indique la tasa de cambio para la CxC en USD');
      return;
    }
    if (!ar.dueDate) {
      this.formError.set('La fecha de vencimiento es obligatoria');
      return;
    }
    const parentCode = this.counterpartAccountCode();
    if (!parentCode) {
      this.formError.set('Seleccione la cuenta de contrapartida');
      return;
    }
    const sub = this.counterpartSubaccount();
    if (this.counterpartSubOptions(parentCode).length && !sub) {
      this.formError.set(`Seleccione la subcuenta de la ${parentCode}`);
      return;
    }
    
    // Validar subcuenta de la 135 cliente / 334 trabajador
    const receivableParent = this.receivableParent();
    const receivableSub = this.receivableSubaccount();
    if (this.counterpartSubOptions(receivableParent).length && !receivableSub) {
      this.formError.set(`Seleccione la subcuenta de la ${receivableParent}`);
      return;
    }
    
    ar.counterpartAccount = parentCode;
    ar.counterpartSubaccount = sub || null;
    ar.receivableSubaccount = receivableSub || null;
    ar.thirdPartyType = this.thirdPartyType();
    this.formError.set('');
    this.financeService.createReceivable(ar).subscribe({
      next: () => {
        this.closeCreate();
        this.loadData();
        this.loadStats();
        this.showToast('Cuenta por cobrar creada exitosamente', 'success');
      },
      error: (err: any) => this.formError.set(err?.error?.message || 'Error al crear cuenta por cobrar'),
    });
  }

    // ── Buscador de trabajadores (CxC manual) ──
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
    this.newReceivable.customerId = '';
    this.newReceivable.customerName = '';
    this.newReceivable.customerNit = '';
    this.workerDrop.set(true);
  }

  selectWorker(w: Employee): void {
    this.newReceivable.customerId = w.employeeCode;
    this.newReceivable.customerName = `${w.firstName} ${w.lastName}`.trim();
    this.newReceivable.customerNit = w.documentId || undefined;
    this.newReceivable.customerEmail = w.email || undefined;
    this.newReceivable.customerPhone = w.phone || undefined;
    this.workerQuery = this.newReceivable.customerName;
    this.workerDrop.set(false);
  }

  onWorkerBlur(): void {
    setTimeout(() => this.workerDrop.set(false), 150);
  }

  openView(receivable: any): void {
    this.viewReceivable.set(null);
    this.isViewOpen.set(true);
    this.financeService.getReceivable(receivable.id).subscribe({
      next: (data: any) => this.viewReceivable.set(data),
      error: () => {
        this.isViewOpen.set(false);
        this.showToast('Error al cargar el detalle de la cuenta por cobrar', 'error');
      },
    });
  }

  closeView(): void {
    this.isViewOpen.set(false);
    this.viewReceivable.set(null);
  }

  openEdit(receivable: any): void {
    this.selectedReceivable.set(receivable);
    this.editReceivable = { ...receivable };
    this.formError.set('');
    this.isEditOpen.set(true);
  }

  closeEdit(): void {
    this.isEditOpen.set(false);
    this.selectedReceivable.set(null);
    this.formError.set('');
  }

  updateReceivable(): void {
    if (!this.editReceivable.customerName?.trim()) {
      this.formError.set('Cliente es obligatorio');
      return;
    }
    this.formError.set('');
    this.financeService.updateReceivable(this.selectedReceivable()!.id, this.editReceivable).subscribe({
      next: () => {
        this.closeEdit();
        this.loadData();
        this.showToast('Cuenta por cobrar actualizada exitosamente', 'success');
      },
      error: (err: any) => this.formError.set(err?.error?.message || 'Error al actualizar cuenta por cobrar'),
    });
  }

  openPaymentModal(receivable: any): void {
    this.selectedReceivable.set(receivable);
    this.paymentData = {
      amount: receivable.balanceAmount,
      paymentMethod: 'bank_transfer',
      bankAccountId: '',
      paymentDate: new Date().toISOString().split('T')[0],
      description: `Cobro ${receivable.arNumber} - ${receivable.customerName}`,
    };
    this.formError.set('');
    this.isPaymentOpen.set(true);
  }

  closePaymentModal(): void {
    this.isPaymentOpen.set(false);
    this.selectedReceivable.set(null);
    this.formError.set('');
  }

  processPayment(): void {
    const ar = this.selectedReceivable();
    if (!ar) return;
    const data = this.paymentData;
    if (!data.amount || Number(data.amount) <= 0) {
      this.formError.set('El monto a cobrar debe ser mayor que cero');
      return;
    }
    if ((data.paymentMethod === 'bank_transfer' || data.paymentMethod === 'check' ||
         data.paymentMethod === 'credit_card' || data.paymentMethod === 'debit_card') && !data.bankAccountId) {
      this.formError.set('Seleccione una cuenta bancaria para este método de pago');
      return;
    }
    this.formError.set('');
    this.financeService.createPayment({
      paymentType: 'receivable',
      accountReceivableId: ar.id,
      amount: Number(data.amount),
      paymentMethod: data.paymentMethod,
      bankAccountId: data.bankAccountId || null,
      paymentDate: data.paymentDate,
      description: data.description,
      counterpartyName: ar.customerName,
      performedBy: 'Usuario',
    }).subscribe({
      next: () => {
        this.closePaymentModal();
        this.loadData();
        this.loadStats();
        this.showToast('Cobro registrado exitosamente', 'success');
      },
      error: (err: any) => this.formError.set(err?.error?.message || 'Error al registrar el cobro'),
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
    const map: Record<string, string> = { pending: 'Pendiente', partial: 'Parcial', paid: 'Cobrada', overdue: 'Vencida', written_off: 'Incobrable', disputed: 'Disputada', cancelled: 'Anulada' };
    return map[status] || status;
  }

  /** CxC manual (con tipo de tercero) sin cobros aplicados: candidata a anular. */
  canAnnul(ar: any): boolean {
    return !!ar.thirdPartyType && Number(ar.paidAmount || 0) <= 0;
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
