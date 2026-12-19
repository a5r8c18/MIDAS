import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, forkJoin, of } from 'rxjs';
import { map, switchMap, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { 
  FixedAsset, 
  FixedAssetArea,
  CreateFixedAssetDto, 
  UpdateFixedAssetDto, 
  DepreciationGroup,
  FixedAssetFilters,
  DisposeAssetDto,
  RevalueAssetDto,
  AcquisitionConcept,
  DisposalConcept,
  PendingInvestigation,
  ResolveInvestigationDto,
  AddImprovementDto,
  TransferAssetDto
} from '../../models/fixed-assets.models';

interface FixedAssetPage {
  assets: FixedAsset[];
  pagination?: { page: number; limit: number; total: number; totalPages: number };
}

export interface CreateFixedAssetResult {
  asset: FixedAsset;
  /** Aviso contable no bloqueante devuelto por el backend (p. ej. proveedor inexistente). */
  accountingWarning?: string | null;
}

export interface FixedAssetBalanceCheckRow {
  accountCode: string;
  description: string;
  aftBalance: number;
  accountingBalance: number;
  difference: number;
}

export interface AssetDocumentItem {
  assetCode: string;
  name: string;
  description?: string;
  groupNumber: number;
  subgroup: string;
  subgroupDetail?: string;
  acquisitionValue: number;
  acquisitionDate: string;
  openingDate?: string;
  openingAccumulatedDepreciation?: number;
  location?: string;
  areaId?: number;
  employeeId?: string;
  costCenterId?: string;
  responsiblePerson?: string;
  assetAccountCode?: string;
}

export interface AssetDocument {
  id: number;
  documentNumber: string;
  acquisitionType: string;
  supplierId: string | null;
  supplierName: string | null;
  documentRef: string | null;
  comment: string | null;
  currency: string;
  exchangeRate: number;
  totalAmount: number;
  totalAmountCup: number;
  counterpartAccountCode: string | null;
  status: 'active' | 'annulled';
  createdAt: string;
  createdBy?: string;
}

export interface CreateAssetDocumentPayload {
  acquisitionType: 'compra' | 'donacion' | 'sobrante' | 'carga_inicial';
  supplierId?: string;
  documentRef?: string;
  comment?: string;
  currency?: 'CUP' | 'USD';
  exchangeRate?: number;
  counterpartAccountCode?: string;
  items: AssetDocumentItem[];
}  

export type MovementDocumentType = 'disposal' | 'transfer' | 'investigation';

export interface MovementDocumentItem {
  id: number;
  documentId: number;
  assetId: number;
  assetCode: string;
  assetName: string;
  voucherId: string | null;
  snapshot: Record<string, any> | null;
  financeRefs: Record<string, any> | null;
  createdAt: string;
}

export interface MovementDocument {
  id: number;
  documentNumber: string;
  movementType: MovementDocumentType;
  detailType: string | null;
  movementDate: string;
  reason: string | null;
  comment: string | null;
  totalAmount: number;
  status: 'active' | 'annulled';
  createdAt: string;
  createdBy?: string;
  items?: MovementDocumentItem[];
}

export interface CreateDisposalDocumentPayload {
  disposalType: DisposalConcept;
  reason: string;
  disposalDate?: string;
  comment?: string;
  items: { assetId: number; saleAmount?: number }[];
}

export interface CreateTransferDocumentPayload {
  assetIds: number[];
  targetAreaId?: number;
  targetCostCenterId?: string;
  reason: string;
  transferDate: string;
  comment?: string;
}

@Injectable({
  providedIn: 'root'
})
export class FixedAssetsService {
  private readonly apiUrl = `${environment.apiUrl}/fixed-assets`;

  /** Tamaño de página solicitado al backend, que pagina el listado siempre. */
  private static readonly PAGE_SIZE = 200;

  private cachedAssets: FixedAsset[] | null = null;
  private cachedCatalog: DepreciationGroup[] | null = null;

  constructor(private http: HttpClient) {}

  private getFixedAssetsPage(
    page: number,
    filters?: FixedAssetFilters,
  ): Observable<FixedAssetPage> {
    const params = new URLSearchParams();
    if (filters) {
      if (filters.status) params.set('status', filters.status);
      if (filters.groupNumber) params.set('group_number', filters.groupNumber.toString());
      if (filters.search) params.set('search', filters.search);
    }
    params.set('page', String(page));
    params.set('limit', String(FixedAssetsService.PAGE_SIZE));
    return this.http.get<FixedAssetPage>(`${this.apiUrl}?${params}`);
  }

  /**
   * Listado completo de activos fijos.
   *
   * El backend pagina siempre (50 registros por omisión), por lo que se
   * recorren todas las páginas: los totales y las exportaciones del módulo se
   * calculan sobre el universo completo y no sobre la primera página.
   *
   * Se cachea en memoria para evitar recargas innecesarias al navegar entre
   * submódulos. Use `refreshFixedAssets()` para forzar recarga.
   */
  getFixedAssets(filters?: FixedAssetFilters, useCache = true): Observable<FixedAsset[]> {
    if (useCache && this.cachedAssets && !filters) {
      return of(this.cachedAssets);
    }
    return this.getFixedAssetsPage(1, filters).pipe(
      switchMap(first => {
        const assets = first.assets || [];
        const totalPages = first.pagination?.totalPages ?? 1;
        if (totalPages <= 1) {
          if (!filters) this.cachedAssets = assets;
          return of(assets);
        }
        const remaining: Observable<FixedAssetPage>[] = [];
        for (let page = 2; page <= totalPages; page++) {
          remaining.push(this.getFixedAssetsPage(page, filters));
        }
        return forkJoin(remaining).pipe(
          map(pages => {
            const all = assets.concat(...pages.map(p => p.assets || []));
            if (!filters) this.cachedAssets = all;
            return all;
          }),
        );
      }),
    );
  }

  refreshFixedAssets(): Observable<FixedAsset[]> {
    this.cachedAssets = null;
    return this.getFixedAssets(undefined, false);
  }

  getFixedAssetById(id: string): Observable<FixedAsset> {
    return this.http.get<{ asset: FixedAsset }>(`${this.apiUrl}/${id}`)
      .pipe(map(response => response.asset));
  }

  createFixedAsset(asset: CreateFixedAssetDto): Observable<CreateFixedAssetResult> {
    return this.http.post<CreateFixedAssetResult>(this.apiUrl, asset).pipe(
      tap(() => this.cachedAssets = null)
    );
  }

  updateFixedAsset(id: string, data: UpdateFixedAssetDto): Observable<FixedAsset> {
    return this.http.put<{ asset: FixedAsset }>(`${this.apiUrl}/${id}`, data)
      .pipe(
        map(response => response.asset),
        tap(() => this.cachedAssets = null)
      );
  }

  deleteFixedAsset(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`).pipe(
      tap(() => this.cachedAssets = null)
    );
  }

  disposeAsset(id: string, data: DisposeAssetDto): Observable<any> {
    return this.http.post(`${this.apiUrl}/${id}/dispose`, data);
  }

  revalueAsset(id: string, data: RevalueAssetDto): Observable<any> {
    return this.http.post(`${this.apiUrl}/${id}/revalue`, data);
  }

  getPendingInvestigations(): Observable<PendingInvestigation[]> {
    return this.http
      .get<{ investigations: PendingInvestigation[] }>(`${this.apiUrl}/investigations`)
      .pipe(map(response => response.investigations || []));
  }

  resolveInvestigation(id: string | number, data: ResolveInvestigationDto): Observable<any> {
    return this.http.post(`${this.apiUrl}/${id}/resolve-investigation`, data);
  }

  addImprovement(id: string, data: AddImprovementDto): Observable<any> {
    return this.http.post(`${this.apiUrl}/${id}/improvement`, data);
  }

  transferAsset(id: string, data: TransferAssetDto): Observable<any> {
    return this.http.post(`${this.apiUrl}/${id}/transfer`, data);
  }

  downloadActa(id: string, type: 'baja' | 'recepcion'): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/${id}/acta/${type}`, { responseType: 'blob' });
  }

  processDepreciation(year: number, month: number): Observable<any> {
    return this.http.post(`${this.apiUrl}/depreciation/process`, { year, month });
  }

  getDepreciationReport(year: number, month: number): Observable<any> {
    return this.http.get(`${this.apiUrl}/depreciation-report`, {
      params: { year: year.toString(), month: month.toString() },
    });
  }  

  getDepreciationCatalog(useCache = true): Observable<DepreciationGroup[]> {
    if (useCache && this.cachedCatalog) {
      return of(this.cachedCatalog);
    }
    return this.http.get<{ catalog: DepreciationGroup[] }>(`${this.apiUrl}/depreciation-catalog`)
      .pipe(
        map(response => {
          const catalog = response.catalog || [];
          this.cachedCatalog = catalog;
          return catalog;
        })
      );
  }

  getAreas(): Observable<FixedAssetArea[]> {
    return this.http.get<FixedAssetArea[]>(`${this.apiUrl}/areas`);
  }

  createArea(data: Partial<FixedAssetArea>): Observable<FixedAssetArea> {
    return this.http.post<FixedAssetArea>(`${this.apiUrl}/areas`, data);
  }

  updateArea(id: number, data: Partial<FixedAssetArea>): Observable<FixedAssetArea> {
    return this.http.put<FixedAssetArea>(`${this.apiUrl}/areas/${id}`, data);
  }

  deleteArea(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/areas/${id}`);
  }

  exportToExcel(): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/export/excel`, { responseType: 'blob' });
  }

   getBalanceCheck(includeDrafts = true): Observable<FixedAssetBalanceCheckRow[]> {
    return this.http.get<FixedAssetBalanceCheckRow[]>(
      `${this.apiUrl}/reports/balance-check`,
      { params: { includeDrafts: String(includeDrafts) } },
    );
  } 

  exportToPdf(): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/export/pdf`, { responseType: 'blob' });
  }

  getStatistics(): Observable<any> {
    return this.http.get(`${this.apiUrl}/statistics`);
  }

  getAssetDocuments(status?: string): Observable<{ documents: AssetDocument[] }> {
    const params = status ? { params: { status } } : {};
    return this.http.get<{ documents: AssetDocument[] }>(`${this.apiUrl}/documents`, params);
  }

  getAssetDocument(id: number): Observable<{ document: AssetDocument; assets: FixedAsset[] }> {
    return this.http.get<{ document: AssetDocument; assets: FixedAsset[] }>(`${this.apiUrl}/documents/${id}`);
  }

  createAssetDocument(payload: CreateAssetDocumentPayload): Observable<any> {
    return this.http.post(`${this.apiUrl}/documents`, payload).pipe(
      tap(() => this.cachedAssets = null)
    );
  }

  updateAssetDocument(id: number, payload: CreateAssetDocumentPayload): Observable<any> {
    return this.http.put(`${this.apiUrl}/documents/${id}`, payload).pipe(
      tap(() => this.cachedAssets = null)
    );
  }

  annulAssetDocument(id: number, reason?: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/documents/${id}/annul`, { reason }).pipe(
      tap(() => this.cachedAssets = null)
    );
  }  

    // ──────────────── DOCUMENTOS DE MOVIMIENTOS ────────────────

  getMovementDocuments(type?: 'disposal' | 'transfer' | 'investigation', status?: string): Observable<{ documents: MovementDocument[] }> {
    const params: Record<string, string> = {};
    if (type) params['type'] = type;
    if (status) params['status'] = status;
    return this.http.get<{ documents: MovementDocument[] }>(`${this.apiUrl}/movement-documents`, { params });
  }

  getMovementDocument(id: number): Observable<{ document: MovementDocument }> {
    return this.http.get<{ document: MovementDocument }>(`${this.apiUrl}/movement-documents/${id}`);
  }

  createDisposalDocument(payload: CreateDisposalDocumentPayload): Observable<any> {
    return this.http.post(`${this.apiUrl}/movement-documents/disposal`, payload).pipe(
      tap(() => this.cachedAssets = null)
    );
  }

  createTransferDocument(payload: CreateTransferDocumentPayload): Observable<any> {
    return this.http.post(`${this.apiUrl}/movement-documents/transfer`, payload).pipe(
      tap(() => this.cachedAssets = null)
    );
  }

  annulMovementDocument(id: number, reason?: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/movement-documents/${id}/annul`, { reason }).pipe(
      tap(() => this.cachedAssets = null)
    );
  }
}

export type { FixedAsset, FixedAssetArea, CreateFixedAssetDto, UpdateFixedAssetDto, DepreciationGroup, FixedAssetFilters, DisposeAssetDto, RevalueAssetDto, AcquisitionConcept, DisposalConcept, PendingInvestigation, ResolveInvestigationDto, AddImprovementDto, TransferAssetDto };
