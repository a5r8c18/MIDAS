import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HrService, PayrollBalanceCheckRow } from '../../../core/services/hr.service';

@Component({
  selector: 'app-payroll-reports',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './payroll-reports.component.html',
})
export class PayrollReportsComponent implements OnInit {
  private hrService = inject(HrService);

  rows = signal<PayrollBalanceCheckRow[]>([]);
  isLoading = signal(true);
  onlyDifferences = signal(false);
  includeDrafts = signal(true);

  filteredRows = computed(() =>
    this.onlyDifferences()
      ? this.rows().filter((r) => Math.abs(r.difference) > 0.005)
      : this.rows(),
  );

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.hrService.payrollBalanceCheck(this.includeDrafts()).subscribe({
      next: (rows) => {
        this.rows.set(rows);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false),
    });
  }

  setOnlyDifferences(v: boolean): void {
    this.onlyDifferences.set(v);
  }

    setIncludeDrafts(v: boolean): void {
    this.includeDrafts.set(v);
    this.load();
  }
}