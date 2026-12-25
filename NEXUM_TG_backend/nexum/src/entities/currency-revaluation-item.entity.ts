import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
  CreateDateColumn,
} from 'typeorm';
import { CurrencyRevaluation } from './currency-revaluation.entity';

@Entity('currency_revaluation_items')
export class CurrencyRevaluationItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'revaluation_id', type: 'integer' })
  revaluationId: number;

  /** 'bank' | 'receivable' | 'payable' */
  @Column({ name: 'item_type', type: 'varchar', length: 10 })
  itemType: string;

  @Column({ name: 'item_id', type: 'varchar', length: 50 })
  itemId: string;

  @Column({ name: 'account_code', type: 'varchar', length: 30, nullable: true })
  accountCode: string | null;

  @Column({ name: 'subaccount_code', type: 'varchar', length: 30, nullable: true })
  subaccountCode: string | null;  

  @Column({ type: 'varchar', length: 255, nullable: true })
  description: string | null;

  @Column({ type: 'varchar', length: 3 })
  currency: string;

  @Column({ name: 'foreign_balance', type: 'decimal', precision: 20, scale: 4 })
  foreignBalance: number;

  @Column({ name: 'base_rate', type: 'decimal', precision: 12, scale: 4 })
  baseRate: number;

  @Column({ name: 'new_rate', type: 'decimal', precision: 12, scale: 4 })
  newRate: number;

  @Column({ name: 'difference_cup', type: 'decimal', precision: 20, scale: 4 })
  differenceCup: number;

  @ManyToOne(() => CurrencyRevaluation, (doc) => doc.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'revaluation_id' })
  revaluation: CurrencyRevaluation;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}