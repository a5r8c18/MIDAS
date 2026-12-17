import { Component, Input, Output, EventEmitter, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormsModule, FormBuilder, FormGroup, FormArray, Validators } from '@angular/forms';
import { ModalComponent } from '../../shared/components/modal/modal.component';
import { CodeComboboxComponent } from '../../shared/components/code-combobox/code-combobox.component';
import {
  FixedAssetsService,
  AssetDocument,
  CreateAssetDocumentPayload,
  AssetDocumentItem,
} from '../../core/services/fixed-assets.service';
import { AccountingService, CostCenter, Account, Subaccount } from '../../core/services/accounting.service';
import { SuppliersService } from '../../core/services/suppliers.service';
import { ExchangeRatesService } from '../../core/services/exchange-rates.service';
import { NotificationService } from '../../core/services/notification.service';
import { AcquisitionConcept } from '../../models/fixed-assets.models';



@Component({
  selector: 'app-asset-document-form',
  standalone: true,
imports: [CommonModule, ReactiveFormsModule, FormsModule, ModalComponent, CodeComboboxComponent],
  templateUrl: './asset-document-form.component.html',
})
export class AssetDocumentFormComponent implements OnInit {
  @Input() isOpen = false;
  @Input() concept: AcquisitionConcept = 'compra';
  @Input() documentId: number | null = null;
  @Output() closeEvent = new EventEmitter<void>();
  @Output() savedEvent = new EventEmitter<void>();

  private fb = inject(FormBuilder);
  private fixedAssetsService = inject(FixedAssetsService);
  private accountingService = inject(AccountingService);
  private suppliersService = inject(SuppliersService);
  private exchangeRatesService = inject(ExchangeRatesService);
  private notificationService = inject(NotificationService);

  isLoading = signal(false);
  isEditMode = signal(false);
  editingDocumentNumber = signal('');

  catalog = signal<any[]>([]);
  areas = signal<any[]>([]);
  costCenters = signal<CostCenter[]>([]);
  accounts = signal<Account[]>([]);
  subaccountsMap = signal<Record<string, Subaccount[]>>({});

  allSuppliers: any[] = [];
  filteredSuppliers: any[] = [];
  showSupplierDropdown = false;
  supplierSearchTerm = '';

  usdRate = signal<number | null>(null);

  docForm!: FormGroup;

  readonly acquisitionConcepts: { value: AcquisitionConcept; label: string }[] = [
    { value: 'compra', label: 'Compra de AFT' },
    { value: 'donacion', label: 'Alta de AFT por donación' },
    { value: 'sobrante', label: 'Alta de AFT por sobrante' },
    { value: 'carga_inicial', label: 'Carga inicial de AFT' },
  ];

  get items(): FormArray {
    return this.docForm.get('items') as FormArray;
  }

  documentTotal = computed(() => {
    return this.items.controls.reduce((sum, g) => sum + Number(g.get('acquisitionValue')?.value || 0), 0);
  });

  documentTotalCup = computed(() => {
    const rate = this.docForm?.get('exchangeRate')?.value || 1;
    return this.documentTotal() * rate;
  });

  ngOnInit() {
    this.buildForm();
    this.loadCatalog();
    this.loadAreas();
    this.loadCostCenters();
    this.loadAccounts();
    this.loadSuppliers();
    this.docForm.get('currency')?.valueChanges.subscribe((c) => {
      if (c === 'USD') this.loadUsdRate();
      else this.docForm.patchValue({ exchangeRate: 1 }, { emitEvent: false });
    });
  }

  ngOnChanges() {
    if (this.isOpen && this.documentId) {
      this.loadDocument(this.documentId);
    } else if (this.isOpen && !this.documentId) {
      this.isEditMode.set(false);
      this.docForm?.reset({ acquisitionType: this.concept, currency: 'CUP', exchangeRate: 1 });
      this.items.clear();
      this.addItem();
    }
  }

  private buildForm() {
    this.docForm = this.fb.group({
      acquisitionType: [this.concept, Validators.required],
      comment: [''],
      documentRef: [''],
      currency: ['CUP'],
      exchangeRate: [1],
      counterpartAccountCode: [''],
      counterpartSubaccountCode: [''],
      supplierSearch: [''],
      supplierId: [''],
      items: this.fb.array([]),
    });
    this.setupSubaccountWatch('counterpartAccountCode', 'counterpartSubaccountCode');
  }

