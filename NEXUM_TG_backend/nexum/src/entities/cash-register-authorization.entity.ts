import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, CreateDateColumn, JoinColumn,
} from 'typeorm';
import { Company } from './company.entity';
import { CashRegister } from './cash-register.entity';


@Entity('cash_register_authorizations')
export class CashRegisterAuthorization {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'cash_register_id', type: 'uuid' })
  cashRegisterId: string;

  /** 'amount' = cambio de importe autorizado; 'bank_account' = cambio de cuenta que financia. */
  @Column({ name: 'event_type', type: 'varchar', length: 20 })
  eventType: 'amount' | 'bank_account';

  @Column({ name: 'previous_amount', type: 'decimal', precision: 14, scale: 2, nullable: true })
  previousAmount: number | null;

  @Column({ name: 'new_amount', type: 'decimal', precision: 14, scale: 2, nullable: true })
  newAmount: number | null;

  @Column({ name: 'previous_bank_account_id', type: 'uuid', nullable: true })
  previousBankAccountId: string | null;

  @Column({ name: 'new_bank_account_id', type: 'uuid', nullable: true })
  newBankAccountId: string | null;

  /** Referencia a la autorización escrita / acuerdo con el banco. */
  @Column({ type: 'varchar', length: 200, nullable: true })
  reference: string | null;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ name: 'changed_by', type: 'varchar', length: 200, nullable: true })
  changedBy: string | null;

  @Column({ name: 'company_id', type: 'integer' })
  companyId: number;

  @ManyToOne(() => Company)
  @JoinColumn({ name: 'company_id' })
  company: Company;

  @ManyToOne(() => CashRegister)
  @JoinColumn({ name: 'cash_register_id' })
  cashRegister: CashRegister;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}