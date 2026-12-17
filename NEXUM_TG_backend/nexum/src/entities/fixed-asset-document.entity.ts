import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('fixed_asset_documents')
@Index('IDX_fad_company_id', ['companyId'])
@Index('IDX_fad_status', ['status'])
export class FixedAssetDocument {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'company_id' })
  companyId: number;

  @Column({ name: 'document_number', length: 30 })
  documentNumber: string;

  @Column({ name: 'acquisition_type', type: 'varchar', length: 30 })
  acquisitionType: string;

  @Column({ name: 'supplier_id', type: 'uuid', nullable: true })
  supplierId: string | null;

  @Column({ name: 'supplier_name', type: 'varchar', length: 255, nullable: true })
  supplierName: string | null;

  @Column({ name: 'supplier_nit', type: 'varchar', length: 50, nullable: true })
  supplierNit: string | null;

  @Column({ name: 'document_ref', type: 'varchar', length: 100, nullable: true })
  documentRef: string | null;

  @Column({ type: 'text', nullable: true })
  comment: string | null;

  @Column({ type: 'varchar', length: 3, default: 'CUP' })
  currency: string;

  @Column({ name: 'exchange_rate', type: 'decimal', precision: 14, scale: 6, default: 1 })
  exchangeRate: number;

  /** Total del documento en la moneda seleccionada. */
  @Column({ name: 'total_amount', type: 'decimal', precision: 15, scale: 2, default: 0 })
  totalAmount: number;

  /** Total del documento convertido a CUP (lo que asienta la contabilidad). */
  @Column({ name: 'total_amount_cup', type: 'decimal', precision: 15, scale: 2, default: 0 })
  totalAmountCup: number;

  @Column({ name: 'counterpart_account_code', type: 'varchar', length: 50, nullable: true })
  counterpartAccountCode: string | null;

  @Column({ name: 'voucher_id', type: 'uuid', nullable: true })
  voucherId: string | null;

  @Column({ name: 'payable_id', type: 'uuid', nullable: true })
  payableId: string | null;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: 'active' | 'annulled';

  @Column({ name: 'annulled_at', type: 'timestamp', nullable: true })
  annulledAt: Date | null;

  @Column({ name: 'annulment_reason', type: 'text', nullable: true })
  annulmentReason: string | null;

  @Column({ name: 'created_by', type: 'varchar', length: 255, nullable: true })
  createdBy: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}