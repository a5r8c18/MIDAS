import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  OneToMany,
} from 'typeorm';
import { FixedAssetMovementDocumentItem } from './fixed-asset-movement-document-item.entity';

export type MovementDocumentType = 'disposal' | 'transfer' | 'investigation';

@Entity('fixed_asset_movement_documents')
@Index('IDX_famd_company_id', ['companyId'])
@Index('IDX_famd_type', ['movementType'])
@Index('IDX_famd_status', ['status'])
export class FixedAssetMovementDocument {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'company_id' })
  companyId: number;

  @Column({ name: 'document_number', length: 30 })
  documentNumber: string;

  /** disposal | transfer | investigation */
  @Column({ name: 'movement_type', type: 'varchar', length: 20 })
  movementType: MovementDocumentType;

  /** disposalType (bajas), resolution (investigaciones) o null (traspasos). */
  @Column({ name: 'detail_type', type: 'varchar', length: 50, nullable: true })
  detailType: string | null;

  @Column({ name: 'movement_date', type: 'date' })
  movementDate: string;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ type: 'text', nullable: true })
  comment: string | null;

  /** Suma de valores actuales (libros) de los activos al momento del movimiento. */
  @Column({ name: 'total_amount', type: 'decimal', precision: 15, scale: 2, default: 0 })
  totalAmount: number;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: 'active' | 'annulled';

  @Column({ name: 'annulled_at', type: 'timestamp', nullable: true })
  annulledAt: Date | null;

  @Column({ name: 'annulment_reason', type: 'text', nullable: true })
  annulmentReason: string | null;

  @Column({ name: 'created_by', type: 'varchar', length: 255, nullable: true })
  createdBy: string | null;

  @OneToMany(() => FixedAssetMovementDocumentItem, (item) => item.document, {
    cascade: true,
  })
  items: FixedAssetMovementDocumentItem[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}