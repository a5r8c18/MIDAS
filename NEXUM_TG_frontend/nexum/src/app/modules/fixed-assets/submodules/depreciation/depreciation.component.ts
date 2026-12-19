import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { FixedAssetsService } from '../../../../core/services/fixed-assets.service';
import { LoadingComponent } from '../../../../shared/components/loading/loading.component';

@Component({
  selector: 'app-depreciation-report',
  standalone: true,
  imports: [CommonModule, FormsModule, LoadingComponent],
  templateUrl: './depreciation.component.html',
})
export class DepreciationReportComponent implements OnInit {
  private fixedAssetsService = inject(FixedAssetsService);

  isLoading = signal(false);
  report = signal<any | null>(null);
  reportYear = new Date().getFullYear();
  reportMonth = new Date().getMonth() + 1;
  readonly monthNames = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.isLoading.set(true);
    try {
      this.report.set(
        await firstValueFrom(this.fixedAssetsService.getDepreciationReport(this.reportYear, this.reportMonth)),
      );
    } catch {
      this.report.set(null);
    } finally {
      this.isLoading.set(false);
    }
  }
}