import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { SidebarService } from '../../core/services/sidebar.service';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/theme.service';

interface NavItem {
  icon: string;
  label: string;
  route?: string;
  hasSubmenu?: boolean;
  submenu?: NavItem[];
  isExpanded?: boolean;
  isComingSoon?: boolean;
}

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.component.html'
})
export class SidebarComponent {
  private sidebarService = inject(SidebarService);
  private authService = inject(AuthService);
  public themeService = inject(ThemeService);

  isCollapsed = this.sidebarService.isCollapsed;

  get currentUser() {
    return this.authService.currentUser();
  }

  get sidebarThemeClasses(): string {
    const theme = this.themeService.currentTheme();
    if (theme === 'light') {
      return 'bg-gradient-to-b from-slate-50 to-slate-100 text-slate-900 border-r border-slate-200';
    } else {
      return 'bg-gradient-to-b from-slate-900 to-slate-800 text-white border-r border-slate-700';
    }
  }

  get headerBorderClasses(): string {
    const theme = this.themeService.currentTheme();
    if (theme === 'light') {
      return 'border-b border-slate-200/50';
    } else {
      return 'border-b border-slate-700/50';
    }
  }

  get navItemClasses(): string {
    const theme = this.themeService.currentTheme();
    if (theme === 'light') {
      return 'text-slate-900 rounded-lg transition-all duration-200 hover:bg-slate-200/50 hover:text-slate-950 group';
    } else {
      return 'text-slate-300 rounded-lg transition-all duration-200 hover:bg-slate-700/50 hover:text-white group';
    }
  }

  get navSubItemClasses(): string {
    const theme = this.themeService.currentTheme();
    if (theme === 'light') {
      return 'text-slate-900 rounded-lg transition-all duration-200 hover:bg-slate-100/50 hover:text-slate-950 text-sm';
    } else {
      return 'text-slate-400 rounded-lg transition-all duration-200 hover:bg-slate-700/30 hover:text-white text-sm';
    }
  }

  /** Estado activo en enlaces que ocupan toda la fila. */
  get navLinkActiveClasses(): string {
    return this.themeService.currentTheme() === 'light'
      ? 'bg-emerald-100/70 text-emerald-800'
      : 'bg-emerald-500/15 text-emerald-300';
  }

  /** Estado activo en el enlace interno del ítem padre (comparte fila con el chevron). */
  get navParentLinkActiveClasses(): string {
    return this.themeService.currentTheme() === 'light'
      ? 'text-emerald-700 font-semibold'
      : 'text-emerald-300 font-semibold';
  }

  /** Los placeholders '#' no tienen destino: se muestran atenuados y no navegan. */
  isNavigable(item: NavItem): boolean {
    return !!item.route && item.route !== '#';
  }

  get filteredNavItems(): NavItem[] {
    const user = this.authService.currentUser();
    if (!user) return [];

    // Si es facturador, solo mostrar Dashboard y Facturacion
    if (user.role === 'facturador') {
      return this.navItems.filter(item => 
        item.label === 'Dashboard' || 
        item.label === 'Facturacion'
      );
    }

    let items = [...this.navItems];

    // Solo superadmin ve "Solicitudes", "Suscripciones" y "Auditoría"
    if (user.role === 'superadmin') {
      items.splice(1, 0, 
        { icon: 'ClipboardList', label: 'Solicitudes', route: '/admin/tenant-requests' },
        { icon: 'CreditCard', label: 'Suscripciones', route: '/admin/subscriptions' },
        { icon: 'ShieldCheck', label: 'Auditoría', route: '/admin/audit' }
      );
    }

    return items;
  }

