import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FinanceService } from '../../../core/services/finance.service';
import { PaginationComponent, PaginationConfig } from '../../../shared/components/pagination/pagination.component';

interface ReportRow {
  id: string;
  type: string;
  accountCode: string | null;
  accountName: string | null;
  financeBalance: number;
  accountingBalance: number;
  difference: number;
}

interface ReportGroup {
  type: string;
  rows: ReportRow[];
}

@Component({
  selector: 'app-finance-reports',
  standalone: true,
  imports: [CommonModule, FormsModule, PaginationComponent],
  templateUrl: './reports.component.html',
})
export class FinanceReportsComponent implements OnInit {
  private financeService = inject(FinanceService);

  rows = signal<ReportRow[]>([]);
  isLoading = signal(false);
  protected readonly Math = Math;
  hasError = signal(false);
  typeFilter = signal('');
  onlyDifferences = signal(false);
  includeDrafts = signal(true);

  currentPage = signal(1);
  pageSize = 3;

  filteredRows = computed(() => {
    const t = this.typeFilter();
    const onlyDiff = this.onlyDifferences();
    return this.rows().filter(
      (r) =>
        (!t || r.type === t) &&
        (!onlyDiff || Math.abs(r.difference) > 0.004),
    );
  });

  groups = computed<ReportGroup[]>(() => {
    const out: ReportGroup[] = [];
    for (const r of this.filteredRows()) {
      const last = out[out.length - 1];
      if (last && last.type === r.type) last.rows.push(r);
      else out.push({ type: r.type, rows: [r] });
    }
    return out;
  });

  pagedGroups = computed(() => {
    const start = (this.currentPage() - 1) * this.pageSize;
    return this.groups().slice(start, start + this.pageSize);
  });

  paginationConfig = computed<PaginationConfig>(() => {
    const total = this.groups().length;
    return {
      currentPage: this.currentPage(),
      totalPages: Math.ceil(total / this.pageSize),
      totalItems: total,
      itemsPerPage: this.pageSize,
    };
  });

  onPageChange(page: number): void {
    this.currentPage.set(page);
  }

  setTypeFilter(v: string): void {
    this.typeFilter.set(v);
    this.currentPage.set(1);
  }

  setOnlyDifferences(v: boolean): void {
    this.onlyDifferences.set(v);
    this.currentPage.set(1);
  }

  setIncludeDrafts(v: boolean): void {
  this.includeDrafts.set(v);
  this.load();
}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.hasError.set(false);
    this.financeService.getBalanceCheckReport(this.includeDrafts()).subscribe({
      next: (data) => {
        this.rows.set(Array.isArray(data) ? data : []);
        this.currentPage.set(1);
        this.isLoading.set(false);
      },
      error: () => {
        this.hasError.set(true);
        this.isLoading.set(false);
      },
    });
  }

  totals = computed(() => {
    const rows = this.filteredRows();
    return {
      finance: rows.reduce((s, r) => s + Number(r.financeBalance || 0), 0),
      accounting: rows.reduce((s, r) => s + Number(r.accountingBalance || 0), 0),
      difference: rows.reduce((s, r) => s + Number(r.difference || 0), 0),
    };
  });

  formatAmount(value: number | null | undefined): string {
    if (value == null) return '—';
    return Number(value).toLocaleString('es-CU', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
}