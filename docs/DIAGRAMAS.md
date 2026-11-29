# NEXUM TG - Diagramas de Arquitectura

Este documento contiene los diagramas de arquitectura del sistema NEXUM TG en formato Mermaid. Para visualizar estos diagramas, puede usar herramientas como:
- [Mermaid Live Editor](https://mermaid.live/)
- [VS Code con extensión Mermaid](https://marketplace.visualstudio.com/items?itemName=bierner.markdown-mermaid)
- [GitHub/GitLab](soporte nativo en markdown)

---

## 1. Arquitectura General del Sistema

```mermaid
graph TB
    subgraph "Cliente"
        Browser[Browser Web]
        MobileApp[App Móvil - Futuro]
    end
    
    subgraph "Frontend"
        Angular[Angular 21]
        Router[Router]
        Services[Services]
        Components[Components]
    end
    
    subgraph "API Gateway / Nginx"
        Nginx[Nginx Reverse Proxy]
        SSL[SSL Termination]
        Static[Static Files]
    end
    
    subgraph "Backend - NestJS"
        AuthModule[Auth Module]
        AccountingModule[Accounting Module]
        InventoryModule[Inventory Module]
        InvoicingModule[Invoicing Module]
        HRModule[HR Module]
        BackupModule[Backup Module]
        AuditModule[Audit Module]
    end
    
    subgraph "Seguridad"
        JWT[JWT Auth]
        MFASvc[MFA Service]
        Guards[Guards]
        Roles[Roles Guard]
        Tenant[Tenant Guard]
    end
    
    subgraph "Capa de Datos"
        PostgreSQL[(PostgreSQL)]
        Redis[(Redis Cache)]
        FileSystem[File System]
    end
    
    subgraph "Servicios Externos"
        Email[Email Service]
        SMS[SMS Service]
        ONAT[ONAT API]
    end
    
    Browser -->|HTTP/HTTPS| Nginx
    MobileApp -->|HTTP/HTTPS| Nginx
    Nginx --> Static
    Nginx --> SSL
    Nginx --> Angular
    
    Angular --> Router
    Router --> Services
    Services --> Components
    
    Angular -->|REST API| AuthModule
    Angular -->|REST API| AccountingModule
    Angular -->|REST API| InventoryModule
    Angular -->|REST API| InvoicingModule
    Angular -->|REST API| HRModule
    
    AuthModule --> JWT
    AuthModule --> MFASvc
    AuthModule --> Guards
    Guards --> Roles
    Guards --> Tenant
    
    AccountingModule --> PostgreSQL
    AccountingModule --> Redis
    AccountingModule --> AuditModule
    
    InventoryModule --> PostgreSQL
    InventoryModule --> Redis
    
    InvoicingModule --> PostgreSQL
    InvoicingModule --> Redis
    
    HRModule --> PostgreSQL
    HRModule --> Redis
    
    BackupModule --> PostgreSQL
    BackupModule --> FileSystem
    
    AuditModule --> PostgreSQL
    
    AuthModule --> Email
    AuthModule --> SMS
    AccountingModule --> ONAT
```

---

## 2. Flujo de Autenticación

```mermaid
sequenceDiagram
    participant User as Usuario
    participant Frontend as Frontend (Angular)
    participant API as API (NestJS)
    participant AuthService as AuthService
    participant MFAService as MFAService
    participant DB as PostgreSQL
    participant Audit as AuditService
    
    User->>Frontend: Ingresa credenciales
    Frontend->>API: POST /auth/login
    API->>AuthService: validateUser()
    AuthService->>DB: SELECT user
    DB-->>AuthService: User data
    AuthService->>AuthService: verifyPassword()
    
    alt Usuario tiene MFA habilitado
        AuthService-->>API: Requiere MFA
        API-->>Frontend: 401 Requiere MFA
        Frontend->>User: Solicitar código MFA
        User->>Frontend: Ingresa código MFA
        Frontend->>API: POST /auth/mfa/verify
        API->>MFAService: verifyToken()
        MFAService-->>API: Válido/Inválido
    end
    
    AuthService->>AuthService: generateJWT()
    AuthService->>Audit: logAudit('LOGIN_SUCCESS')
    Audit->>DB: INSERT audit_log
    AuthService-->>API: JWT Token
    API-->>Frontend: JWT Token + User Data
    Frontend->>Frontend: Store token
    Frontend-->>User: Login exitoso
```

---

## 3. Flujo de Contabilidad - Creación de Voucher

```mermaid
sequenceDiagram
    participant User as Usuario
    participant Frontend as Frontend
    participant API as API (NestJS)
    participant VoucherService as VoucherService
    participant PeriodService as PeriodClosureService
    participant DB as PostgreSQL
    participant Audit as AuditService
    participant Immutable as ImmutableAuditService
    
    User->>Frontend: Crear nuevo voucher
    Frontend->>API: POST /accounting/vouchers
    API->>VoucherService: createVoucher()
    
    VoucherService->>PeriodService: checkPeriodStatus()
    PeriodService->>DB: SELECT period status
    DB-->>PeriodService: Status
    PeriodService-->>VoucherService: Status
    
    alt Período está cerrado
        VoucherService-->>API: Error: Período cerrado
        API-->>Frontend: 400 Bad Request
        Frontend-->>User: Error: Período cerrado
    else Período está abierto
        VoucherService->>VoucherService: validateDebitCredit()
        
        alt Débito != Crédito
            VoucherService-->>API: Error: Débito != Crédito
            API-->>Frontend: 400 Bad Request
        else Débito == Crédito
            VoucherService->>DB: INSERT voucher
            VoucherService->>DB: INSERT voucher_lines
            VoucherService->>Audit: logAudit('VOUCHER_CREATED')
            Audit->>DB: INSERT audit_log
            VoucherService->>Immutable: logImmutable()
            Immutable->>DB: INSERT immutable_audit_log
            VoucherService-->>API: Voucher creado
            API-->>Frontend: 201 Created
            Frontend-->>User: Voucher creado exitosamente
        end
    end
```

---

## 4. Flujo de Cierre de Período Contable

```mermaid
sequenceDiagram
    participant User as Usuario
    participant Frontend as Frontend
    participant API as API
    participant PeriodService as PeriodClosureService
    participant ReportService as ReportService
    participant PdfService as PdfReportService
    participant DB as PostgreSQL
    participant Audit as AuditService
    participant Immutable as ImmutableAuditService
    
    User->>Frontend: Cerrar período
    Frontend->>API: POST /accounting/periods/:id/close
    API->>PeriodService: closePeriod()
    
    PeriodService->>DB: SELECT period
    DB-->>PeriodService: Period data
    
    PeriodService->>PeriodService: checkPreviousPeriods()
    
    alt Período anterior no cerrado
        PeriodService-->>API: Error: Cerrar anterior primero
        API-->>Frontend: 400 Bad Request
    else Todos los anteriores cerrados
        PeriodService->>DB: UPDATE period status = 'closed'
        PeriodService->>Audit: logAudit('PERIOD_CLOSED')
        Audit->>DB: INSERT audit_log
        PeriodService->>Immutable: logImmutable()
        Immutable->>DB: INSERT immutable_audit_log
        
        PeriodService->>ReportService: generateClosingReports()
        ReportService->>ReportService: getLibroDiario()
        ReportService->>ReportService: getLibroMayor()
        ReportService->>PdfService: generateLibroDiarioPDF()
        PdfService-->>ReportService: PDF Buffer
        ReportService->>PdfService: generateLibroMayorPDF()
        PdfService-->>ReportService: PDF Buffer
        
        PeriodService-->>API: Período cerrado
        API-->>Frontend: 200 OK + Reportes PDF
        Frontend-->>User: Período cerrado + Reportes generados
    end
```

---

## 5. Flujo de Inventario - Entrada de Mercancía

```mermaid
sequenceDiagram
    participant User as Usuario
    participant Frontend as Frontend
    participant API as API
    participant InventoryService as InventoryWarehouseService
    participant AccountingService as AccountingService
    participant DB as PostgreSQL
    participant Audit as AuditService
    
    User->>Frontend: Registrar entrada
    Frontend->>API: POST /inventory/entry
    API->>InventoryService: createEntry()
    
    InventoryService->>DB: SELECT product
    DB-->>InventoryService: Product data
    
    InventoryService->>DB: SELECT warehouse
    DB-->>InventoryService: Warehouse data
    
    InventoryService->>InventoryService: calculateCostoPromedio()
    
    InventoryService->>DB: INSERT inventory_movement
    InventoryService->>DB: UPDATE inventory_stock
    
    InventoryService->>AccountingService: createVoucherForEntry()
    AccountingService->>DB: INSERT voucher
    AccountingService->>DB: INSERT voucher_lines
    
    InventoryService->>Audit: logAudit('INVENTORY_ENTRY')
    Audit->>DB: INSERT audit_log
    
    InventoryService-->>API: Entrada registrada
    API-->>Frontend: 201 Created
    Frontend-->>User: Entrada registrada exitosamente
```

---

## 6. Diagrama de Despliegue

```mermaid
graph TB
    subgraph "Producción"
        subgraph "Load Balancer"
            LB[HAProxy / Nginx]
        end
        
        subgraph "Servidor Frontend"
            FE1[Frontend Server 1]
            FE2[Frontend Server 2]
        end
        
        subgraph "Servidor Backend"
            BE1[Backend Server 1]
            BE2[Backend Server 2]
        end
        
        subgraph "Base de Datos"
            PGMaster[PostgreSQL Master]
            PGReplica1[PostgreSQL Replica 1]
            PGReplica2[PostgreSQL Replica 2]
        end
        
        subgraph "Cache"
            Redis[Redis Cluster]
        end
        
        subgraph "Storage"
            Backup[Backup Storage]
            Files[File Storage]
        end
        
        subgraph "Monitoring"
            Prometheus[Prometheus]
            Grafana[Grafana]
            AlertManager[AlertManager]
        end
    end
    
    subgraph "Development"
        DevFE[Dev Frontend]
        DevBE[Dev Backend]
        DevDB[Dev PostgreSQL]
    end
    
    LB --> FE1
    LB --> FE2
    
    FE1 --> BE1
    FE1 --> BE2
    FE2 --> BE1
    FE2 --> BE2
    
    BE1 --> PGMaster
    BE2 --> PGMaster
    
    PGMaster --> PGReplica1
    PGMaster --> PGReplica2
    
    BE1 --> Redis
    BE2 --> Redis
    
    BE1 --> Backup
    BE2 --> Backup
    
    BE1 --> Files
    BE2 --> Files
    
    BE1 --> Prometheus
    BE2 --> Prometheus
    PGMaster --> Prometheus
    Redis --> Prometheus
    
    Prometheus --> Grafana
    Prometheus --> AlertManager
```

---

## 7. Modelo de Datos - Diagrama Entidad-Relación Completo

```mermaid
erDiagram
    %% Entidades Principales
    COMPANY ||--o{ USER : "emplea"
    COMPANY ||--o{ WAREHOUSE : "posee"
    COMPANY ||--o{ FISCAL_YEAR : "define"
    COMPANY ||--o{ ACCOUNTING_PERIOD : "contiene"
    COMPANY ||--o{ VOUCHER : "registra"
    COMPANY ||--o{ INVENTORY : "mantiene"
    COMPANY ||--o{ INVOICE : "emite"
    COMPANY ||--o{ FIXED_ASSET : "posee"
    COMPANY ||--o{ EMPLOYEE : "contrata"
    COMPANY ||--o{ SUPPLIER : "trabaja con"
    COMPANY ||--o{ PURCHASE_ORDER : "crea"
    COMPANY ||--o{ PHYSICAL_COUNT : "realiza"
    
    %% Usuarios y Compañías
    USER ||--o{ USER_COMPANY : "pertenece a"
    USER ||--o{ USER_MFA : "configura"
    USER ||--o{ AUDIT_LOG : "genera"
    USER ||--o{ IMMUTABLE_AUDIT_LOG : "crea"
    USER ||--o{ VOUCHER : "crea"
    USER ||--o{ INVOICE : "genera"
    USER ||--o{ MOVEMENT : "registra"
    
    %% Año Fiscal y Períodos
    FISCAL_YEAR ||--o{ ACCOUNTING_PERIOD : "contiene"
    ACCOUNTING_PERIOD ||--o{ VOUCHER : "incluye"
    
    %% Vouchers y Líneas
    VOUCHER ||--o{ VOUCHER_LINE : "tiene"
    VOUCHER_LINE }o--|| ACCOUNT : "afecta"
    VOUCHER_LINE }o--|| COST_CENTER : "asigna a"
    VOUCHER_LINE }o--|| EXPENSE_TYPE : "clasifica"
    
    %% Inventario
    WAREHOUSE ||--o{ INVENTORY : "almacena"
    PRODUCT ||--o{ INVENTORY : "tiene stock"
    INVENTORY ||--o{ MOVEMENT : "registra movimientos"
    MOVEMENT ||--o{ MOVEMENT_ITEM : "detalla"
    MOVEMENT_ITEM }o--|| PRODUCT : "referencia"
    
    %% Facturación
    INVOICE ||--o{ INVOICE_ITEM : "contiene"
    INVOICE_ITEM }o--|| PRODUCT : "referencia"
    INVOICE ||--o{ ACCOUNT_RECEIVABLE : "genera"
    
    %% Activos Fijos
    FIXED_ASSET ||--o{ DEPRECIATION : "acumula"
    
    %% Compras
    SUPPLIER ||--o{ PURCHASE : "provee"
    PURCHASE ||--o{ PURCHASE_PRODUCT : "detalla"
    PURCHASE_PRODUCT }o--|| PRODUCT : "referencia"
    PURCHASE_ORDER ||--o{ PURCHASE : "convierte en"
    
    %% Conteos Físicos
    PHYSICAL_COUNT ||--o{ PHYSICAL_COUNT_ITEM : "detalla"
    PHYSICAL_COUNT_ITEM }o--|| PRODUCT : "referencia"
    
    %% Recursos Humanos
    EMPLOYEE ||--o{ PAYROLL : "recibe"
    EMPLOYEE ||--o{ DEPARTMENT : "pertenece a"
    DEPARTMENT ||--o{ COST_CENTER : "asocia a"
    
    %% Finanzas
    ACCOUNT_RECEIVABLE ||--o{ PAYMENT : "recibe"
    ACCOUNT_PAYABLE ||--o{ PAYMENT : "realiza"
    PAYMENT ||--o{ BANK_TRANSACTION : "registra"
    BANK_TRANSACTION }o--|| BANK_ACCOUNT : "afecta"
    
    %% Reportes
    GENERATED_REPORT ||--o{ COMPANY : "pertenece a"
    
    COMPANY {
        uuid id PK
        number company_id
        string name
        string tax_id
        string address
        string phone
        string email
        datetime created_at
        datetime updated_at
    }
    
    USER {
        uuid id PK
        string email UK
        string password_hash
        string first_name
        string last_name
        enum role
        boolean is_active
        datetime created_at
        datetime updated_at
    }
    
    USER_COMPANY {
        uuid id PK
        uuid user_id FK
        uuid company_id FK
        enum role
        datetime joined_at
    }
    
    USER_MFA {
        uuid id PK
        uuid user_id FK
        string secret
        boolean enabled
        datetime created_at
    }
    
    WAREHOUSE {
        uuid id PK
        number company_id FK
        string name
        string location
        string responsible
        datetime created_at
        datetime updated_at
    }
    
    PRODUCT {
        uuid id PK
        string cpcu_code
        string name
        string description
        string unit
        string category
        number unit_price
        datetime created_at
        datetime updated_at
    }
    
    INVENTORY {
        number id PK
        number company_id FK
        uuid warehouse_id FK
        uuid product_id FK
        number quantity
        number unit_cost
        number total_cost
        datetime updated_at
    }
    
    FISCAL_YEAR {
        uuid id PK
        number company_id FK
        string name
        date start_date
        date end_date
        enum status
        uuid closing_voucher_id FK
        uuid opening_voucher_id FK
        datetime created_at
        datetime updated_at
    }
    
    ACCOUNTING_PERIOD {
        uuid id PK
        number company_id FK
        uuid fiscal_year_id FK
        string name
        number month
        number year
        date start_date
        date end_date
        enum status
        datetime closed_at
        string closed_by
    }
    
    ACCOUNT {
        uuid id PK
        string code UK
        string name
        enum type
        number level
        string parent_code
        boolean is_active
    }
    
    COST_CENTER {
        uuid id PK
        number company_id FK
        string code
        string name
        string description
        datetime created_at
        datetime updated_at
    }
    
    EXPENSE_TYPE {
        uuid id PK
        number company_id FK
        string code
        string name
        string description
        datetime created_at
        datetime updated_at
    }
    
    VOUCHER {
        uuid id PK
        number company_id FK
        string period_id FK
        enum type
        enum source_module
        date date
        string description
        number debit_total
        number credit_total
        datetime created_at
        datetime updated_at
    }
    
    VOUCHER_LINE {
        uuid id PK
        uuid voucher_id FK
        uuid account_id FK
        uuid cost_center_id FK
        uuid expense_type_id FK
        string description
        number debit
        number credit
    }
    
    MOVEMENT {
        uuid id PK
        number company_id FK
        uuid warehouse_id FK
        enum type
        date date
        string reference
        string notes
        datetime created_at
    }
    
    MOVEMENT_ITEM {
        uuid id PK
        uuid movement_id FK
        uuid product_id FK
        number quantity
        number unit_cost
        number total_cost
    }
    
    INVOICE {
        uuid id PK
        number company_id FK
        string customer_name
        date date
        date due_date
        number subtotal
        number tax
        number total
        enum status
        datetime created_at
        datetime updated_at
    }
    
    INVOICE_ITEM {
        uuid id PK
        uuid invoice_id FK
        uuid product_id FK
        string description
        number quantity
        number unit_price
        number total
    }
    
    FIXED_ASSET {
        number id PK
        number company_id FK
        string code
        string name
        string group_number
        date acquisition_date
        number original_value
        number useful_life
        number depreciation_rate
        number current_value
        enum status
        datetime created_at
        datetime updated_at
    }
    
    EMPLOYEE {
        uuid id PK
        number company_id FK
        uuid department_id FK
        string first_name
        string last_name
        string employee_number
        string position
        number salary
        date hire_date
        boolean is_active
        datetime created_at
        datetime updated_at
    }
    
    DEPARTMENT {
        uuid id PK
        number company_id FK
        string name
        string code
        string description
        datetime created_at
        datetime updated_at
    }
    
    SUPPLIER {
        uuid id PK
        number company_id FK
        string name
        string tax_id
        string address
        string phone
        string email
        datetime created_at
        datetime updated_at
    }
    
    PURCHASE {
        uuid id PK
        number company_id FK
        uuid warehouse_id FK
        uuid supplier_id FK
        date date
        string document_number
        number subtotal
        number tax
        number total
        datetime created_at
        datetime updated_at
    }
    
    PURCHASE_PRODUCT {
        uuid id PK
        uuid purchase_id FK
        uuid product_id FK
        number quantity
        number unit_price
        number total
    }
    
    PURCHASE_ORDER {
        uuid id PK
        number company_id FK
        uuid supplier_id FK
        date order_date
        date expected_date
        enum status
        number subtotal
        number tax
        number total
        datetime created_at
        datetime updated_at
    }
    
    AUDIT_LOG {
        uuid id PK
        number company_id
        enum category
        string action
        string entity_type
        string entity_id
        string user_id
        string user_email
        json details
        datetime created_at
    }
    
    IMMUTABLE_AUDIT_LOG {
        uuid id PK
        number company_id
        enum category
        string action
        string entity_type
        string entity_id
        string user_id
        string user_email
        string previous_hash
        string current_hash
        json details
        datetime created_at
    }
    
    BANK_ACCOUNT {
        uuid id PK
        number company_id FK
        string account_number
        string bank_name
        string account_type
        number balance
        datetime created_at
        datetime updated_at
    }
    
    BANK_TRANSACTION {
        uuid id PK
        uuid bank_account_id FK
        enum type
        number amount
        string description
        date transaction_date
        datetime created_at
    }
    
    PHYSICAL_COUNT {
        uuid id PK
        number company_id FK
        uuid warehouse_id FK
        date count_date
        string notes
        enum status
        datetime created_at
        datetime updated_at
    }
    
    PHYSICAL_COUNT_ITEM {
        uuid id PK
        uuid physical_count_id FK
        uuid product_id FK
        number system_quantity
        number counted_quantity
        number difference
        string notes
    }
```

---

## 8. Flujo de Backup

```mermaid
sequenceDiagram
    participant Cron as Cron Job
    participant BackupService as BackupService
    participant PostgreSQL as PostgreSQL
    participant FileSystem as File System
    participant Cloud as Cloud Storage
    participant Audit as AuditService
    
    Cron->>BackupService: Trigger backup (diario 2am)
    BackupService->>PostgreSQL: pg_dump
    PostgreSQL-->>BackupService: SQL dump
    BackupService->>FileSystem: Save backup local
    FileSystem-->>BackupService: Saved
    
    BackupService->>Cloud: Upload backup
    Cloud-->>BackupService: Uploaded
    
    BackupService->>BackupService: Apply retention policy
    BackupService->>FileSystem: Delete old backups (>30 days)
    
    BackupService->>Audit: logAudit('BACKUP_COMPLETED')
    Audit->>PostgreSQL: INSERT audit_log
    
    BackupService->>BackupService: Verify backup integrity
    BackupService->>PostgreSQL: pg_restore --list
    PostgreSQL-->>BackupService: Verification OK
    
    alt Verification fails
        BackupService->>Audit: logAudit('BACKUP_FAILED')
        BackupService->>Cron: Send alert
    end
```

---

## 9. Diagrama de Seguridad

```mermaid
graph TB
    subgraph "Capa de Seguridad"
        subgraph "Autenticación"
            JWT[JWT Tokens]
            MFA[MFA - TOTP]
            Session[Session Management]
        end
        
        subgraph "Autorización"
            Roles[Roles Guard]
            Tenant[Tenant Guard]
            Ownership[Ownership Guard]
        end
        
        subgraph "Protección"
            RateLimit[Rate Limiting]
            CSRF[CSRF Protection]
            XSS[XSS Protection]
            SQLInjection[SQL Injection Prevention]
        end
        
        subgraph "Auditoría"
            StructuredLogs[Structured Logs]
            ImmutableAudit[Immutable Audit Logs]
            HashChain[Hash Chaining]
        end
    end
    
    subgraph "Aplicación"
        Frontend[Frontend]
        Backend[Backend]
        Database[Database]
    end
    
    Frontend -->|JWT| Backend
    Frontend -->|MFA| Backend
    Backend -->|Roles| Backend
    Backend -->|Tenant| Backend
    Backend -->|Ownership| Backend
    Backend -->|RateLimit| Backend
    Backend -->|StructuredLogs| Database
    Backend -->|ImmutableAudit| Database
    Database -->|HashChain| Database
```

---

## 10. Flujo de Generación de Reportes SIEN

```mermaid
sequenceDiagram
    participant User as Usuario
    participant Frontend as Frontend
    participant API as API
    participant ReportService as ReportService
    participant PdfService as PdfService
    participant Puppeteer as Puppeteer
    participant DB as PostgreSQL
    
    User->>Frontend: Solicitar reporte SIEN 5920
    Frontend->>API: GET /accounting/reports/modelo-5920/export/pdf
    API->>ReportService: getEfe5920Data()
    
    ReportService->>DB: Query account balances
    DB-->>ReportService: Balance data
    
    ReportService->>ReportService: Calculate totals
    ReportService->>ReportService: Format data
    
    ReportService-->>API: Efe5920Data
    API->>PdfService: generateEfe5920Pdf()
    
    PdfService->>PdfService: Load template
    PdfService->>PdfService: Replace placeholders
    PdfService->>Puppeteer: Generate PDF
    Puppeteer-->>PdfService: PDF Buffer
    
    PdfService-->>API: PDF Buffer
    API-->>Frontend: PDF File
    Frontend-->>User: Download PDF
```

---

## Notas de Implementación

### Herramientas Recomendadas para Visualización

1. **Mermaid Live Editor**: https://mermaid.live/
   - Copie el código del diagrama
   - Péguelo en el editor
   - Descargue como PNG/SVG

2. **VS Code**:
   - Instale extensión "Markdown Preview Mermaid Support"
   - Abra este archivo
   - Use "Markdown: Open Preview"

3. **GitHub/GitLab**:
   - Suba este archivo al repositorio
   - GitHub/GitLab renderizará automáticamente los diagramas

### Actualización de Diagramas

Cuando se realicen cambios en la arquitectura:

1. Actualizar el diagrama correspondiente
2. Incrementar la versión del documento
3. Notificar al equipo de desarrollo
4. Actualizar la documentación técnica

---

**Versión del documento**: 1.0  
**Fecha de actualización**: Mayo 2026
