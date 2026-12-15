import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

export interface Employee {
  id: string;
  companyId: number;
  employeeCode: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  positionId: string | null;
  position: string | null;
  departmentId: string | null;
  departmentName: string | null;
  costCenterId: string | null;
  costCenterName?: string | null;
  expenseAccountCode?: string | null;
  /** Subcuenta de Nóminas por Pagar; vacío = la propia 455. */
  payableSubaccount?: string | null;
  occupationalCategory?: string | null;
  employmentSector?: 'state' | 'non_state' | null;
  contractTerm?: 'determinate' | 'indeterminate';
  activity: 'direct' | 'indirect';
  hireDate: string | null;
  salary: number;
  contractType: 'ordinary' | 'trial_period' | 'work_execution';
  status: 'active' | 'inactive' | 'on_leave';
  address: string | null;
  documentId: string | null;
  /** Banco y cuenta para el fichero de acreditación salarial. */
  bankName: string | null;
  bankAccount: string | null;
  /** Saldo de apertura de vacaciones al entrar al sistema (Art. 102). */
  initialVacationDays: number;
  initialVacationAmount: number;
  /** Afiliado al sindicato: la nómina le retiene la cuota del 1 %. */
  unionMember: boolean;
  /** Recargo pactado en convenio para las horas extra (1 = tarifa base). */
  overtimeRate: number;
  /** Tarifa salarial del cargo (baseSalary / timeBank) según la unidad del puesto. */
  salaryRate?: number;
  salaryUnit?: 'hora' | 'día';
  createdAt: string;
}

export interface Department {
  id: string;
  companyId: number;
  name: string;
  description: string | null;
  managerId: string | null;
  managerName: string | null;
  employeeCount: number;
  isActive: boolean;
}

export interface EmployeeContract {
  id: string;
  companyId: number;
  employeeId: string;
  employeeName: string;
  contractType: 'ordinary' | 'trial_period' | 'work_execution';
  /** Duración del vínculo (Art. 24 Ley 116). */
  contractTerm?: 'determinate' | 'indeterminate';
  positionId: string | null;
  position: string | null;
  startDate: string;
  endDate: string | null;
  salary: number;
  status: 'active' | 'expired' | 'terminated' | 'suspended';
  documentUrl: string | null;
  notes: string | null;
}

export interface JobPosition {
  id: string;
  companyId: number;
  code: string | null;
  name: string;
  description: string | null;
  baseSalary: number;
  approvedCount?: number;
  workingHours: number;
  timeBank: number;
  timeUnit: 'hours' | 'days';
  salaryRate: number;
  paymentConcept: string | null;
  departmentId: string | null;
  departmentName: string | null;
  isActive: boolean;
  employeeCount?: number;
  createdAt: string;
}

export interface Attendance {
  id: string;
  companyId: number;
  employeeId: string;
  employeeName: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  hoursWorked: number;
  overtimeHours: number;
  status: 'present' | 'absent' | 'late' | 'leave' | 'holiday';
  notes: string | null;
}

export interface VacationSubmayorRow {
  employeeName: string;
  documentId: string | null;
  /** Saldo al inicio del período (días e importe). */
  openingDays: number;
  openingAmount: number;
  /** Devengado en el período (provisión del Art. 102). */
  accruedDays: number;
  accruedAmount: number;
  /** Liquidado en el período (disfrute y liquidación del Art. 52). */
  settledDays: number;
  settledAmount: number;
  /** Saldo al cierre: inicial + devengado − liquidado. Negativo = adelanto. */
  closingDays: number;
  closingAmount: number;
}

export interface PayrollCncRow {
  employeeName: string;
  grossSalary: number;
  socialSecurity: number;
  taxWithholding: number;
  netSalary: number;
}

export interface EmployerTaxesRow {
  employeeName: string;
  documentId: string | null;
  grossSalary: number;
  employerSocialSecurity: number;
  laborForceTax: number;
  totalEmployerTaxes: number;
}

export interface AccreditationRow {
  documentId: string | null;
  employeeName: string;
  bankName: string | null;
  bankAccount: string | null;
  amount: number;
}

export interface StaffingRow {
  positionName: string;
  departmentName: string | null;
  approved: number;
  covered: number;
  vacant: number;
  baseSalary: number;
}

export interface PayrollBalanceCheckRow {
  accountCode: string;
  description: string;
  payrollBalance: number;
  accountingBalance: number;
  difference: number;
}

