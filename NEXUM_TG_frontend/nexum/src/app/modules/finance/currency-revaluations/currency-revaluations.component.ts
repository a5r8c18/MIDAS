import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { FinanceService } from '../../../core/services/finance.service';
import { NotificationService } from '../../../core/services/notification.service';
import { ModalComponent } from '../../../shared/components/modal/modal.component';

@Component({
  selector: 'app-currency-revaluations',
  standalone: true,
  imports: [CommonModule, ModalComponent, FormsModule],
  templateUrl: './currency-revaluations.component.html',
})
export class CurrencyRevaluationsComponent implements OnInit, OnDestroy {
  private financeService = inject(FinanceService);
  private notificationService = inject(NotificationService);

  documents = signal<any[]>([]);
  isLoading = signal(false);
  hasError = signal(false);
  toast = signal<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  statusFilter = signal('');

  isRunOpen = signal(false);
  isRunning = signal(false);
  runError = signal('');
  isViewOpen = signal(false);
  viewDoc = signal<any>(null);

  filteredItems = computed(() => {
    const st = this.statusFilter();
    const list = this.documents();
    return st ? list.filter(d => d.status === st) : list;
  });

  private refreshSub!: Subscription;
  private toastSub!: Subscription;

  ngOnInit(): void {
    this.loadData();
    this.refreshSub = this.notificationService.refresh$.subscribe(() => this.loadData());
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
    this.financeService.getCurrencyRevaluations().subscribe({
      next: (data: any) => {
        this.documents.set(data?.documents ?? (Array.isArray(data) ? data : []));
        this.isLoading.set(false);
      },
      error: () => { this.hasError.set(true); this.isLoading.set(false); },
    });
  }

  openRun(): void { this.runError.set(''); this.isRunOpen.set(true); }
  closeRun(): void { this.isRunOpen.set(false); this.runError.set(''); }

  runRevaluation(): void {
    this.isRunning.set(true);
    this.runError.set('');
    this.financeService.runCurrencyRevaluation().subscribe({
      next: (res: any) => {
        this.isRunning.set(false);
        this.isRunOpen.set(false);
        const doc = res?.document;
        this.showToast(
          `Revaluación ${doc?.documentNumber || ''} generada — ganancia ${this.formatCurrency(doc?.totalGain)} / pérdida ${this.formatCurrency(doc?.totalLoss)}`,
          'success',
        );
        this.loadData();
      },
      error: (err: any) => {
        this.isRunning.set(false);
        this.runError.set(err?.error?.message || 'Error al ejecutar la revaluación');
      },
    });
  }

  openView(doc: any): void {
    this.viewDoc.set(null);
    this.isViewOpen.set(true);
    this.financeService.getCurrencyRevaluation(doc.id).subscribe({
      next: (data: any) => this.viewDoc.set(data?.document ?? data),
      error: () => {
        this.isViewOpen.set(false);
        this.showToast('Error al cargar el detalle', 'error');
      },
    });
  }

    diffClass(value: any): string {
    return Number(value) >= 0 ? 'text-green-600' : 'text-red-600';
  }

  closeView(): void { this.isViewOpen.set(false); this.viewDoc.set(null); }

  annul(doc: any): void {
    const reason = window.prompt(`Motivo de anulación de la revaluación ${doc.documentNumber}:`, '');
    if (reason === null) return;
    this.financeService.annulCurrencyRevaluation(doc.id, reason || undefined).subscribe({
      next: () => { this.showToast('Revaluación anulada', 'success'); this.loadData(); },
      error: (e) => this.showToast(e?.error?.message || 'Error al anular', 'error'),
    });
  }

  private showToast(message: string, type: 'success' | 'error' | 'info'): void {
    this.toast.set({ message, type });
    setTimeout(() => this.toast.set(null), 4000);
  }

  getStatusClass(status: string): string {
    return status === 'active'
      ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400'
      : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300';
  }

  getStatusLabel(status: string): string {
    return status === 'active' ? 'Activa' : 'Anulada';
  }

  itemTypeLabel(t: string): string {
    return t === 'bank' ? 'Banco' : t === 'receivable' ? 'CxC' : t === 'payable' ? 'CxP' : t;
  }

  rateSourceLabel(s: string): string {
    const map: Record<string, string> = {
      bcc_segmentoIII: 'BCC · Segmento III',
      bcc_segmentoII: 'BCC · Segmento II',
      bcc_segmentoI: 'BCC · Segmento I',
      informal: 'Informal (elToque)',
      manual: 'Manual',
    };
    return map[s] || s;
  }

  formatCurrency(value: number | undefined | null): string {
    if (value === undefined || value === null) return '$0.00';
    return new Intl.NumberFormat('es-CU', { style: 'currency', currency: 'CUP' }).format(Number(value));
  }

  formatDate(date: string | undefined): string {
    if (!date) return '-';
    return new Date(date).toLocaleDateString('es-CU');
  }
}