  navItems: NavItem[] = [
    { icon: 'Home', label: 'Dashboard', route: '/dashboard' },
    { 
      icon: 'Settings', 
      label: 'Configuracion', 
      route: '/settings',
      hasSubmenu: true,
      isExpanded: false,
      submenu: []
    },
    { 
      icon: 'Calculator', 
      label: 'Contabilidad', 
      route: '/accounting',
      hasSubmenu: true,
      isExpanded: false,
      submenu: [
        { icon: 'List', label: 'Cuentas', route: '/accounting/accounts' },
        { icon: 'Layers', label: 'Elementos', route: '/accounting/elementos' },
        { icon: 'Building', label: 'Centro de Costo', route: '/accounting/cost-centers' },
        { icon: 'BookOpen', label: 'Ejercicio Económico', route: '/accounting/fiscal-years' },
        { icon: 'BarChart3', label: 'Presupuesto', route: '/accounting/budget' },
        { icon: 'Clock', label: 'Historial', route: '/accounting/history' }
      ]
    },
    {
      icon: 'DollarSign',
      label: 'Finanzas',
      route: '/finance',
      hasSubmenu: true,
      isExpanded: false,
      submenu: [
        { icon: 'CreditCard', label: 'Banco', route: '/finance/banks', hasSubmenu: true, isExpanded: false, submenu: [
          { icon: 'TrendingUp', label: 'Ingreso', route: '/finance/banks/income' },
          { icon: 'TrendingDown', label: 'Egreso', route: '/finance/banks/expense' },
          { icon: 'Database', label: 'Conciliación Bancaria', route: '/finance/bank-reconciliation' },
        ] },
        { icon: 'Banknote', label: 'Caja (Efectivo)', route: '/finance/cash', hasSubmenu: true, isExpanded: false, submenu: [
          { icon: 'TrendingUp', label: 'Ingreso', route: '/finance/cash/income' },
          { icon: 'TrendingDown', label: 'Egreso', route: '/finance/cash/expense' },
        ] },
        { icon: 'Wallet', label: 'Cobros y Pagos', hasSubmenu: true, isExpanded: false, submenu: [
          { icon: 'TrendingUp', label: 'Cuentas por Cobrar', route: '/finance/receivables' },
          { icon: 'TrendingDown', label: 'Cuentas por Pagar', route: '/finance/payables' },
          { icon: 'ArrowDownToLine', label: 'Cobros Anticipados', route: '/finance/advance-collections' },
          { icon: 'ArrowUpFromLine', label: 'Pagos Anticipados', route: '/finance/advance-payments' },
        ] },
        { icon: 'BarChart3', label: 'Revaluación de Moneda', route: '/finance/currency-revaluations' },
        { icon: 'FileText', label: 'Reportes', route: '/finance/reports' }
      ]
    },
    { 
      icon: 'Users', 
      label: 'Recursos Humanos', 
      route: '/hr',
      hasSubmenu: true,
      isExpanded: false,
      submenu: [
        { icon: 'UserCheck', label: 'Empleados', route: '/hr/employees' },
        { icon: 'Building', label: 'Departamentos', route: '/hr/departments' },
        { icon: 'UserCheck', label: 'Cargos', route: '/hr/positions' },
        { icon: 'FileText', label: 'Contratos', route: '/hr/contracts', isComingSoon: true },
        { icon: 'Clock', label: 'Asistencia', route: '/hr/attendance', isComingSoon: true },
        {
          icon: 'BarChart3', label: 'Reportes', route: '/hr/reports', hasSubmenu: true, isExpanded: false,
          submenu: [
            { icon: 'BarChart3', label: 'Reportes', route: '/hr/reports' },
            { icon: 'Database', label: 'Conciliación de saldos', route: '/hr/reports/balance-check' },
          ]
        },
        { icon: 'Wallet', label: 'Nómina', route: '/hr/payroll' },  
      ]
    },
    { 
      icon: 'Package', 
      label: 'Inventario', 
      route: '/inventory',
      hasSubmenu: true,
      isExpanded: false,
      submenu: [
        { icon: 'Database', label: 'Catálogo', route: '/inventory/catalog' },
        { icon: 'ArrowRightLeft', label: 'Movimientos', route: '/inventory/movements' },
        { icon: 'ShoppingCart', label: 'Órdenes de Compra', route: '/inventory/purchase-orders', isComingSoon: true },
        { icon: 'FileText', label: 'Reportes', route: '/inventory/reports' },
        { icon: 'Search', label: 'Conteo Físico', route: '/inventory/physical-count', isComingSoon: true },
        { icon: 'BarChart3', label: 'Analítica', route: '/inventory/analytics' },
        { icon: 'Warehouse', label: 'Almacenes', route: '/inventory/warehouses' },
        { icon: 'AlertTriangle', label: 'Límites de Stock', route: '/inventory/stock-limits' }
      ]
    },
    { 
      icon: 'Building', 
      label: 'Activos Fijos', 
      route: '/billing/fixed-assets',
      hasSubmenu: true,
      isExpanded: false,
          submenu: [
        { icon: 'Package', label: 'Activos', route: '/billing/fixed-assets' },
        { icon: 'MapPin', label: 'Áreas', route: '/billing/fixed-assets/areas' },
        {
          icon: 'FileText',
          label: 'Reportes',
          hasSubmenu: true,
          isExpanded: false,
          submenu: [
            { icon: 'ArrowRightLeft', label: 'Movimientos', route: '/billing/fixed-assets/reports/movements' },
            { icon: 'CheckCircle', label: 'Conciliación de saldos', route: '/billing/fixed-assets/reports' },
            { icon: 'FileSpreadsheet', label: 'Documentos', route: '/billing/fixed-assets/reports/depreciation' },
          ]
        },
      ]
    },
    { 
      icon: 'Receipt', 
      label: 'Facturacion', 
      route: '/billing/invoices',
      hasSubmenu: true,
      isExpanded: false,
      submenu: [
        { icon: 'FileText', label: 'Facturas', route: '/billing/invoices' }
      ]
    },
    {
      icon: 'BarChart3',
      label: 'Reportes',
      route: '/accounting/reports',
      hasSubmenu: true,
      isExpanded: false,
      submenu: [
        { icon: 'FileText', label: 'Balance de Comprobación', route: '/accounting/reports/trial-balance' },
        { icon: 'FileText', label: 'Estado de Situación', route: '/accounting/reports/balance-sheet' },
        { icon: 'FileText', label: 'Estado de Rendimiento', route: '/accounting/reports/income-statement' },
        { icon: 'FileText', label: 'Gastos por Subelementos', route: '/accounting/reports/expense-breakdown' },
        { icon: 'FileText', label: 'DJ-08', route: '#', isComingSoon: true },
        { icon: 'FileText', label: 'DJ-01', route: '#', isComingSoon: true },
        { icon: 'FileText', label: 'DJ de Dividendos', route: '#', isComingSoon: true },
      ]
    }
  ];

