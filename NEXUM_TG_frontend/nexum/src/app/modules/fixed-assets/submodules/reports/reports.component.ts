import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  FixedAssetsService,
  FixedAssetBalanceCheckRow,
} from '../../../../core/services/fixed-assets.service';

@Component({
  selector: 'app-fixed-assets-reports',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './reports.component.html',
})
export class FixedAssetsReportsComponent implements OnInit {
  private fixedAssetsService = inject(FixedAssetsService);

  rows = signal<FixedAssetBalanceCheckRow[]>([]);
  isLoading = signal(true);
  includeDrafts = signal(true);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.fixedAssetsService.getBalanceCheck(this.includeDrafts()).subscribe({
      next: (rows) => {
        this.rows.set(rows || []);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false),
    });
  }

  setIncludeDrafts(v: boolean): void {
    this.includeDrafts.set(v);
    this.load();
  }
}