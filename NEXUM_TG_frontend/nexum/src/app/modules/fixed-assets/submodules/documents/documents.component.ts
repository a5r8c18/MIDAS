import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import {
  FixedAssetsService,
  AssetDocument,
  AcquisitionConcept,
  MovementDocument,
  CreateDisposalDocumentPayload,
  CreateTransferDocumentPayload,
} from '../../../../core/services/fixed-assets.service';
import { FixedAsset, FixedAssetArea, DisposalConcept } from '../../../../models/fixed-assets.models';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { AssetDocumentFormComponent } from '../../asset-document-form.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { LoadingComponent } from '../../../../shared/components/loading/loading.component';
import { AccountingService, CostCenter } from '../../../../core/services/accounting.service';

type DocumentsTab = 'altas' | 'bajas' | 'internos' | 'investigaciones';

@Component({
  selector: 'app-fixed-assets-documents',
  standalone: true,
  imports: [CommonModule, FormsModule, LoadingComponent, AssetDocumentFormComponent, ModalComponent],
  templateUrl: './documents.component.html',
})
export class FixedAssetsDocumentsComponent implements OnInit, OnDestroy {
  private fixedAssetsService = inject(FixedAssetsService);
  private confirmDialog = inject(ConfirmDialogService);
  private accountingService = inject(AccountingService);

  // ── Altas (documentos de adquisición) ──
  documents = signal<AssetDocument[]>([]);
  isLoading = signal(true);
  toast = signal<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  showDocumentForm = signal(false);
  documentFormConcept = signal<AcquisitionConcept>('compra');
  editingDocumentId = signal<number | null>(null);

  // ── Pestañas y documentos de movimiento ──
  activeTab = signal<DocumentsTab>('altas');
  movementDocuments = signal<MovementDocument[]>([]);
  movementLoading = signal(false);

  readonly tabs: { value: DocumentsTab; label: string }[] = [
    { value: 'altas', label: 'Altas' },
    { value: 'bajas', label: 'Bajas' },
    { value: 'internos', label: 'Internos' },
    { value: 'investigaciones', label: 'Investigaciones' },
  ];

  readonly acquisitionConcepts: { value: AcquisitionConcept; label: string }[] = [
    { value: 'compra', label: 'Compra de AFT' },
    { value: 'donacion', label: 'Alta de AFT por donación' },
    { value: 'sobrante', label: 'Alta de AFT por sobrante' },
    { value: 'carga_inicial', label: 'Carga inicial de AFT' },
  ];

  readonly disposalTypes: { value: DisposalConcept; label: string }[] = [
    { value: 'faltante', label: 'Faltante' },
    { value: 'deterioro', label: 'Deterioro' },
    { value: 'venta', label: 'Venta' },
    { value: 'devolucion_compra', label: 'Devolución de compra' },
    { value: 'obsolescencia', label: 'Obsolescencia' },
    { value: 'rotura', label: 'Rotura' },
    { value: 'donacion', label: 'Donación entregada' },
  ];

  // ── Selección de activos (formularios multi-activo) ──
  allAssets = signal<FixedAsset[]>([]);
  areas = signal<FixedAssetArea[]>([]);
  costCenters = signal<CostCenter[]>([]);
  assetSearch = signal('');
  selectedAssetIds = signal<number[]>([]);
  private movementDataLoaded = false;

  filteredAssets = computed(() => {
    const term = this.assetSearch().trim().toLowerCase();
    return this.allAssets().filter(a =>
      (a.status === 'active' || a.status === 'fully_depreciated') &&
      (!term || a.assetCode.toLowerCase().includes(term) || a.name.toLowerCase().includes(term)),
    );
  });

  // ── Formularios de documentos de movimiento ──
  showDisposalDocForm = signal(false);
  showTransferDocForm = signal(false);
  isSaving = signal(false);
  disposalDoc = {
    disposalType: 'deterioro' as DisposalConcept,
    reason: '',
    disposalDate: new Date().toISOString().split('T')[0],
    comment: '',
    saleAmounts: {} as Record<number, number>,
  };
  transferDoc = {
    targetAreaId: null as number | null,
    targetCostCenterId: '',
    reason: '',
    transferDate: new Date().toISOString().split('T')[0],
    comment: '',
  };

  // ── Detalle y anulación ──
  selectedMovementDoc = signal<MovementDocument | null>(null);
  showDocDetail = signal(false);
  annulTarget = signal<MovementDocument | null>(null);
  annulReason = '';

  ngOnInit(): void {
    void this.loadDocuments();
  }

  setTab(tab: DocumentsTab) {
    this.activeTab.set(tab);
    if (tab === 'altas') {
      void this.loadDocuments();
    } else {
      void this.loadMovementDocuments();
    }
  }

  private movementTypeForTab(): 'disposal' | 'transfer' | 'investigation' | null {
    switch (this.activeTab()) {
      case 'bajas': return 'disposal';
      case 'internos': return 'transfer';
      case 'investigaciones': return 'investigation';
      default: return null;
    }
  }

