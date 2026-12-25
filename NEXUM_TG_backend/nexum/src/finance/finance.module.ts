import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { FinanceService } from './finance.service';
import { ExchangeRatesModule } from '../exchange-rates/exchange-rates.module';
import { CurrencyRevaluation } from '../entities/currency-revaluation.entity';
import { CurrencyRevaluationItem } from '../entities/currency-revaluation-item.entity';
import { CurrencyRevaluationService } from './currency-revaluation.service';
import { CurrencyRevaluationController } from './currency-revaluation.controller';
import { FinanceController } from './finance.controller';
import { AccountReceivable } from '../entities/account-receivable.entity';
import { AccountPayable } from '../entities/account-payable.entity';
import { BankAccount } from '../entities/bank-account.entity';
import { BankTransaction } from '../entities/bank-transaction.entity';
import { Payment } from '../entities/payment.entity';
import { CashRegister } from '../entities/cash-register.entity';
import { CashMovement } from '../entities/cash-movement.entity';
import { BankReconciliation } from '../entities/bank-reconciliation.entity';
import { Invoice } from '../entities/invoice.entity';
import { Customer } from '../entities/customer.entity';
import { AccountingModule } from '../accounting/accounting.module';
import { CounterpartConcept } from '../entities/counterpart-concept.entity';
import { PaymentAllocation } from '../entities/payment-allocation.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AccountReceivable,
      CounterpartConcept,
      AccountPayable,
      BankAccount,
      BankTransaction,
      CurrencyRevaluation,
      CurrencyRevaluationItem,
      Payment,
      PaymentAllocation,
      CashRegister,
      CashMovement,
      BankReconciliation,
      Invoice,
      Customer,
    ]),
    AuthModule,
    ExchangeRatesModule,
    forwardRef(() => AccountingModule),
  ],
  controllers: [FinanceController,CurrencyRevaluationController],
  providers: [FinanceService, CurrencyRevaluationService],
  exports: [FinanceService],
})
export class FinanceModule {}
