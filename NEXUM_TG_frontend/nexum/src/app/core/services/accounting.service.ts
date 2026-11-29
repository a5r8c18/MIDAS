import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';


/** Orientación del papel en los informes exportados a PDF. */
export type ReportOrientation = 'portrait' | 'landscape';

/** Opciones comunes a todos los informes contables. */
export interface ReportOptions {
  /** Incluye comprobantes en borrador (sin contabilizar). */
  includeDrafts?: boolean;
  /** Excluye los asientos de cierre del ejercicio. */
  beforeClosing?: boolean;
  /** Agrupa por cuenta de mayor, sin desglosar subcuentas. */
  accountsOnly?: boolean;
  /** Orientación del PDF generado. Por defecto vertical. */
  orientation?: ReportOrientation;
}

export interface Elemento {
  id: string;
  companyId: number;
  entryNumber: string;
  date: string;
  description: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  subaccountCode?: string | null;
  subaccountName?: string | null;
  element: string;
  elementDescription?: string | null;
  debit: number;
  credit: number;
  lineDescription?: string | null;
  costCenterId?: string | null;
  costCenter?: CostCenter;
  reference?: string | null;
  type: string;
  status: 'draft' | 'posted' | 'cancelled';
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Account {
  id: string;
  companyId: number;
  code: string;
  name: string;
  description: string | null;
  type: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  nature: 'deudora' | 'acreedora';
  level: number;
  groupNumber: string | null;
  parentCode: string | null;
  parentAccountId: string | null;
  balance: number;
  isActive: boolean;
  allowsMovements: boolean;
  createdAt: string;
  updatedAt: string;
  children?: Account[];
}

export interface AccountFilters {
  type?: string;
  search?: string;
  nature?: string;
  level?: string;
  groupNumber?: string;
  activeOnly?: string;
}

export interface ExpenseType {
  id: string;
  companyId: number;
  code: string;
  name: string;
  description?: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AccountStatistics {
  total: number;
  active: number;
  inactive: number;
  byType: Record<string, number>;
  byNature: Record<string, number>;
  byLevel: Record<number, number>;
}

/** Catálogo global de subelementos de gasto (clasificador cubano, 5 dígitos). */
export type SubelementCategory =
  | 'inventory'
  | 'fuel'
  | 'energy'
  | 'personnel'
  | 'depreciation'
  | 'services'
  | 'transfers';

export interface Subelement {
  id: string;
  companyId: number | null;
  /** Código de 5 dígitos, ej. '50100'. El elemento (3 dígitos) se deriva: '50100' → '500'. */
  code: string;
  name: string;
  category: SubelementCategory;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}


export interface Subaccount {
  id: string;
  companyId: number;
  accountId: string;
  account?: Account;
  code: string;
  name: string;
  subaccountCode?: string;
  subaccountName?: string;
  description: string | null;
  type: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  nature: 'deudora' | 'acreedora';
  balance: number;
  isActive: boolean;
  allowsMovements: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SubaccountStatistics {
  total: number;
  active: number;
  inactive: number;
  byAccount: Record<string, number>;
}

export interface ComprobanteOperacion {
  id: string;
  companyId: number;
  date: string;
  reference?: string;
  description: string;
  type: 'factura' | 'recibo' | 'nota_debito' | 'nota_credito' | 'nomina' | 'contrato' | 'certificado' | 'informe' | 'otro';
  status: 'draft' | 'posted' | 'cancelled';
  totalAmount: number;
  documentNumber?: string;
  issuer?: string;
  receiver?: string;
  entries: any[];
  createdAt: string;
  updatedAt: string;
}

export interface CostCenter {
  id: string;
  companyId: number;
  code: string;
  name: string;
  description: string | null;
  type: 'production' | 'administrative' | 'sales' | 'maintenance' | 'research' | 'marketing' | 'general';
  manager: string | null;
  budget: number;
  expenseAccountCode: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CostCenterFilters {
  type?: string;
  search?: string;
  activeOnly?: string;
}

export interface CostCenterStatistics {
  total: number;
  active: number;
  byType: Record<string, number>;
  totalBudget: number;
}

export interface Voucher {
  id: string;
  companyId: number;
  voucherNumber: string;
  date: string;
  description: string;
  type: 'factura' | 'recibo' | 'nota_debito' | 'nota_credito' | 'nomina' | 'depreciacion' | 'ajuste' | 'apertura' | 'cierre' | 'otro';
  status: 'draft' | 'posted' | 'cancelled';
  totalAmount: number;
  sourceModule: 'inventory' | 'invoices' | 'fixed-assets' | 'hr' | 'manual';
  sourceDocumentId: string | null;
  reference: string | null;
  periodId: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  lines: VoucherLineItem[];
}

export interface VoucherLineItem {
  id: string;
  voucherId: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  subaccountCode?: string | null;
  subaccountName?: string | null;
  element?: string | null;
  elementName?: string | null;
  subelement?: string | null;
  subelementName?: string | null;
  debit: number;
  credit: number;
  description: string | null;
  costCenterId: string | null;
  costCenter?: CostCenter;
  areaId?: number | null;
  area?: { id: number; name: string } | null;
  reference: string | null;
  lineOrder: number;
  voucher?: Voucher;
}

export interface VoucherFilters {
  status?: string;
  type?: string;
  dateFrom?: string;
  dateTo?: string;
  sourceModule?: string;
  search?: string;
}

export interface VoucherLineFilters {
  accountCode?: string;
  costCenterId?: string;
  fromDate?: string;
  toDate?: string;
  voucherId?: string;
  search?: string;
}

export interface VoucherStatistics {
  total: number;
  totalAmount: number;
  byStatus: Record<string, number>;
  byType: Record<string, number>;
  bySource: Record<string, number>;
}

export interface VoucherLineStatistics {
  totalLines: number;
  totalDebit: number;
  totalCredit: number;
  balance: number;
}

export interface FiscalYear {
  id: string;
  companyId: number;
  name: string;
  startDate: string;
  endDate: string;
  status: 'open' | 'closed';
  periods: AccountingPeriod[];
  createdAt: string;
  updatedAt: string;
}

export interface AccountingPeriod {
  id: string;
  companyId: number;
  fiscalYearId: string;
  name: string;
  month: number;
  year: number;
  startDate: string;
  endDate: string;
  status: 'open' | 'closed';
  closedAt: string | null;
  closedBy: string | null;
}

export interface AccountElement {
  type: string;
  label: string;
  nature: string;
  accountCount: number;
  activeCount: number;
  totalBalance: number;
  accounts: Account[];
}

export interface ReportFilters {
  type?: string;
  fromDate?: string;
  toDate?: string;
  accountCode?: string;
  asOfDate?: string;
}

@Injectable({ providedIn: 'root' })
export class AccountingService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/accounting`;

  // ── Accounts (Chart of Accounts) ──

  getAccounts(filters?: {
    type?: string;
    search?: string;
    nature?: string;
    level?: string;
    groupNumber?: string;
    activeOnly?: string;
    allowsMovements?: string;
  }) {
    const params: any = {};
    if (filters?.type) params.type = filters.type;
    if (filters?.search) params.search = filters.search;
    if (filters?.nature) params.nature = filters.nature;
    if (filters?.level) params.level = filters.level;
    if (filters?.groupNumber) params.groupNumber = filters.groupNumber;
    if (filters?.activeOnly) params.activeOnly = filters.activeOnly;
    if (filters?.allowsMovements) params.allowsMovements = filters.allowsMovements;
    return this.http.get<Account[]>(`${this.baseUrl}/accounts`, { params });
  }

  getAccountsByParentCode(parentCode: string) {
    return this.http.get<Account[]>(`${this.baseUrl}/accounts/${parentCode}/subaccounts`);
  }

  

  getAccountStatistics() {
    return this.http.get<AccountStatistics>(`${this.baseUrl}/accounts/statistics`);
  }

  createAccount(data: Partial<Account>) {
    return this.http.post<Account>(`${this.baseUrl}/accounts`, data);
  }

  seedChartOfAccounts(type: 'state' | 'non-state' = 'state') {
    return this.http.post<{
      existing: number;
      toInsert: number;
      toUpdate: number;
      totalInSeed: number;
      inserted: number;
      updated: number;
    }>(`${this.baseUrl}/accounts/seed-2016`, { type });
  }

  createSubaccount(data: {
    accountId: string;
    subaccountCode: string;
    subaccountName: string;
    description?: string;
  }) {
    return this.http.post<Subaccount>(`${this.baseUrl}/subaccounts`, data);
  }

  getSubaccounts(accountId?: string) {
    const params: any = {};
    if (accountId) params.accountId = accountId;
    return this.http.get<Subaccount[]>(`${this.baseUrl}/subaccounts`, { params });
  }

  getSubaccountsByAccount(accountId: string) {
    return this.http.get<Subaccount[]>(`${this.baseUrl}/subaccounts/${accountId}`);
  }

  getSubaccountStatistics() {
    return this.http.get<SubaccountStatistics>(`${this.baseUrl}/subaccounts/statistics`);
  }

  getSubaccount(id: string) {
    return this.http.get<Subaccount>(`${this.baseUrl}/subaccounts/${id}`);
  }

  updateSubaccount(id: string, data: Partial<Subaccount>) {
    return this.http.put<Subaccount>(`${this.baseUrl}/subaccounts/${id}`, data);
  }

  toggleSubaccountActive(id: string) {
    return this.http.patch<Subaccount>(`${this.baseUrl}/subaccounts/${id}/toggle-active`, {});
  }

  deleteSubaccount(id: string) {
    return this.http.delete(`${this.baseUrl}/subaccounts/${id}`);
  }

  updateAccount(id: string, data: Partial<Account>) {
    return this.http.put<Account>(`${this.baseUrl}/accounts/${id}`, data);
  }

  deleteAccount(id: string) {
    return this.http.delete(`${this.baseUrl}/accounts/${id}`);
  }

  // ── Vouchers (Comprobantes) ──

  getVouchers(filters?: VoucherFilters) {
    const params: any = {};
    if (filters?.status) params.status = filters.status;
    if (filters?.type) params.type = filters.type;
    if (filters?.dateFrom) params.fromDate = filters.dateFrom;
    if (filters?.dateTo) params.toDate = filters.dateTo;
    if (filters?.sourceModule) params.sourceModule = filters.sourceModule;
    if (filters?.search) params.search = filters.search;
    return this.http.get<Voucher[]>(`${this.baseUrl}/vouchers`, { params });
  }

  getPendingVouchers() {
    return this.http.get<Voucher[]>(`${this.baseUrl}/accounting/pending`);
  }

  getVoucherStatistics() {
    return this.http.get<VoucherStatistics>(`${this.baseUrl}/vouchers/statistics`);
  }

  getVoucher(id: string) {
    return this.http.get<Voucher>(`${this.baseUrl}/vouchers/${id}`);
  }

  /** Pantalla y documento del módulo que generó el comprobante. */
  getVoucherOrigin(id: string) {
    return this.http.get<{
      module: string;
      label: string;
      route: string;
      queryParams?: Record<string, string>;
      /** 'voucher': mostrar el propio comprobante (p. ej. cobros) en lugar de navegar. */
      display?: 'voucher';
    }>(`${this.baseUrl}/vouchers/${id}/origin`);
  }

  createVoucher(data: any) {
    return this.http.post<Voucher>(`${this.baseUrl}/vouchers`, data);
  }

  updateVoucher(id: string, data: any) {
    return this.http.put<Voucher>(`${this.baseUrl}/vouchers/${id}`, data);
  }

  updateVoucherStatus(id: string, status: string) {
    return this.http.put<Voucher>(`${this.baseUrl}/vouchers/${id}/status`, { status });
  }

  updateVouchersStatus(ids: string[], status: string) {
    return this.http.put<{ processed: number; failed: number; errors: { id: string; error: string }[]; status: string }>(
      `${this.baseUrl}/vouchers/batch/status`,
      { ids, status },
    );
  }

  deleteVoucher(id: string) {
    return this.http.delete(`${this.baseUrl}/vouchers/${id}`);
  }

  // ── Voucher Lines (Partidas) ──

  getVoucherLines(filters?: VoucherLineFilters) {
    const params: any = {};
    if (filters?.accountCode) params.accountCode = filters.accountCode;
    if (filters?.costCenterId) params.costCenterId = filters.costCenterId;
    if (filters?.fromDate) params.fromDate = filters.fromDate;
    if (filters?.toDate) params.toDate = filters.toDate;
    if (filters?.voucherId) params.voucherId = filters.voucherId;
    if (filters?.search) params.search = filters.search;
    return this.http.get<VoucherLineItem[]>(`${this.baseUrl}/voucher-lines`, { params });
  }

  getVoucherLineStatistics() {
    return this.http.get<VoucherLineStatistics>(`${this.baseUrl}/voucher-lines/statistics`);
  }

  // ── Cost Centers ──

  getCostCenters(filters?: CostCenterFilters) {
    const params: any = {};
    if (filters?.type) params.type = filters.type;
    if (filters?.search) params.search = filters.search;
    if (filters?.activeOnly) params.activeOnly = filters.activeOnly;
    return this.http.get<CostCenter[]>(`${this.baseUrl}/cost-centers`, { params });
  }

    // ── Subelementos de gasto (clasificador cubano) ──

  getSubelements(filters?: { activeOnly?: boolean; search?: string }) {
    const params: any = {};
    if (filters?.activeOnly) params.activeOnly = 'true';
    if (filters?.search) params.search = filters.search;
    return this.http.get<Subelement[]>(`${this.baseUrl}/subelements`, { params });
  }

  
  getCostCenterStatistics() {
    return this.http.get<CostCenterStatistics>(`${this.baseUrl}/cost-centers/statistics`);
  }

  createCostCenter(data: Partial<CostCenter>) {
    return this.http.post<CostCenter>(`${this.baseUrl}/cost-centers`, data);
  }

  updateCostCenter(id: string, data: Partial<CostCenter>) {
    return this.http.put<CostCenter>(`${this.baseUrl}/cost-centers/${id}`, data);
  }

  deleteCostCenter(id: string) {
    return this.http.delete(`${this.baseUrl}/cost-centers/${id}`);
  }

  // ── Fiscal Years ──

  getFiscalYears() {
    return this.http.get<FiscalYear[]>(`${this.baseUrl}/fiscal-years`);
  }

  getFiscalYear(id: string) {
    return this.http.get<FiscalYear>(`${this.baseUrl}/fiscal-years/${id}`);
  }

  createFiscalYear(data: { name: string; startDate: string; endDate: string }) {
    return this.http.post<FiscalYear>(`${this.baseUrl}/fiscal-years`, data);
  }

  closeFiscalYear(id: string) {
    return this.http.patch<FiscalYear>(`${this.baseUrl}/fiscal-years/${id}/close`, {});
  }

  // ── Accounting Periods ──

  getPeriods(fiscalYearId?: string) {
    const params: any = {};
    if (fiscalYearId) params.fiscalYearId = fiscalYearId;
    return this.http.get<AccountingPeriod[]>(`${this.baseUrl}/periods`, { params });
  }

  closePeriod(id: string) {
    return this.http.patch<AccountingPeriod>(`${this.baseUrl}/periods/${id}/close`, {});
  }

  reopenPeriod(id: string) {
    return this.http.patch<AccountingPeriod>(`${this.baseUrl}/periods/${id}/reopen`, {});
  }

  // ── Elements (Agrupación por Tipo) ──

  getElements() {
    return this.http.get<AccountElement[]>(`${this.baseUrl}/elements`);
  }

  // ── Generated Reports CRUD ──

  getGeneratedReports() {
    return this.http.get<any[]>(`${this.baseUrl}/reports/generated`);
  }

  saveGeneratedReport(reportData: any) {
    return this.http.post<any>(`${this.baseUrl}/reports/generated`, reportData);
  }

  deleteGeneratedReport(reportId: string) {
    return this.http.delete<any>(`${this.baseUrl}/reports/generated/${reportId}`);
  }

  // ── Reports (Informes Contables) ──

  /** Construye los query params comunes de los informes contables. */
  private reportParams(
    dates: { fromDate?: string; toDate?: string; asOfDate?: string },
    options?: ReportOptions,
  ) {
    const params: any = {};
    if (dates.fromDate) params.fromDate = dates.fromDate;
    if (dates.toDate) params.toDate = dates.toDate;
    if (dates.asOfDate) params.asOfDate = dates.asOfDate;
    if (options?.includeDrafts) params.includeDrafts = 'true';
    if (options?.beforeClosing) params.beforeClosing = 'true';
    if (options?.accountsOnly) params.accountsOnly = 'true';
    if (options?.orientation) params.orientation = options.orientation;
    return params;
  }

  getTrialBalance(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.http.get<any[]>(`${this.baseUrl}/reports/trial-balance`, {
      params: this.reportParams({ fromDate, toDate }, options),
    });
  }

  getBalanceSheet(asOfDate?: string, options?: ReportOptions) {
    return this.http.get<any>(`${this.baseUrl}/reports/balance-sheet`, {
      params: this.reportParams({ asOfDate }, options),
    });
  }

  getIncomeStatement(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.http.get<any>(`${this.baseUrl}/reports/income-statement`, {
      params: this.reportParams({ fromDate, toDate }, options),
    });
  }

  getExpenseBreakdown(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.http.get<any>(`${this.baseUrl}/reports/expense-breakdown`, {
      params: this.reportParams({ fromDate, toDate }, options),
    });
  }

  getGeneralLedger(accountCode: string, fromDate?: string, toDate?: string) {
    const params: any = { accountCode };
    if (fromDate) params.fromDate = fromDate;
    if (toDate) params.toDate = toDate;
    return this.http.get<any>(`${this.baseUrl}/reports/general-ledger`, { params });
  }

  getAccountHistory(accountCode: string, subaccountCode?: string, includeDrafts = false) {
    const params: any = { accountCode };
    if (subaccountCode) params.subaccountCode = subaccountCode;
    if (includeDrafts) params.includeDrafts = 'true';
    return this.http.get<any>(`${this.baseUrl}/reports/account-history`, { params });
  }

  getGeneralJournal(fromDate?: string, toDate?: string) {
    const params: any = {};
    if (fromDate) params.fromDate = fromDate;
    if (toDate) params.toDate = toDate;
    return this.http.get<any>(`${this.baseUrl}/reports/general-journal`, { params });
  }

  getCostCenterAnalysis(fromDate?: string, toDate?: string) {
    const params: any = {};
    if (fromDate) params.fromDate = fromDate;
    if (toDate) params.toDate = toDate;
    return this.http.get<any[]>(`${this.baseUrl}/reports/cost-center-analysis`, { params });
  }

  getFinancialKPIs() {
    return this.http.get<any>(`${this.baseUrl}/kpis`);
  }

  // ── Modelos SIEN (5920 … 5924 y flujo de efectivo) ──

  /** Descarga un modelo SIEN aplicando los filtros activos del informe. */
  private exportSien(
    modelo: string,
    formato: 'pdf' | 'excel',
    dates: { fromDate?: string; toDate?: string; asOfDate?: string },
    options?: ReportOptions,
  ) {
    return this.http.get(
      `${this.baseUrl}/reports/${modelo}/export/${formato}`,
      {
        params: this.reportParams(dates, options),
        responseType: 'blob',
      },
    );
  }

  exportModelo5920Excel(asOfDate?: string, options?: ReportOptions) {
    return this.exportSien('modelo-5920', 'excel', { asOfDate }, options);
  }

  exportModelo5920Pdf(asOfDate?: string, options?: ReportOptions) {
    return this.exportSien('modelo-5920', 'pdf', { asOfDate }, options);
  }

  exportModelo5921Excel(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.exportSien('modelo-5921', 'excel', { fromDate, toDate }, options);
  }

  exportModelo5921Pdf(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.exportSien('modelo-5921', 'pdf', { fromDate, toDate }, options);
  }

  exportModelo5922Pdf(asOfDate?: string, options?: ReportOptions) {
    return this.exportSien('modelo-5922', 'pdf', { asOfDate }, options);
  }

  exportModelo5923Pdf(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.exportSien('modelo-5923', 'pdf', { fromDate, toDate }, options);
  }

  exportModelo5924Pdf(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.exportSien('modelo-5924', 'pdf', { fromDate, toDate }, options);
  }

  exportModelo5924Excel(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.exportSien('modelo-5924', 'excel', { fromDate, toDate }, options);
  }

  exportFlujoEfectivoPdf(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.exportSien(
      'flujo-efectivo',
      'pdf',
      { fromDate, toDate },
      options,
    );
  }

  exportTrialBalanceExcel(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.http.get(`${this.baseUrl}/reports/trial-balance/export/excel`, {
      params: this.reportParams({ fromDate, toDate }, options),
      responseType: 'blob',
    });
  }

  exportTrialBalancePdf(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.http.get(`${this.baseUrl}/reports/trial-balance/export/pdf`, {
      params: this.reportParams({ fromDate, toDate }, options),
      responseType: 'blob',
    });
  }

  exportBalanceSheetExcel(asOfDate?: string, options?: ReportOptions) {
    return this.http.get(`${this.baseUrl}/reports/balance-sheet/export/excel`, {
      params: this.reportParams({ asOfDate }, options),
      responseType: 'blob',
    });
  }

  exportBalanceSheetPdf(asOfDate?: string, options?: ReportOptions) {
    return this.http.get(`${this.baseUrl}/reports/balance-sheet/export/pdf`, {
      params: this.reportParams({ asOfDate }, options),
      responseType: 'blob',
    });
  }

  exportIncomeStatementExcel(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.http.get(`${this.baseUrl}/reports/income-statement/export/excel`, {
      params: this.reportParams({ fromDate, toDate }, options),
      responseType: 'blob',
    });
  }

  exportIncomeStatementPdf(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.http.get(`${this.baseUrl}/reports/income-statement/export/pdf`, {
      params: this.reportParams({ fromDate, toDate }, options),
      responseType: 'blob',
    });
  }

  exportExpenseBreakdownExcel(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.http.get(`${this.baseUrl}/reports/expense-breakdown/export/excel`, {
      params: this.reportParams({ fromDate, toDate }, options),
      responseType: 'blob',
    });
  }

  exportExpenseBreakdownPdf(
    fromDate?: string,
    toDate?: string,
    options?: ReportOptions,
  ) {
    return this.http.get(`${this.baseUrl}/reports/expense-breakdown/export/pdf`, {
      params: this.reportParams({ fromDate, toDate }, options),
      responseType: 'blob',
    });
  }

  // ================================
  // JOURNAL ENTRIES (Partidas Independientes)
  // ================================

  
  // ================================
  
  // ================================
  // ELEMENTOS (Elementos de Gastos)
  // ================================

  getElementos(filters?: {
    status?: string;
    fromDate?: string;
    toDate?: string;
    accountCode?: string;
    search?: string;
  }) {
    const params: any = {};
    if (filters?.status) params.status = filters.status;
    if (filters?.fromDate) params.fromDate = filters.fromDate;
    if (filters?.toDate) params.toDate = filters.toDate;
    if (filters?.accountCode) params.accountCode = filters.accountCode;
    if (filters?.search) params.search = filters.search;
    return this.http.get<Elemento[]>(`${this.baseUrl}/elementos`, { params });
  }

  getElemento(id: string) {
    return this.http.get<Elemento>(`${this.baseUrl}/elementos/${id}`);
  }

  getElementoStatistics() {
    return this.http.get<any>(`${this.baseUrl}/elementos/statistics`);
  }

  createElemento(data: {
    date: string;
    description: string;
    accountCode: string;
    subaccountCode?: string;
    entryNumber?: string;
    element: string;
    elementDescription?: string;
    debit?: number;
    credit?: number;
    lineDescription?: string;
    costCenterId?: string;
    reference?: string;
    type?: string;
    createdBy?: string;
  }) {
    return this.http.post<Elemento>(`${this.baseUrl}/elementos`, data);
  }

  updateElemento(id: string, data: {
    date?: string;
    description?: string;
    accountCode?: string;
    subaccountCode?: string;
    entryNumber?: string;
    element?: string;
    elementDescription?: string;
    debit?: number;
    credit?: number;
    lineDescription?: string;
    costCenterId?: string;
    reference?: string;
  }) {
    return this.http.put<Elemento>(`${this.baseUrl}/elementos/${id}`, data);
  }

  updateElementoStatus(id: string, status: 'posted' | 'cancelled') {
    return this.http.patch<Elemento>(`${this.baseUrl}/elementos/${id}/status`, { status });
  }

  deleteElemento(id: string) {
    return this.http.delete(`${this.baseUrl}/elementos/${id}`);
  }

  // ================================
  // EXPENSE TYPES (Tipos de Partidas)
  // ================================

  getExpenseTypes() {
    return this.http.get<ExpenseType[]>(`${this.baseUrl}/expense-types`);
  }

  seedExpenseTypes() {
    return this.http.post(`${this.baseUrl}/expense-types/seed`, {});
  }

  createExpenseType(data: { code: string; name: string; description?: string }) {
    return this.http.post<ExpenseType>(`${this.baseUrl}/expense-types`, data);
  }
}
