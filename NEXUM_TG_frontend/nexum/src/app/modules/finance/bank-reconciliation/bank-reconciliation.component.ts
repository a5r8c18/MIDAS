import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { BankReconciliationService, BankReconciliation, ReconciliationStatus } from '../../../core/services/bank-reconciliation.service';
import { FinanceService } from '../../../core/services/finance.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { PaginationComponent, PaginationConfig } from '../../../shared/components/pagination/pagination.component';
import { ModalComponent } from '../../../shared/components/modal/modal.component';

@Component({
  selector: 'app-bank-reconciliation',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginationComponent, ModalComponent],
  templateUrl: './bank-reconciliation.component.html',
})
export class BankReconciliationComponent implements OnInit, OnDestroy {
  private bankReconciliationService = inject(BankReconciliationService);
  private financeService = inject(FinanceService);
  private notificationService = inject(NotificationService);
  private confirmDialog = inject(ConfirmDialogService);

  reconciliations = signal<BankReconciliation[]>([]);
  bankAccounts = signal<any[]>([]);
  stats = signal<any>(null);
  isLoading = signal(false);
  hasError = signal(false);
  toast = signal<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  bankFilter = signal('');
  statusFilter = signal('');
  currentPage = signal(1);
  pageSize = 20;
  // Movimientos del extracto seleccionados para conciliar.
  accountTransactions = signal<any[]>([]);
  txPickerOpen = signal(false);
  txLoading = signal(false);
  selectedTxIds = signal<string[]>([]);

  isCreateOpen = signal(false);
  formError = signal('');

  newRec: Partial<BankReconciliation> = {
    reconciliationDate: new Date().toISOString().split('T')[0],
    statementBalance: 0,
    status: 'difference',
  };

  private refreshSub!: Subscription;
  private toastSub!: Subscription;