  private buildItemForm(): FormGroup {
    const g = this.fb.group({
      assetCode: ['', Validators.required],
      name: ['', Validators.required],
      description: [''],
      groupNumber: [null, Validators.required],
      subgroup: ['', Validators.required],
      subgroupDetail: [''],
      acquisitionValue: [null, [Validators.required, Validators.min(0.01)]],
      acquisitionDate: ['', Validators.required],
      openingDate: [''],
      openingAccumulatedDepreciation: [null, Validators.min(0)],
      location: [''],
      areaId: [null],
      costCenterId: [''],
      responsiblePerson: [''],
      assetAccountCode: ['', Validators.required],
      assetSubaccountCode: [''],
    });
    g.get('groupNumber')?.valueChanges.subscribe(() => {
      g.patchValue({ subgroup: '' }, { emitEvent: false });
    });
    this.setupItemSubaccountWatch(g, 'assetAccountCode', 'assetSubaccountCode');
    return g;
  }

  addItem() {
    this.items.push(this.buildItemForm());
  }

  removeItem(index: number) {
    this.items.removeAt(index);
  }

  itemSelectedGroup(item: FormGroup) {
    const gn = Number(item.get('groupNumber')?.value);
    if (!gn) return null;
    return this.catalog().find((g: any) => Number(g.group_number) === gn) ?? null;
  }

  itemSubgroups(item: FormGroup) {
    return this.itemSelectedGroup(item)?.subgroups ?? [];
  }

   getConceptLabel() {
    return (
      this.acquisitionConcepts.find(
        (c) => c.value === this.docForm?.value?.acquisitionType,
      )?.label ?? 'Documento de AFT'
    );
  } 

  // ── Carga de catálogos ──
  private loadCatalog() {
    this.fixedAssetsService.getDepreciationCatalog().subscribe({
      next: (c) => this.catalog.set(c),
      error: () => {},
    });
  }
  private loadAreas() {
    this.fixedAssetsService.getAreas().subscribe({ next: (a) => this.areas.set(a || []), error: () => {} });
  }
  private loadCostCenters() {
    this.accountingService.getCostCenters().subscribe({
      next: (cc: any) => this.costCenters.set(Array.isArray(cc) ? cc : cc?.data ?? []),
      error: () => {},
    });
  }
  
  private loadAccounts() {
    this.accountingService.getAccounts().subscribe({
      next: (accounts: Account[]) => this.accounts.set(accounts),
      error: () => {},
    });
  }

  private async loadSubaccounts(accountCode: string) {
    if (!accountCode || this.subaccountsMap()[accountCode] !== undefined) return;
    const account = this.accounts().find((a) => a.code === accountCode);
    if (!account) return;
    try {
      const list = await this.accountingService.getSubaccountsByAccount(account.id).toPromise();
      this.subaccountsMap.update((map) => ({ ...map, [accountCode]: list || [] }));
    } catch {
      this.subaccountsMap.update((map) => ({ ...map, [accountCode]: [] }));
    }
  }

  private loadSuppliers() {
    this.suppliersService.getAll({ isActive: true }).subscribe({
      next: (data: any) => { this.allSuppliers = Array.isArray(data) ? data : data?.data ?? []; },
      error: () => { this.allSuppliers = []; },
    });
  }
  private loadUsdRate() {
    this.exchangeRatesService.getUsdRates().subscribe({
      next: (r) => {
        this.usdRate.set(r.segmentoIII);
        if (r.segmentoIII) {
          this.docForm.patchValue({ exchangeRate: r.segmentoIII }, { emitEvent: false });
        } else {
          this.notificationService.showError('No se pudo obtener la tasa USD (segmento III del BCC)');
        }
      },
      error: () => this.notificationService.showError('Error al consultar tasas de cambio'),
    });
  }

  // ── Subcuentas ──
  private setupSubaccountWatch(accountControl: string, subControl: string) {
    this.docForm.get(accountControl)?.valueChanges.subscribe((code) => {
      this.docForm.patchValue({ [subControl]: '' }, { emitEvent: false });
      this.loadSubaccounts(code);
    });
  }
  private setupItemSubaccountWatch(g: FormGroup, accountControl: string, subControl: string) {
    g.get(accountControl)?.valueChanges.subscribe((code) => {
      g.patchValue({ [subControl]: '' }, { emitEvent: false });
      this.loadSubaccounts(code);
    });
  }
  
