import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, CreateDateColumn, JoinColumn,
} from 'typeorm';
import { Company } from './company.entity';
import { Payment } from './payment.entity';
import { AccountReceivable } from './account-receivable.entity';
import { AccountPayable } from './account-payable.entity';

@Entity('payment_allocations')
export class PaymentAllocation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'payment_id', type: 'uuid' })
  paymentId: string;

  @Column({ name: 'account_receivable_id', type: 'uuid', nullable: true })
  accountReceivableId: string | null;

  @Column({ name: 'account_payable_id', type: 'uuid', nullable: true })
  accountPayableId: string | null;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  amount: number;

  @Column({ name: 'company_id', type: 'integer' })
  companyId: number;

  @ManyToOne(() => Payment, (p) => p.allocations, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'payment_id' })
  payment: Payment;

  @ManyToOne(() => AccountReceivable, { nullable: true })
  @JoinColumn({ name: 'account_receivable_id' })
  accountReceivable: AccountReceivable | null;

  @ManyToOne(() => AccountPayable, { nullable: true })
  @JoinColumn({ name: 'account_payable_id' })
  accountPayable: AccountPayable | null;

  @ManyToOne(() => Company)
  @JoinColumn({ name: 'company_id' })
  company: Company;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}