  filteredItems = computed(() => {
    let list = this.reconciliations();
    const bank = this.bankFilter();
    if (bank) list = list.filter(r => r.bankAccountId === bank);
    const status = this.statusFilter();
    if (status) list = list.filter(r => r.status === status);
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
    this.loadBankAccounts();
    this.loadReconciliations();
    this.refreshSub = this.notificationService.refresh$.subscribe(() => {
      this.loadBankAccounts();
      this.loadReconciliations();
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

  loadBankAccounts(): void {
    this.financeService.getBanks().subscribe({
      next: (data: any) => this.bankAccounts.set(Array.isArray(data) ? data : (data?.data ?? data?.items ?? [])),
      error: () => {},
    });
  }

  loadReconciliations(): void {
    this.isLoading.set(true);
    this.hasError.set(false);
    this.bankReconciliationService.findAll(this.bankFilter() || undefined).subscribe({
      next: (data) => {
        this.reconciliations.set(data);
        this.currentPage.set(1);
        this.isLoading.set(false);
      },
      error: () => { this.hasError.set(true); this.isLoading.set(false); },
    });
  }

  onFilterChange(): void {
    this.currentPage.set(1);
  }

  onPageChange(page: number): void {
    this.currentPage.set(page);
  }

   
    /** Saldo inicial de la cuenta: saldo actual menos el neto de sus movimientos. */
  accountInitialBalance = signal<number | null>(null);

  onAccountChange(): void {
    this.selectedTxIds.set([]);
    this.accountTransactions.set([]);
    this.accountInitialBalance.set(null);
    this.txPickerOpen.set(false);
    const id = this.newRec.bankAccountId;
    if (!id) return;
    this.txLoading.set(true);
    this.financeService.getBankTransactions(id).subscribe({
            next: (data: any) => {
        const all = Array.isArray(data) ? data : [];
        const active = all.filter((t: any) => t.operationStatus !== 'cancelled');
        const acc = this.bankAccounts().find((a: any) => a.id === id);
        // Saldo con el que nació la cuenta = saldo actual - neto de movimientos.
        const net = active.reduce(
          (s: number, t: any) => s + (t.transactionType === 'credit' ? 1 : -1) * Number(t.amount || 0),
          0,
        );
        const base = Number(acc?.balance ?? 0) - net;
        // Si nació en 0, el primer "Carga Inicial" es el primer saldo añadido.
        const firstOpening = active
          .filter((t: any) => t.transactionCode === 'Carga Inicial')
          .sort((a: any, b: any) => String(a.transactionDate).localeCompare(String(b.transactionDate)))[0];
        this.accountInitialBalance.set(
          base > 0.005 ? base : firstOpening ? Number(firstOpening.amount) : base,
        );
        this.accountTransactions.set(active.filter((t: any) => !t.reconciled));
        this.txLoading.set(false);
      },
      error: () => this.txLoading.set(false),
    });
  }

  toggleTx(id: string, checked: boolean): void {
    const cur = this.selectedTxIds();
    this.selectedTxIds.set(checked ? [...cur, id] : cur.filter((x) => x !== id));
  }

  isTxSelected(id: string): boolean {
    return this.selectedTxIds().includes(id);
  }

  toggleAllTxs(checked: boolean): void {
    this.selectedTxIds.set(checked ? this.accountTransactions().map((t: any) => t.id) : []);
  }

  get allTxsSelected(): boolean {
    const list = this.accountTransactions();
    return list.length > 0 && this.selectedTxIds().length === list.length;
  }

    /** Neto de los movimientos seleccionados (créditos − débitos). */
  selectedNet = computed(() => {
    const ids = this.selectedTxIds();
    return this.accountTransactions()
      .filter((t: any) => ids.includes(t.id))
      .reduce(
        (s: number, t: any) => s + (t.transactionType === 'credit' ? 1 : -1) * Number(t.amount || 0),
        0,
      );
  });

  /** Saldo final esperado: saldo inicial + neto de los movimientos elegidos. */
  expectedFinalBalance = computed(() => (this.accountInitialBalance() ?? 0) + this.selectedNet());

  /** Solo se puede conciliar con cuenta, ≥1 movimiento y saldo final exacto. */
  get canReconcile(): boolean {
    return (
      !!this.newRec.bankAccountId &&
      this.selectedTxIds().length > 0 &&
      this.accountInitialBalance() != null &&
      Math.abs(Number(this.newRec.statementBalance ?? 0) - this.expectedFinalBalance()) < 0.005
    );
  }

  /** Mensaje de error cuando el saldo final no cuadra con los movimientos. */
  get reconcileError(): string | null {
    if (
      !this.newRec.bankAccountId ||
      this.selectedTxIds().length === 0 ||
      this.accountInitialBalance() == null
    ) {
      return null;
    }
    if (Math.abs(Number(this.newRec.statementBalance ?? 0) - this.expectedFinalBalance()) >= 0.005) {
      return (
        `El saldo final no coincide: ${this.formatNumber(this.accountInitialBalance()!)} ` +
        `(inicial) ${this.selectedNet() >= 0 ? '+' : '-'} ${this.formatNumber(Math.abs(this.selectedNet()))} ` +
        `(movimientos) = ${this.formatNumber(this.expectedFinalBalance())} esperado`
      );
    }
    return null;
  }

  openCreate(): void {
    this.newRec = {
      reconciliationDate: new Date().toISOString().split('T')[0],
      statementBalance: 0,
      status: 'difference',
    };
    this.formError.set('');
    this.accountTransactions.set([]);
    this.txPickerOpen.set(false);
    this.selectedTxIds.set([]);
    this.isCreateOpen.set(true);
  }

  closeCreate(): void {
    this.isCreateOpen.set(false);
    this.formError.set('');
  }

  createReconciliation(): void {
    if (!this.newRec.bankAccountId || !this.newRec.reconciliationDate) {
      this.formError.set('Cuenta bancaria y fecha son obligatorios');
      return;
    }
    if (!this.canReconcile) {
      this.formError.set(
        this.reconcileError ||
          'Seleccione la cuenta, al menos un movimiento del extracto y verifique que el saldo final coincida',
      );
      return;
    }
    this.formError.set('');
    this.bankReconciliationService.create({ ...this.newRec, transactionIds: this.selectedTxIds() }).subscribe({
      next: () => {
        this.closeCreate();
        this.loadReconciliations();
        this.showToast('Conciliación creada exitosamente', 'success');
      },
      error: (err: any) => this.formError.set(err?.error?.message || 'Error al crear conciliación'),
    });
  }

  async completeReconciliation(id: string): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Completar Conciliación',
      message: '¿Completar esta conciliación?',
      confirmText: 'Completar',
      type: 'warning',
    });
    if (!confirmed) return;
    this.bankReconciliationService.complete(id).subscribe({
      next: () => {
        this.loadReconciliations();
        this.showToast('Conciliación completada exitosamente', 'success');
      },
      error: () => this.showToast('Error al completar conciliación', 'error'),
    });
  }

  private showToast(message: string, type: 'success' | 'error' | 'info'): void {
    this.toast.set({ message, type });
    setTimeout(() => this.toast.set(null), 4000);
  }

  getStatusClass(status: ReconciliationStatus): string {
    const classes: Record<ReconciliationStatus, string> = {
      reconciled: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
      difference: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-300',
      corrected: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300',
    };
    return classes[status] || classes.difference;
  }

  getStatusLabel(status: ReconciliationStatus): string {
    const labels: Record<ReconciliationStatus, string> = {
      reconciled: 'Conciliado',
      difference: 'Con diferencia',
      corrected: 'Con correcciones',
    };
    return labels[status] || status;
  }

  formatDate(date: string): string {
    return new Date(date).toLocaleDateString('es-CU');
  }

  formatNumber(value: number): string {
    return value.toLocaleString('es-CU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

    formatTxAmount(value: any): string {
    return this.formatNumber(Number(value) || 0);
  }

  formatCurrency(value: number | undefined): string {
    if (!value) return '$0.00';
    return new Intl.NumberFormat('es-CU', { style: 'currency', currency: 'CUP' }).format(value);
  }
}