  subaccountsFor(code: string) {
    return this.subaccountsMap()[code] ?? [];
  }

  private static readonly NO_SUBS: Subaccount[] = [];
  itemSubaccountsFor(item: FormGroup, code: string) {
    return this.subaccountsMap()[code] ?? AssetDocumentFormComponent.NO_SUBS;
  }

  isLedgerAccount(code: string) {
    return /^\d{3}$/.test(code);
  }
  assetAccounts() {
    return this.accounts().filter((a) => this.isLedgerAccount(a.code) && a.code.startsWith('24'));
  }
  movementAccounts() {
    return this.accounts().filter((a) => this.isLedgerAccount(a.code));
  }

  // ── Proveedor autocomplete + alta inline ──
  onSupplierSearch(term: string) {
    this.supplierSearchTerm = term;
    this.docForm.get('supplierSearch')?.setValue(term);
    const lower = term.toLowerCase();
    this.filteredSuppliers = this.allSuppliers.filter((s: any) =>
      s.businessName?.toLowerCase().includes(lower) ||
      s.tradeName?.toLowerCase().includes(lower) ||
      s.supplierCode?.toLowerCase().includes(lower),
    ).slice(0, 8);
    this.showSupplierDropdown = !!term.trim();
  }

    selectSupplier(s: any) {
    const name = s?.tradeName || s?.businessName || '';
    this.supplierSearchTerm = name;
    this.docForm.patchValue({ supplierSearch: name, supplierId: s?.id || '' });
    this.showSupplierDropdown = false;
  }
  hideSupplierDropdown() {
    setTimeout(() => { this.showSupplierDropdown = false; }, 200);
  }

  isSupplierModalOpen = false;
  isSavingSupplier = false;
  newSupplierForm: any = this.emptySupplierForm();
  private emptySupplierForm() {
    return { reeupCode: '', businessName: '', tradeName: '', nit: '', ircc: '', province: '', country: 'Cuba', contactPhone: '', contactEmail: '', address: '', city: '' };
  }
  createSupplierInline() {
    this.newSupplierForm = this.emptySupplierForm();
    this.newSupplierForm.businessName = this.supplierSearchTerm.trim();
    this.showSupplierDropdown = false;
    this.isSupplierModalOpen = true;
  }

  saveSupplierInline() {
    const businessName = this.newSupplierForm.businessName?.trim();
    if (!businessName || this.isSavingSupplier) return;
    const payload = Object.fromEntries(
      Object.entries({ ...this.newSupplierForm, businessName })
        .filter(([, v]) => v !== '' && v !== null && v !== undefined)
        .map(([k, v]) => [k, typeof v === 'string' ? (v as string).trim() : v]),
    );
      this.isSavingSupplier = true;
    this.suppliersService.create(payload).subscribe({
      next: (res: any) => {
        this.isSavingSupplier = false;
        const created = res?.data ?? res;
        // Diferir al siguiente tick: evita NG0100 al cerrar el modal
        // y actualizar el formulario dentro del mismo ciclo de CD.
        setTimeout(() => {
          this.isSupplierModalOpen = false;
          if (created?.id) {
            this.allSuppliers.push(created);
            this.selectSupplier(created);
            this.notificationService.showSuccess(`Proveedor "${created.businessName || businessName}" creado`);
          } else {
            this.notificationService.showError('Proveedor creado pero no se pudo seleccionar');
          }
        });
      },
      error: (err) => {
        this.isSavingSupplier = false;
        const msg = err?.error?.message;
        this.notificationService.showError(Array.isArray(msg) ? msg.join(', ') : msg || 'Error al crear proveedor');
      },
    });  
  }

