import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { tenantSelectedGuard } from './core/guards/tenant-selected.guard';
import { companySelectedGuard } from './core/guards/company-selected.guard';
import { permissionsGuard } from './core/guards/permissions.guard';
import { RoleGuard, AdminOnlyGuard, SuperadminOnlyGuard } from './core/guards/role.guard';
import { subscriptionGuard } from './core/guards/subscription.guard';

export const routes: Routes = [
  // Rutas Principales
  {
    path: '',
    loadComponent: () => import('./landing/landing.component').then(m => m.LandingComponent),
    pathMatch: 'full'
  },
  {
    path: 'login',
    loadComponent: () => import('./auth/login/login.component').then(m => m.LoginComponent)
  },
  {
    path: 'tenant-request',
    loadComponent: () => import('./auth/tenant-request/tenant-request.component').then(m => m.TenantRequestComponent)
  },
  {
    path: 'signup',
    loadComponent: () => import('./auth/sign-up/signup.component').then(m => m.SignupComponent)
  },
  {
    path: 'setup-password',
    loadComponent: () => import('./auth/setup-password/setup-password.component').then(m => m.SetupPasswordComponent)
  },
  {
    path: 'mfa-setup',
    loadComponent: () => import('./auth/mfa-setup/mfa-setup.component').then(m => m.MfaSetupComponent),
    canActivate: [authGuard]
  },
  {
    path: 'company-selection',
    loadComponent: () => import('./shared/components/context-selector/company-selector/company-selector.component').then(m => m.CompanySelectorComponent),
    canActivate: [authGuard]
  },
  {
    path: 'subscription-blocked',
    loadComponent: () => import('./auth/subscription-blocked/subscription-blocked.component').then(m => m.SubscriptionBlockedComponent),
    canActivate: [authGuard]
  },
  {
    path: '',
    loadComponent: () => import('./layout/main-layout.component').then(m => m.MainLayoutComponent),
    canActivate: [authGuard, companySelectedGuard, subscriptionGuard],
    children: [
      {
        path: 'dashboard',
        loadComponent: () => import('./dashboard/dashboard.component').then(m => m.DashboardComponent)
      },
      {
        path: 'profile',
        loadComponent: () => import('./profile/profile.component').then(m => m.ProfileComponent)
      },
      // Inventory Module
      {
        path: 'inventory',
        loadComponent: () => import('./modules/inventory/inventory-table.component').then(m => m.InventoryTableComponent)
      },
      {
        path: 'inventory/catalog',
        loadComponent: () => import('./modules/inventory/catalog/catalog.component').then(m => m.CatalogComponent)
      },
      {
        path: 'inventory/reports',
        loadComponent: () => import('./modules/inventory/submodules/reports/reports.component').then(m => m.ReportsComponent)
      },
      {
        path: 'inventory/physical-count',
        loadComponent: () => import('./modules/inventory/physical-count/physical-count.component').then(m => m.PhysicalCountComponent)
      },
      {
        path: 'inventory/material-requests',
        loadComponent: () => import('./modules/inventory/submodules/material-requests/material-requests.component').then(m => m.MaterialRequestsComponent)
      },
      {
        path: 'inventory/warehouse-returns',
        loadComponent: () => import('./modules/inventory/submodules/warehouse-returns/warehouse-returns.component').then(m => m.WarehouseReturnsComponent)
      },
      {
        path: 'inventory/analytics',
        loadComponent: () => import('./modules/inventory/analytics/analytics.component').then(m => m.InventoryAnalyticsComponent)
      },
      {
        path: 'inventory/suppliers',
        redirectTo: '/settings/suppliers'
      },
            {
        path: 'inventory/warehouses',
        loadComponent: () => import('./modules/inventory/submodules/warehouses/warehouse-list/warehouse-list.component').then(m => m.WarehouseListComponent)
      },
      {
        path: 'inventory/warehouses/new',
        loadComponent: () => import('./modules/inventory/submodules/warehouses/warehouse-form/warehouse-form.component').then(m => m.WarehouseFormComponent)
      },
      {
        path: 'inventory/warehouses/:id/edit',
        loadComponent: () => import('./modules/inventory/submodules/warehouses/warehouse-form/warehouse-form.component').then(m => m.WarehouseFormComponent)
      },
      {
        path: 'inventory/stock-limits',
        loadComponent: () => import('./modules/inventory/submodules/stock-limits/stock-limits-list/stock-limits-list.component').then(m => m.StockLimitsListComponent)
      },
      {
        path: 'inventory/stock-limits/new',
        loadComponent: () => import('./modules/inventory/submodules/stock-limits/stock-limits-form/stock-limits-form.component').then(m => m.StockLimitsFormComponent)
      },
      {
        path: 'inventory/stock-limits/:id/edit',
        loadComponent: () => import('./modules/inventory/submodules/stock-limits/stock-limits-form/stock-limits-form.component').then(m => m.StockLimitsFormComponent)
      },
      {
        path: 'inventory/movements',
        loadComponent: () => import('./modules/inventory/submodules/movements/movements-list.component').then(m => m.MovementsListComponent)
      },
      {
        path: 'inventory/history/:productCode',
        loadComponent: () => import('./modules/inventory/submodules/movements/product-history/product-history.component').then(m => m.ProductHistoryComponent)
      },
      {
        path: 'inventory/subledger/:warehouseId/:productCode',
        loadComponent: () => import('./modules/inventory/submodules/subledger/subledger.component').then(m => m.SubledgerComponent)
      },
      {
        path: 'inventory/entry/new',
        loadComponent: () => import('./modules/inventory/submodules/movements/entry-page/entry-page.component').then(m => m.EntryPageComponent)
      },
      {
        path: 'inventory/exit/new',
        loadComponent: () => import('./modules/inventory/submodules/movements/exit-page/exit-page.component').then(m => m.ExitPageComponent)
      },
      {
        path: 'inventory/purchase-orders',
        loadComponent: () => import('./modules/inventory/purchase-orders/purchase-orders.component').then(m => m.PurchaseOrdersComponent)
      },
      {
        path: 'inventory/purchases/:id/invoice',
        loadComponent: () => import('./modules/inventory/purchase-invoice/purchase-invoice.component').then(m => m.PurchaseInvoiceComponent)
      },
      {
        path: 'inventory/purchases/:id/reconcile',
        loadComponent: () => import('./modules/inventory/purchase-reconcile/purchase-reconcile.component').then(m => m.PurchaseReconcileComponent)
      },
      // Finance Module
      {
        path: 'finance/working-capital',
        loadComponent: () => import('./modules/finance/working-capital/working-capital.component').then(m => m.WorkingCapitalComponent)
      },
      {
        path: 'finance',
        loadComponent: () => import('./modules/finance/finance-dashboard.component').then(m => m.FinanceDashboardComponent)
      },
      {
        path: 'finance/receivables',
        loadComponent: () => import('./modules/finance/receivables/receivables.component').then(m => m.ReceivablesComponent)
      },
      {
        path: 'finance/payables',
        loadComponent: () => import('./modules/finance/payables/payables.component').then(m => m.PayablesComponent)
      },
      {
        path: 'finance/banks',
        loadComponent: () => import('./modules/finance/banks/banks.component').then(m => m.BanksComponent)
      },
      {
        path: 'finance/banks/income',
        loadComponent: () => import('./modules/finance/bank-transactions/bank-transactions.component').then(m => m.BankTransactionsComponent),
        data: { type: 'income' }
      },
      {
        path: 'finance/banks/expense',
        loadComponent: () => import('./modules/finance/bank-transactions/bank-transactions.component').then(m => m.BankTransactionsComponent),
        data: { type: 'expense' }
      },
      {
        path: 'finance/cash',
        loadComponent: () => import('./modules/finance/cash/cash.component').then(m => m.CashComponent)
      },
      {
        path: 'finance/cash/income',
        loadComponent: () => import('./modules/finance/cash-movements/cash-movements.component').then(m => m.CashMovementsComponent),
        data: { type: 'income' }
      },
      {
        path: 'finance/cash/expense',
        loadComponent: () => import('./modules/finance/cash-movements/cash-movements.component').then(m => m.CashMovementsComponent),
        data: { type: 'expense' }
      },
      {
        path: 'finance/advance-collections',
        loadComponent: () => import('./modules/finance/bank-transactions/bank-transactions.component').then(m => m.BankTransactionsComponent),
        data: { type: 'income', concept: '26' }
      },
      {
        path: 'finance/advance-payments',
        loadComponent: () => import('./modules/finance/bank-transactions/bank-transactions.component').then(m => m.BankTransactionsComponent),
        data: { type: 'expense', concept: '27' }
      },
      {
        path: 'finance/payments',
        loadComponent: () => import('./modules/finance/payments/payments.component').then(m => m.PaymentsComponent)
      },
      {
        path: 'finance/bank-reconciliation',
        loadComponent: () => import('./modules/finance/bank-reconciliation/bank-reconciliation.component').then(m => m.BankReconciliationComponent)
      },
      {
        path: 'finance/reports',
        loadComponent: () => import('./modules/finance/reports/reports.component').then(m => m.FinanceReportsComponent)
      },
          {
        path: 'finance/currency-revaluations',
        loadComponent: () => import('./modules/finance/currency-revaluations/currency-revaluations.component').then(m => m.CurrencyRevaluationsComponent)
      },  
      // Billing Module
      {
        path: 'billing/invoices',
        loadComponent: () => import('./modules/invoices/invoices.component').then(m => m.InvoicesComponent),
        canActivate: [RoleGuard]
      },
      {
        path: 'billing/fixed-assets',
        loadComponent: () => import('./modules/fixed-assets/fixed-assets.component').then(m => m.FixedAssetsComponent),
        data: { tab: 'assets' }
      },
      {
        path: 'billing/fixed-assets/areas',
        loadComponent: () => import('./modules/fixed-assets/submodules/areas/areas.component').then(m => m.AreasComponent)
      },
      {
        path: 'billing/fixed-assets/reports',
        loadComponent: () => import('./modules/fixed-assets/submodules/reports/reports.component').then(m => m.FixedAssetsReportsComponent)
      },
            {
        path: 'billing/fixed-assets/reports/movements',
        loadComponent: () => import('./modules/fixed-assets/submodules/documents/documents.component').then(m => m.FixedAssetsDocumentsComponent)
      },
      {
        path: 'billing/fixed-assets/reports/depreciation',
        loadComponent: () => import('./modules/fixed-assets/submodules/depreciation/depreciation.component').then(m => m.DepreciationReportComponent)
      },
      // Accounting Module
      {
        path: 'accounting',
        loadComponent: () => import('./modules/accounting/submodules/journal-entries/journal-entries.component').then(m => m.JournalEntriesComponent)
      },
      {
        path: 'accounting/pending',
        loadComponent: () => import('./modules/accounting/submodules/pending-vouchers/pending-vouchers.component').then(m => m.PendingVouchersComponent)
      },
      {
        path: 'accounting/reports',
        loadComponent: () => import('./modules/accounting/submodules/reports/reports.component').then(m => m.ReportsComponent)
      },
      {
        path: 'accounting/reports/:tab',
        loadComponent: () => import('./modules/accounting/submodules/reports/reports.component').then(m => m.ReportsComponent)
      },
      {
        path: 'accounting/accounts',
        loadComponent: () => import('./modules/accounting/submodules/accounts/accounts.component').then(m => m.AccountsComponent)
      },
            {
        path: 'accounting/elementos',
        loadComponent: () => import('./modules/accounting/submodules/elementos/elementos.component').then(m => m.ElementosComponent)
      },
      {
        path: 'accounting/cost-centers',
        loadComponent: () => import('./modules/accounting/submodules/cost-centers/cost-centers.component').then(m => m.CostCentersComponent)
      },
      {
        path: 'accounting/fiscal-years',
        loadComponent: () => import('./modules/accounting/submodules/fiscal-years/fiscal-years.component').then(m => m.FiscalYearsComponent)
      },
      {
        path: 'accounting/budget',
        loadComponent: () => import('./modules/accounting/submodules/budget/budget.component').then(m => m.BudgetComponent)
      },
      {
        path: 'accounting/history',
        loadComponent: () => import('./modules/accounting/submodules/history/history.component').then(m => m.HistoryComponent)
      },
      // HR Module
      {
        path: 'hr',
        redirectTo: 'hr/employees',
        pathMatch: 'full'
      },
      {
        path: 'hr/employees',
        loadComponent: () => import('./modules/hr/employees/employees.component').then(m => m.EmployeesComponent)
      },
      {
        path: 'hr/departments',
        loadComponent: () => import('./modules/hr/departments/departments.component').then(m => m.DepartmentsComponent)
      },
      {
        path: 'hr/positions',
        loadComponent: () => import('./modules/hr/positions/positions.component').then(m => m.PositionsComponent)
      },
      {
        path: 'hr/payroll',
        loadComponent: () => import('./modules/hr/payroll/payroll.component').then(m => m.PayrollComponent)
      },
          {
        path: 'hr/reports/balance-check',
        loadComponent: () => import('./modules/hr/payroll-reports/payroll-reports.component').then(m => m.PayrollReportsComponent)
     },   
      {
        path: 'hr/contracts',
        loadComponent: () => import('./modules/hr/contracts/contracts.component').then(m => m.ContractsComponent)
      },
      {
        path: 'hr/attendance',
        loadComponent: () => import('./modules/hr/attendance/attendance.component').then(m => m.AttendanceComponent)
      },
      {
        path: 'hr/reports',
        loadComponent: () => import('./modules/hr/reports/reports.component').then(m => m.ReportsComponent)
      },
      // Messages Module
      {
        path: 'messages',
        loadComponent: () => import('./modules/messages/messages.component').then(m => m.MessagesComponent)
      },
      // Admin Module (solo superadmin - Teneduria Garcia)
      {
        path: 'admin',
        loadChildren: () => import('./admin/admin.module').then(m => m.AdminModule),
        canActivate: [SuperadminOnlyGuard]
      },
      // Admin Tenant Requests (solo superadmin)
      {
        path: 'admin/tenant-requests',
        loadComponent: () => import('./admin/tenant-requests/tenant-requests.component').then(m => m.TenantRequestsComponent),
        canActivate: [SuperadminOnlyGuard]
      },
      // Admin Subscriptions (solo superadmin)
      {
        path: 'admin/subscriptions',
        loadComponent: () => import('./admin/subscriptions/subscriptions-admin.component').then(m => m.SubscriptionsAdminComponent),
        canActivate: [SuperadminOnlyGuard]
      },
      // Settings Module (configuración por compañía)
      {
        path: 'settings',
        loadChildren: () => import('./settings/settings.module').then(m => m.SettingsModule),
        canActivate: [authGuard, companySelectedGuard],
        data: { permission: 'settings.access' }
      }
    ]
  },
  { path: '**', redirectTo: '/' }
];
