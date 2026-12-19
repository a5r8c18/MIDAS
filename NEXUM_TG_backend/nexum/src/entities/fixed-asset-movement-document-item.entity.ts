import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { FixedAssetMovementDocument } from './fixed-asset-movement-document.entity';

@Entity('fixed_asset_movement_document_items')
@Index('IDX_famdi_document_id', ['documentId'])
@Index('IDX_famdi_asset_id', ['assetId'])
export class FixedAssetMovementDocumentItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'document_id' })
  documentId: number;

  @ManyToOne(() => FixedAssetMovementDocument, (doc) => doc.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'document_id' })
  document: FixedAssetMovementDocument;

  @Column({ name: 'asset_id', type: 'int' })
  assetId: number;

  @Column({ name: 'asset_code', type: 'varchar', length: 50 })
  assetCode: string;

  @Column({ name: 'asset_name', type: 'varchar', length: 255 })
  assetName: string;

  /** Estado del activo ANTES del movimiento — base de la reversión. */
  @Column({ type: 'jsonb' })
  snapshot: Record<string, any>;

  /** Comprobante contable generado por el movimiento de este activo. */
  @Column({ name: 'voucher_id', type: 'uuid', nullable: true })
  voucherId: string | null;

  /** Referencias financieras generadas (CxC, transacción bancaria, ajuste CxP). */
  @Column({ name: 'finance_refs', type: 'jsonb', nullable: true })
  financeRefs: Record<string, any> | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}