-- Refunds reverse an earlier invoice payment and restore the invoice's outstanding balance.
CREATE TABLE IF NOT EXISTS public.finance_invoice_refunds (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 invoice_payment_id uuid NOT NULL REFERENCES public.finance_invoice_payments(id),
 invoice_id uuid NOT NULL REFERENCES public.finance_invoices(id),
 refund_date date NOT NULL,
 amount numeric(20,4) NOT NULL CHECK(amount>0),
 refund_account_id uuid NOT NULL REFERENCES public.finance_accounts(id),
 journal_id uuid NOT NULL UNIQUE REFERENCES public.finance_journals(id),
 created_by text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS finance_invoice_refunds_payment_idx
 ON public.finance_invoice_refunds(invoice_payment_id,refund_date DESC);

CREATE OR REPLACE FUNCTION public.nyil_finance_immutable_invoice_refund()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Posted invoice refunds are immutable; correct them with a new journal';
END;
$$;
DROP TRIGGER IF EXISTS finance_invoice_refunds_immutable ON public.finance_invoice_refunds;
CREATE TRIGGER finance_invoice_refunds_immutable
BEFORE UPDATE OR DELETE ON public.finance_invoice_refunds
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_immutable_invoice_refund();

CREATE OR REPLACE FUNCTION public.nyil_record_finance_invoice_refund(
 p_payment_id uuid,p_amount numeric,p_refund_account_id uuid,p_refund_date date,p_actor text
)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
 v_payment public.finance_invoice_payments%ROWTYPE;
 v_invoice public.finance_invoices%ROWTYPE;
 v_control uuid;
 v_journal uuid;
 v_refund uuid:=gen_random_uuid();
 v_refunded numeric(20,4);
 v_payment_currency text;
BEGIN
 SELECT * INTO v_payment FROM public.finance_invoice_payments WHERE id=p_payment_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invoice payment not found'; END IF;
 SELECT * INTO v_invoice FROM public.finance_invoices WHERE id=v_payment.invoice_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found'; END IF;
 IF p_amount<=0 THEN RAISE EXCEPTION 'Refund amount must be positive'; END IF;
 SELECT COALESCE(sum(amount),0) INTO v_refunded FROM public.finance_invoice_refunds WHERE invoice_payment_id=p_payment_id;
 IF p_amount>v_payment.amount-v_refunded THEN RAISE EXCEPTION 'Refund exceeds the unrefunded payment amount'; END IF;

 IF NOT EXISTS(SELECT 1 FROM public.finance_accounts
   WHERE id=p_refund_account_id AND company_code=v_invoice.company_code AND account_type='asset' AND is_active) THEN
  RAISE EXCEPTION 'Refund account must be an active asset account in the same company';
 END IF;
 SELECT currency INTO v_payment_currency FROM public.finance_bank_accounts
 WHERE ledger_account_id=p_refund_account_id AND is_active;
 IF v_payment_currency IS NOT NULL AND v_payment_currency<>v_invoice.currency THEN
  RAISE EXCEPTION 'Refund bank account currency does not match invoice currency';
 END IF;

 SELECT id INTO v_control FROM public.finance_accounts
 WHERE company_code=v_invoice.company_code AND code=CASE WHEN v_invoice.direction='receivable' THEN '1200' ELSE '2000' END
 AND is_active;
 IF v_control IS NULL THEN RAISE EXCEPTION 'Required receivable/payable control account is missing'; END IF;

 v_journal:=public.nyil_create_finance_journal(jsonb_build_object(
  'company_code',v_invoice.company_code,
  'currency',v_invoice.currency,
  'entry_date',p_refund_date,
  'reference','REFUND-'||v_invoice.invoice_number||'-'||v_refund,
  'description',CASE WHEN v_invoice.direction='receivable' THEN 'Customer refund for invoice ' ELSE 'Supplier refund for invoice ' END||v_invoice.invoice_number,
  'lines',jsonb_build_array(
   jsonb_build_object('account_id',CASE WHEN v_invoice.direction='receivable' THEN v_control ELSE p_refund_account_id END,
    'description','Invoice refund','debit',p_amount,'credit',0),
   jsonb_build_object('account_id',CASE WHEN v_invoice.direction='receivable' THEN p_refund_account_id ELSE v_control END,
    'description','Invoice refund','debit',0,'credit',p_amount)
  )
 ),p_actor);

 INSERT INTO public.finance_invoice_refunds(id,invoice_payment_id,invoice_id,refund_date,amount,refund_account_id,journal_id,created_by)
 VALUES(v_refund,p_payment_id,v_invoice.id,p_refund_date,p_amount,p_refund_account_id,v_journal,p_actor);

 UPDATE public.finance_invoices
 SET paid_amount=paid_amount-p_amount,
     status=CASE WHEN paid_amount-p_amount<=0 THEN 'issued' ELSE 'partially_paid' END
 WHERE id=v_invoice.id;

 INSERT INTO public.admin_audit_log(admin_email,action,details)
 VALUES(p_actor,'finance.invoice.refund',jsonb_build_object(
  'invoice_id',v_invoice.id,'payment_id',p_payment_id,'refund_id',v_refund,'amount',p_amount,'journal_id',v_journal
 ));
 RETURN v_refund;
END;
$$;
