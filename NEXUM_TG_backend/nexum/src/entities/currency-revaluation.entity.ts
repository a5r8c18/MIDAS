import {
  Entity, PrimaryGeneratedColumn, Column, OneToMany,
  CreateDateColumn, UpdateDateColumn,
} from 'typeorm';
import { CurrencyRevaluationItem } from './currency-revaluation-item.entity';

@Entity('currency_revaluations')
export class CurrencyRevaluation {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'company_id', type: 'integer' })
  companyId: number;

  @Column({ name: 'document_number', type: 'varchar', length: 30 })
  documentNumber: string;

  @Column({ name: 'revaluation_date', type: 'date' })
  revaluationDate: string;

  @Column({ name: 'rate_source', type: 'varchar', length: 30 })
  rateSource: string;

  @Column({ name: 'rate_used', type: 'decimal', precision: 12, scale: 4 })
  rateUsed: number;

  @Column({ name: 'rate_segment', type: 'varchar', length: 20, nullable: true })
  rateSegment: string | null;

  @Column({ name: 'total_gain', type: 'decimal', precision: 15, scale: 2, default: 0 })
  totalGain: number;

  @Column({ name: 'total_loss', type: 'decimal', precision: 15, scale: 2, default: 0 })
  totalLoss: number;

  @Column({ name: 'voucher_id', type: 'uuid', nullable: true })
  voucherId: string | null;

  @Column({ type: 'varchar', length: 20, default: 'active' })
  status: 'active' | 'annulled';

  @Column({ name: 'annulled_at', type: 'timestamp', nullable: true })
  annulledAt: Date | null;

  @Column({ name: 'annulment_reason', type: 'text', nullable: true })
  annulmentReason: string | null;

  @Column({ name: 'created_by', type: 'varchar', length: 255, nullable: true })
  createdBy: string | null;

  @OneToMany(() => CurrencyRevaluationItem, (item) => item.revaluation, { cascade: true })
  items: CurrencyRevaluationItem[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}