@Injectable({ providedIn: 'root' })
export class HrService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/hr`;

  getEmployees(filters?: { status?: string; departmentId?: string; positionId?: string; search?: string; contractType?: string }) {
    const params: any = {};
    if (filters?.status) params.status = filters.status;
    if (filters?.departmentId) params.departmentId = filters.departmentId;
    if (filters?.positionId) params.positionId = filters.positionId;
    if (filters?.search) params.search = filters.search;
    if (filters?.contractType) params.contractType = filters.contractType;
    return this.http.get<Employee[]>(`${this.baseUrl}/employees`, { params });
  }

  getEmployeeStatistics() {
    return this.http.get<any>(`${this.baseUrl}/employees/statistics`);
  }

  createEmployee(data: Partial<Employee>) {
    return this.http.post<Employee>(`${this.baseUrl}/employees`, data);
  }

  updateEmployee(id: string, data: Partial<Employee>) {
    return this.http.put<Employee>(`${this.baseUrl}/employees/${id}`, data);
  }

  deleteEmployee(id: string) {
    return this.http.delete(`${this.baseUrl}/employees/${id}`);
  }

  getDepartments() {
    return this.http.get<Department[]>(`${this.baseUrl}/departments`);
  }

  createDepartment(data: Partial<Department>) {
    return this.http.post<Department>(`${this.baseUrl}/departments`, data);
  }

  updateDepartment(id: string, data: Partial<Department>) {
    return this.http.put<Department>(`${this.baseUrl}/departments/${id}`, data);
  }

  deleteDepartment(id: string) {
    return this.http.delete(`${this.baseUrl}/departments/${id}`);
  }

  // ── Contratos ──
  getContracts(filters?: { employeeId?: string; status?: string; positionId?: string }) {
    const params: any = {};
    if (filters?.employeeId) params.employeeId = filters.employeeId;
    if (filters?.status) params.status = filters.status;
    if (filters?.positionId) params.positionId = filters.positionId;
    return this.http.get<EmployeeContract[]>(`${this.baseUrl}/contracts`, { params });
  }
  createContract(data: Partial<EmployeeContract>) {
    return this.http.post<EmployeeContract>(`${this.baseUrl}/contracts`, data);
  }
  updateContract(id: string, data: Partial<EmployeeContract>) {
    return this.http.put<EmployeeContract>(`${this.baseUrl}/contracts/${id}`, data);
  }
  deleteContract(id: string) {
    return this.http.delete(`${this.baseUrl}/contracts/${id}`);
  }

  // ── Cargos ──
  getPositions(filters?: { isActive?: boolean }) {
    const params: any = {};
    if (filters?.isActive !== undefined) params.isActive = filters.isActive;
    return this.http.get<JobPosition[]>(`${this.baseUrl}/positions`, { params });
  }
  createPosition(data: Partial<JobPosition>) {
    return this.http.post<JobPosition>(`${this.baseUrl}/positions`, data);
  }
  updatePosition(id: string, data: Partial<JobPosition>) {
    return this.http.put<JobPosition>(`${this.baseUrl}/positions/${id}`, data);
  }
  deletePosition(id: string) {
    return this.http.delete(`${this.baseUrl}/positions/${id}`);
  }

  // ── Asistencia ──
  getAttendance(filters?: { employeeId?: string; date?: string; from?: string; to?: string; status?: string }) {
    const params: any = {};
    if (filters?.employeeId) params.employeeId = filters.employeeId;
    if (filters?.date) params.date = filters.date;
    if (filters?.from) params.from = filters.from;
    if (filters?.to) params.to = filters.to;
    if (filters?.status) params.status = filters.status;
    return this.http.get<Attendance[]>(`${this.baseUrl}/attendance`, { params });
  }
  createAttendance(data: Partial<Attendance>) {
    return this.http.post<Attendance>(`${this.baseUrl}/attendance`, data);
  }
  updateAttendance(id: string, data: Partial<Attendance>) {
    return this.http.put<Attendance>(`${this.baseUrl}/attendance/${id}`, data);
  }
  deleteAttendance(id: string) {
    return this.http.delete(`${this.baseUrl}/attendance/${id}`);
  }

  // ── Reportes ──
  getVacationSubmayor(period: string) {
    return this.http.get<VacationSubmayorRow[]>(`${this.baseUrl}/reports/vacation-submayor`, { params: { period } });
  }

  getPayrollCNC(period: string) {
    return this.http.get<PayrollCncRow[]>(`${this.baseUrl}/reports/payroll-cnc`, { params: { period } });
  }

  getEmployerTaxesReport(period: string) {
    return this.http.get<EmployerTaxesRow[]>(`${this.baseUrl}/reports/employer-taxes`, { params: { period } });
  }

  getAccreditationFile(period: string) {
    return this.http.get<AccreditationRow[]>(`${this.baseUrl}/reports/accreditation`, { params: { period } });
  }

  /** Fichero de acreditación en el DBF del banco (estructura de nominalimpia.dbf). */
  downloadAccreditationDbf(period: string) {
    return this.http.get(`${this.baseUrl}/reports/accreditation/dbf`, {
      params: { period },
      responseType: 'blob',
      observe: 'response',
    });
  }

  getStaffingReport() {
    return this.http.get<StaffingRow[]>(`${this.baseUrl}/reports/staffing`);
  }

  payrollBalanceCheck(includeDrafts = true) {
    return this.http.get<PayrollBalanceCheckRow[]>(
      `${this.baseUrl}/reports/payroll-balance-check`,
      { params: { includeDrafts: String(includeDrafts) } },
    );
  }
}
