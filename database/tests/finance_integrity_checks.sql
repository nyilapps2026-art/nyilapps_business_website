-- Read-only accounting invariants. Run after all finance migrations on a disposable
-- Neon branch containing representative finance data.
DO $$
DECLARE failures bigint;
BEGIN
 SELECT count(*) INTO failures FROM (
  SELECT j.id FROM public.finance_journals j
  JOIN public.finance_journal_lines l ON l.journal_id=j.id
  WHERE j.status='posted' GROUP BY j.id
  HAVING abs(sum(l.debit)-sum(l.credit))>0.0001
 ) q;
 IF failures>0 THEN RAISE EXCEPTION 'Finance invariant failed: % posted journals are unbalanced',failures; END IF;

 SELECT count(*) INTO failures
 FROM public.finance_journals j
 JOIN public.finance_journal_lines l ON l.journal_id=j.id
 JOIN public.finance_accounts a ON a.id=l.account_id
 WHERE j.company_code<>a.company_code;
 IF failures>0 THEN RAISE EXCEPTION 'Finance invariant failed: % journal lines cross company boundaries',failures; END IF;

 SELECT count(*) INTO failures FROM public.finance_invoices i
 WHERE abs(i.total_amount-i.subtotal-i.tax_amount)>0.0001;
 IF failures>0 THEN RAISE EXCEPTION 'Finance invariant failed: % invoice totals do not reconcile to subtotal and tax',failures; END IF;

 SELECT count(*) INTO failures FROM public.finance_invoices i
 WHERE abs(i.paid_amount-(
   COALESCE((SELECT sum(p.amount) FROM public.finance_invoice_payments p WHERE p.invoice_id=i.id),0)
   -COALESCE((SELECT sum(r.amount) FROM public.finance_invoice_refunds r WHERE r.invoice_id=i.id),0)
 ))>0.0001;
 IF failures>0 THEN RAISE EXCEPTION 'Finance invariant failed: % invoice payment balances do not reconcile to net payments',failures; END IF;

 SELECT count(*) INTO failures FROM public.finance_invoices i
 WHERE abs(i.credited_amount-COALESCE((
  SELECT sum(c.total_credit) FROM public.finance_invoice_credit_notes c WHERE c.invoice_id=i.id
 ),0))>0.0001;
 IF failures>0 THEN RAISE EXCEPTION 'Finance invariant failed: % invoice credit balances do not reconcile to credit notes',failures; END IF;

 SELECT count(*) INTO failures FROM public.finance_invoice_payments p
 WHERE COALESCE((SELECT sum(r.amount) FROM public.finance_invoice_refunds r WHERE r.invoice_payment_id=p.id),0)>p.amount+0.0001;
 IF failures>0 THEN RAISE EXCEPTION 'Finance invariant failed: % payments have refunds above their value',failures; END IF;

 SELECT count(*) INTO failures
 FROM public.finance_expenses e JOIN public.finance_journals j ON j.id=e.journal_id
 WHERE j.status<>'posted' OR j.company_code<>e.company_code OR j.currency<>e.currency;
 IF failures>0 THEN RAISE EXCEPTION 'Finance invariant failed: % expense vouchers lack a matching posted journal',failures; END IF;

 SELECT count(*) INTO failures
 FROM public.finance_bank_transactions t
 JOIN public.finance_bank_accounts b ON b.id=t.bank_account_id
 LEFT JOIN public.finance_journals j ON j.id=t.journal_id
 WHERE t.status='matched' AND (
  j.id IS NULL OR j.status<>'posted' OR j.company_code<>b.company_code OR j.currency<>b.currency OR
  (SELECT COALESCE(sum(l.debit-l.credit),0) FROM public.finance_journal_lines l WHERE l.journal_id=j.id AND l.account_id=b.ledger_account_id)
    * CASE WHEN t.direction='inflow' THEN 1 ELSE -1 END < t.amount-0.0001 OR
  (SELECT COALESCE(sum(l.debit-l.credit),0) FROM public.finance_journal_lines l WHERE l.journal_id=j.id AND l.account_id=b.ledger_account_id)
    * CASE WHEN t.direction='inflow' THEN 1 ELSE -1 END > t.amount+0.0001
 );
 IF failures>0 THEN RAISE EXCEPTION 'Finance invariant failed: % matched bank transactions do not reconcile to their ledger journal',failures; END IF;

 SELECT count(*) INTO failures
 FROM public.finance_fiscal_periods a JOIN public.finance_fiscal_periods b
  ON a.company_code=b.company_code AND a.id<b.id
  AND a.start_date<=b.end_date AND a.end_date>=b.start_date;
 IF failures>0 THEN RAISE EXCEPTION 'Finance invariant failed: % fiscal periods overlap',failures; END IF;

 SELECT count(*) INTO failures
 FROM public.finance_budgets b
 JOIN public.finance_fiscal_periods p ON p.id=b.fiscal_period_id
 JOIN public.finance_accounts a ON a.id=b.account_id
 WHERE b.company_code<>p.company_code OR b.company_code<>a.company_code;
 IF failures>0 THEN RAISE EXCEPTION 'Finance invariant failed: % budgets cross company boundaries',failures; END IF;

 SELECT count(*) INTO failures FROM (
  SELECT a.company_code,j.currency,
   COALESCE(sum(l.debit-l.credit) FILTER(WHERE a.account_type='asset'),0) AS assets,
   COALESCE(sum(l.credit-l.debit) FILTER(WHERE a.account_type IN ('liability','equity','revenue')),0)
    -COALESCE(sum(l.debit-l.credit) FILTER(WHERE a.account_type='expense'),0) AS claims
  FROM public.finance_accounts a
  JOIN public.finance_journal_lines l ON l.account_id=a.id
  JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted'
  GROUP BY a.company_code,j.currency
 ) totals WHERE abs(assets-claims)>0.0001;
 IF failures>0 THEN RAISE EXCEPTION 'Finance invariant failed: balance sheet does not balance for % company/currency pairs',failures; END IF;

 RAISE NOTICE 'NYIL finance accounting invariants passed.';
END;
$$;