  // ── Carga para edición ──
  private loadDocument(id: number) {
    this.isLoading.set(true);
    this.fixedAssetsService.getAssetDocument(id).subscribe({
      next: ({ document, assets }) => {
        this.isEditMode.set(true);
        this.editingDocumentNumber.set(document.documentNumber);
        this.docForm.patchValue({
          acquisitionType: document.acquisitionType as AcquisitionConcept,
          comment: document.comment || '',
          documentRef: document.documentRef || '',
          currency: document.currency,
          exchangeRate: Number(document.exchangeRate) || 1,
          counterpartAccountCode: document.counterpartAccountCode || '',
          supplierSearch: document.supplierName || '',
          supplierId: document.supplierId || '',
        });
        this.items.clear();
        for (const a of assets) {
          const g = this.buildItemForm();
          g.patchValue({
            assetCode: a.assetCode,
            name: a.name,
            description: a.description || '',
            groupNumber: a.groupNumber,
            subgroup: a.subgroup || '',
            subgroupDetail: a.subgroupDetail || '',
            acquisitionValue: Number(a.acquisitionValue),
            acquisitionDate: a.acquisitionDate?.substring(0, 10),
            openingDate: a.openingDate?.substring(0, 10) || '',
            openingAccumulatedDepreciation: Number(a.openingAccumulatedDepreciation) || 0,
            location: a.location || '',
            areaId: a.areaId,
            costCenterId: a.costCenterId || '',
            responsiblePerson: a.responsiblePerson || '',
            assetAccountCode: a.assetAccountCode || '',
          });
          this.items.push(g);
        }
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
        this.notificationService.showError('Error al cargar el documento');
      },
    });
  }

  // ── Submit ──
  submit() {
    if (this.docForm.invalid || this.items.length === 0) {
      this.notificationService.showError('Completa el encabezado y al menos un activo');
      return;
    }
    const isOpening = this.docForm.value.acquisitionType === 'carga_inicial';
    const payload: CreateAssetDocumentPayload = {
      acquisitionType: this.docForm.value.acquisitionType,
      supplierId: this.docForm.value.supplierId || undefined,
      documentRef: this.docForm.value.documentRef || undefined,
      comment: this.docForm.value.comment || undefined,
      currency: this.docForm.value.currency,
      exchangeRate: this.docForm.value.currency === 'USD' ? Number(this.docForm.value.exchangeRate) : undefined,
      counterpartAccountCode: this.docForm.value.counterpartSubaccountCode || this.docForm.value.counterpartAccountCode || undefined,
      items: this.items.controls.map((g) => {
        const v = g.getRawValue();
        const isOpeningItem = isOpening;
        return {
          assetCode: v.assetCode,
          name: v.name,
          description: v.description || undefined,
          groupNumber: +v.groupNumber,
          subgroup: v.subgroup,
          subgroupDetail: v.subgroupDetail || undefined,
          acquisitionValue: +v.acquisitionValue,
          acquisitionDate: v.acquisitionDate,
          openingDate: isOpeningItem ? v.openingDate || undefined : undefined,
          openingAccumulatedDepreciation: isOpeningItem ? Number(v.openingAccumulatedDepreciation || 0) : undefined,
          location: v.location || undefined,
          areaId: v.areaId ? +v.areaId : undefined,
          employeeId: undefined,
          costCenterId: v.costCenterId || undefined,
          responsiblePerson: v.responsiblePerson || undefined,
          assetAccountCode: v.assetSubaccountCode || v.assetAccountCode || undefined,
        } as AssetDocumentItem;
      }),
    };

    this.isLoading.set(true);
    const req$ = this.isEditMode() && this.documentId
      ? this.fixedAssetsService.updateAssetDocument(this.documentId, payload)
      : this.fixedAssetsService.createAssetDocument(payload);

    req$.subscribe({
      next: (res: any) => {
        this.isLoading.set(false);
        const num = res?.document?.documentNumber || res?.documentNumber;
        this.notificationService.showSuccess(
          this.isEditMode()
            ? `Documento ${num ?? ''} actualizado (anterior anulado)`
            : `Documento ${num ?? ''} registrado correctamente`,
        );
        this.savedEvent.emit();
        this.close();
      },
      error: (err) => {
        this.isLoading.set(false);
        const msg = err?.error?.message;
        this.notificationService.showError(Array.isArray(msg) ? msg[0] : msg || 'Error al guardar el documento');
      },
    });
  }

  close() {
    this.isEditMode.set(false);
    this.editingDocumentNumber.set('');
    this.closeEvent.emit();
  }
}