  async loadMovementDocuments(): Promise<void> {
    const type = this.movementTypeForTab();
    if (!type) return;
    this.movementLoading.set(true);
    try {
      const res = await firstValueFrom(this.fixedAssetsService.getMovementDocuments(type));
      this.movementDocuments.set(res.documents || []);
    } catch {
      this.movementDocuments.set([]);
      this.showToast('Error al cargar los documentos de movimiento', 'error');
    } finally {
      this.movementLoading.set(false);
    }
  }

  // ── Altas ──
  async loadDocuments(): Promise<void> {
    this.isLoading.set(true);
    try {
      const res = await firstValueFrom(this.fixedAssetsService.getAssetDocuments());
      this.documents.set(res.documents || []);
    } catch {
      this.documents.set([]);
      this.showToast('Error al cargar los documentos', 'error');
    } finally {
      this.isLoading.set(false);
    }
  }

  openNewDocument() {
    this.documentFormConcept.set('compra');
    this.editingDocumentId.set(null);
    this.showDocumentForm.set(true);
  }

  editDocument(doc: AssetDocument) {
    this.editingDocumentId.set(doc.id);
    this.documentFormConcept.set(doc.acquisitionType as AcquisitionConcept);
    this.showDocumentForm.set(true);
  }

  async annulDocument(doc: AssetDocument) {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Anular documento de AFT',
      message: `¿Anular el documento ${doc.documentNumber}? Se revertirá el comprobante, se anulará la CxP si existe y los activos quedarán como anulados en el historial.`,
      confirmText: 'Anular',
      type: 'danger',
    });
    if (!confirmed) return;
    try {
      await firstValueFrom(this.fixedAssetsService.annulAssetDocument(doc.id));
      this.showToast(`Documento ${doc.documentNumber} anulado`, 'success');
      await this.loadDocuments();
    } catch (error: any) {
      const msg = error?.error?.message;
      this.showToast(Array.isArray(msg) ? msg[0] : msg || 'No se pudo anular el documento', 'error');
    }
  }

  getAcquisitionConceptLabel(concept?: string | null): string {
    return this.acquisitionConcepts.find(c => c.value === concept)?.label ?? 'Compra de AFT';
  }

  onDocumentSaved() {
    this.showDocumentForm.set(false);
    this.editingDocumentId.set(null);
    void this.loadDocuments();
  }

  // ── Formularios multi-activo ──
  private async ensureMovementData(): Promise<void> {
    if (this.movementDataLoaded) return;
    try {
      const [assets, areas, costCenters] = await Promise.all([
        firstValueFrom(this.fixedAssetsService.getFixedAssets()),
        firstValueFrom(this.fixedAssetsService.getAreas()),
        firstValueFrom(this.accountingService.getCostCenters()),
      ]);
      this.allAssets.set(assets || []);
      this.areas.set(areas || []);
      this.costCenters.set(costCenters || []);
      this.movementDataLoaded = true;
    } catch {
      this.showToast('Error al cargar datos para el documento', 'error');
    }
  }

  toggleAsset(assetId: number, checked: boolean) {
    const ids = new Set(this.selectedAssetIds());
    if (checked) ids.add(assetId); else ids.delete(assetId);
    this.selectedAssetIds.set([...ids]);
  }

  isAssetSelected(assetId: number): boolean {
    return this.selectedAssetIds().includes(assetId);
  }

  toggleAllFiltered(checked: boolean) {
    if (checked) {
      this.selectedAssetIds.set(this.filteredAssets().map(a => Number(a.id)));
    } else {
      const filtered = new Set(this.filteredAssets().map(a => Number(a.id)));
      this.selectedAssetIds.set(this.selectedAssetIds().filter(id => !filtered.has(id)));
    }
  }

  allFilteredSelected(): boolean {
    const f = this.filteredAssets();
    return f.length > 0 && f.every(a => this.isAssetSelected(Number(a.id)));
  }

  async openDisposalDocForm() {
    await this.ensureMovementData();
    this.selectedAssetIds.set([]);
    this.assetSearch.set('');
    this.disposalDoc = {
      disposalType: 'deterioro',
      reason: '',
      disposalDate: new Date().toISOString().split('T')[0],
      comment: '',
      saleAmounts: {},
    };
    this.showDisposalDocForm.set(true);
  }

  async openTransferDocForm() {
    await this.ensureMovementData();
    this.selectedAssetIds.set([]);
    this.assetSearch.set('');
    this.transferDoc = {
      targetAreaId: null,
      targetCostCenterId: '',
      reason: '',
      transferDate: new Date().toISOString().split('T')[0],
      comment: '',
    };
    this.showTransferDocForm.set(true);
  }

  getSelectedAsset(id: number): FixedAsset | undefined {
    return this.allAssets().find(a => Number(a.id) === id);
  }

  async submitDisposalDoc() {
    if (this.selectedAssetIds().length === 0) {
      this.showToast('Seleccione al menos un activo', 'error');
      return;
    }
    if (!this.disposalDoc.reason?.trim()) {
      this.showToast('El motivo de baja es obligatorio', 'error');
      return;
    }
    this.isSaving.set(true);
    try {
      const items = this.selectedAssetIds().map(id => {
        const item: { assetId: number; saleAmount?: number } = { assetId: id };
        if (this.disposalDoc.disposalType === 'venta') {
          const asset = this.getSelectedAsset(id);
          const amount = this.disposalDoc.saleAmounts[id] ?? Number(asset?.currentValue || 0);
          if (amount > 0) item.saleAmount = amount;
        }
        return item;
      });
      const payload: CreateDisposalDocumentPayload = {
        disposalType: this.disposalDoc.disposalType,
        reason: this.disposalDoc.reason.trim(),
        disposalDate: this.disposalDoc.disposalDate || undefined,
        comment: this.disposalDoc.comment || undefined,
        items,
      };
      await firstValueFrom(this.fixedAssetsService.createDisposalDocument(payload));
      this.showToast('Documento de baja registrado correctamente', 'success');
      this.showDisposalDocForm.set(false);
      await this.refreshMovementData();
    } catch (error: any) {
      const msg = error?.error?.message;
      this.showToast(Array.isArray(msg) ? msg[0] : msg || 'No se pudo registrar el documento de baja', 'error');
    } finally {
      this.isSaving.set(false);
    }
  }

  async submitTransferDoc() {
    if (this.selectedAssetIds().length === 0) {
      this.showToast('Seleccione al menos un activo', 'error');
      return;
    }
    if (!this.transferDoc.reason?.trim()) {
      this.showToast('El motivo de traspaso es obligatorio', 'error');
      return;
    }
    this.isSaving.set(true);
    try {
      const payload: CreateTransferDocumentPayload = {
        assetIds: this.selectedAssetIds(),
        targetAreaId: this.transferDoc.targetAreaId ?? undefined,
        targetCostCenterId: this.transferDoc.targetCostCenterId || undefined,
        reason: this.transferDoc.reason.trim(),
        transferDate: this.transferDoc.transferDate,
        comment: this.transferDoc.comment || undefined,
      };
      await firstValueFrom(this.fixedAssetsService.createTransferDocument(payload));
      this.showToast('Documento de traspaso registrado correctamente', 'success');
      this.showTransferDocForm.set(false);
      await this.refreshMovementData();
    } catch (error: any) {
      const msg = error?.error?.message;
      this.showToast(Array.isArray(msg) ? msg[0] : msg || 'No se pudo registrar el documento de traspaso', 'error');
    } finally {
      this.isSaving.set(false);
    }
  }

  private async refreshMovementData(): Promise<void> {
    this.movementDataLoaded = false;
    this.allAssets.set([]);
    await this.loadMovementDocuments();
    await this.ensureMovementData();
  }

  // ── Detalle ──
  viewMovementDoc(doc: MovementDocument) {
    this.selectedMovementDoc.set(doc);
    this.showDocDetail.set(true);
  }

  getMovementTypeLabel(type?: string | null): string {
    switch (type) {
      case 'disposal': return 'Baja';
      case 'transfer': return 'Traspaso';
      case 'investigation': return 'Investigación';
      default: return type || '—';
    }
  }

  getDetailTypeLabel(doc: MovementDocument): string {
    if (doc.movementType === 'disposal') {
      return this.disposalTypes.find(d => d.value === doc.detailType)?.label ?? doc.detailType ?? '—';
    }
    if (doc.movementType === 'investigation') {
      const labels: Record<string, string> = {
        responsible: 'Cobro al responsable',
        loss: 'Pérdida',
        income: 'Ingreso',
      };
      return labels[doc.detailType || ''] ?? doc.detailType ?? '—';
    }
    return '—';
  }

  getSnapshotField(doc: MovementDocument, itemIndex: number, field: string): any {
    const item = doc.items?.[itemIndex];
    return item?.snapshot?.[field];
  }

  // ── Anulación con reversión completa ──
  async askAnnulMovementDoc(doc: MovementDocument) {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Anular documento de movimiento',
      message: `¿Anular el documento ${doc.documentNumber}? Se revertirá por completo: se restaurarán los activos a su estado anterior, se anularán los comprobantes contables y se revertirán las cuentas por cobrar/pagar y transacciones bancarias generadas.`,
      confirmText: 'Anular documento',
      type: 'danger',
    });
    if (!confirmed) return;
    this.annulTarget.set(doc);
    this.annulReason = '';
  }

  async confirmAnnulMovementDoc() {
    const doc = this.annulTarget();
    if (!doc) return;
    try {
      await firstValueFrom(this.fixedAssetsService.annulMovementDocument(doc.id, this.annulReason || undefined));
      this.showToast(`Documento ${doc.documentNumber} anulado y revertido`, 'success');
      this.annulTarget.set(null);
      await this.refreshMovementData();
    } catch (error: any) {
      const msg = error?.error?.message;
      this.showToast(Array.isArray(msg) ? msg[0] : msg || 'No se pudo anular el documento', 'error');
    }
  }

  private showToast(message: string, type: 'success' | 'error' | 'info'): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast.set({ message, type });
    this.toastTimer = setTimeout(() => {
      this.toast.set(null);
      this.toastTimer = null;
    }, 4000);
  }

  ngOnDestroy() {
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }
}