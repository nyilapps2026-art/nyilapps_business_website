# NYIL Global Platform — Finance Module

## Purpose
The finance module is an authenticated workspace inside the existing NYIL admin console. It uses the shared Neon/Postgres database and the existing admin authentication gate. It is not a standalone demo or a separate application.

## Implemented foundations
- Company master with base currency, automatic starter chart of accounts and an initial fiscal period for each new company.
- Company-scoped chart of accounts with account types and active/inactive state.
- Double-entry journal posting with debit/credit balance checks at the API and database layers.
- Posted journal immutability; corrections use a linked reversal journal.
- Audit-log records for accounts, journals, reversals, bank operations, invoices, payments, refunds, credit notes, tax codes, periods, budgets, exchange rates and expenses; finance audit events are visible in the admin console.
- Bank account register linked to asset ledger accounts.
- Bank opening balances post a corresponding opening journal.
- Bank statement transaction capture and reconciliation against a posted journal, checking company, currency, ledger account and amount.
- Fiscal periods with overlap prevention and database enforcement that journals can only post into an open period.
- Effective-dated exchange-rate records that cannot be edited or deleted; a new rate is recorded for a new effective date.
- Company-specific sales and purchase tax codes, jurisdiction labels and configurable tax rates, with sales tax posted to liability accounts and recoverable purchase tax to asset accounts.
- Invoice-level tax calculation and balanced journal posting for receivable and payable invoices.
- Account budgets linked to an open fiscal period, with draft/approved state and actual-activity aggregation.
- Accounts receivable and payable invoices, with immutable issued invoice details and journal posting.
- Partial and full invoice payment allocation, with payment journals, outstanding balances and paid/partially-paid status.
- Partial payment refunds with immutable refund records, balanced reversal-side journals, refund limits per original payment and audit logging.
- Partial and full credit notes against the unpaid invoice balance, reversing the corresponding portion of the original tax-aware journal; paid portions are refunded through the separate refund workflow.
- Direct expense vouchers with category and payment ledger accounts, receipt reference and automatic double-entry posting.
- Trial balance, profit and loss, balance sheet with accumulated earnings, bank cash activity and receivables/payables aging views.
- Account-level general-ledger drill-down with opening balances and running balances.
- Base-currency conversion of financial statement amounts using the latest effective-dated direct or inverse FX rate.
- English and Pashto finance workspace labels.

## API routes
All routes below are protected by the existing admin authentication check:
- GET|POST /admin/finance/companies
- PATCH /admin/finance/companies/:code
- GET|POST /admin/finance/accounts
- GET /admin/finance/accounts/:id/ledger
- GET|POST /admin/finance/companies
- PATCH /admin/finance/companies/:code
- PATCH /admin/finance/accounts/:id
- GET|POST /admin/finance/journals
- POST /admin/finance/journals/:id/reverse
- GET /admin/finance/reports
- GET|POST /admin/finance/bank-accounts
- GET|POST /admin/finance/bank-transactions
- POST /admin/finance/bank-transactions/:id/match
- GET|POST /admin/finance/fiscal-periods
- GET /admin/finance/fiscal-periods/:id/close-checklist
- POST /admin/finance/fiscal-periods/:id/close
- GET|POST /admin/finance/exchange-rates
- GET|POST /admin/finance/budgets
- POST /admin/finance/budgets/:id/approve
- GET|POST /admin/finance/tax-codes
- GET|POST /admin/finance/invoices
- GET /admin/finance/invoice-payments
- GET /admin/finance/invoice-refunds
- GET /admin/finance/credit-notes
- GET /admin/finance/audit-log
- POST /admin/finance/invoices/:id/credit-notes
- POST /admin/finance/invoice-payments/:id/refunds
- POST /admin/finance/invoices/:id/payments
- GET|POST /admin/finance/expenses
- GET /admin/finance/reports/statements
- GET /admin/finance/reports/tax

## Database migration order
1. 20261217_global_finance.sql
2. 20261218_finance_integrity.sql
3. 20261219_finance_reversals.sql
4. 20261220_finance_banking.sql
5. 20261221_finance_bank_opening.sql
6. 20261222_finance_periods_budgets_fx.sql
7. 20261223_finance_receivables_payables.sql
8. 20261224_finance_expenses.sql
9. 20261225_finance_companies.sql
10. 20261226_finance_company_guards.sql
11. 20261227_finance_invoice_taxes.sql
12. 20261228_finance_invoice_refunds.sql
13. 20261229_finance_credit_notes.sql
14. 20261230_finance_partial_credit_notes.sql

Apply migrations in chronological order. Test on a Neon branch copied from the production branch before applying to production. The validation branch used during development is nyil-finance-validation.

## Production readiness gaps
This is a working accounting foundation, not yet the complete finance scope described for NYIL. The following must be implemented and tested before the module can be called complete:
- Jurisdiction-specific tax filing rules, exemptions, compound taxes and withholding; credit notes against already-paid portions of invoices and automated reconciliation between those credits and customer/supplier refunds.
- Income receipt workflows outside receivable invoices, receipt-file upload integration and expense receipt-file linking to the media library.
- Payment vouchers, approval limits and maker-checker approval workflows.
- Automated tie-out tests that reconcile cash-flow movements, bank activity, trial balance and balance-sheet totals across multiple companies and currencies.
- Cross-company consolidation, intercompany transactions and elimination journals; current company management and per-company base-currency reporting are implemented, but consolidation is not.
- Company-level finance roles and permissions beyond the existing single-admin authentication gate.
- Budget revision history, amendment approvals and variance drill-down; current budget records and account-level actual aggregation are implemented.
- Comprehensive end-to-end tests against a production-like database; the fiscal-period close checklist, CSV export and print support are implemented.

Do not deploy the finance module to production until the gaps above are implemented or explicitly removed from the agreed scope, all checks pass, and the production migrations have been reviewed.