  toggleSidebar(): void {
    this.sidebarService.toggleSidebar();
  }

  /** Colapsado + submenú: clic en el padre expande el sidebar y abre su menú en vez de navegar a ciegas. */
  onParentNavClick(item: NavItem, event: MouseEvent): void {
    if (this.isCollapsed() && item.hasSubmenu) {
      event.preventDefault();
      this.sidebarService.setCollapsed(false);
      if (!item.isExpanded) {
        this.toggleSubmenu(item);
      }
    }
  }

  toggleSubmenu(item: NavItem): void {
    if (item.hasSubmenu) {
      item.isExpanded = !item.isExpanded;
      // Generar dinámicamente el submenú cuando se expanda
      if (item.isExpanded && item.label === 'Configuracion') {
        item.submenu = this.getSettingsSubmenu();
      }
    }
  }

  getSettingsSubmenu(): NavItem[] {
    const user = this.authService.currentUser();
    const baseMenu: NavItem[] = [];
    
    // Agregar opciones según el rol
    if (user?.role === 'admin' || user?.role === 'superadmin') {
      // Admin y superadmin ven todo
      baseMenu.push({ icon: 'Users', label: 'Usuarios', route: '/settings/users' });
      baseMenu.push({ icon: 'Users', label: 'Clientes', route: '/settings/customers' });
      baseMenu.push({ icon: 'Truck', label: 'Proveedores', route: '/settings/suppliers' });
      baseMenu.push({ icon: 'Cog', label: 'General', route: '/settings/general' });
      
      // Agregar "Empresas" solo si es multi-company y es admin
      if (this.authService.isMultiCompany()) {
        baseMenu.unshift({ 
          icon: 'Building', 
          label: 'Empresas', 
          route: '/settings/companies' 
        });
      }
    } else if (user?.role === 'user') {
      // User ve Clientes, Proveedores y General; no "Usuarios" ni "Empresas"
      baseMenu.push({ icon: 'Users', label: 'Clientes', route: '/settings/customers' });
      baseMenu.push({ icon: 'Truck', label: 'Proveedores', route: '/settings/suppliers' });
      baseMenu.push({ icon: 'Cog', label: 'General', route: '/settings/general' });
    } else if (user?.role === 'facturador') {
      // Facturador ve Clientes y General
      baseMenu.push({ icon: 'Users', label: 'Clientes', route: '/settings/customers' });
      baseMenu.push({ icon: 'Cog', label: 'General', route: '/settings/general' });
    }
    
    return baseMenu;
  }
}
