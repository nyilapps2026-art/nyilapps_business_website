-- Full credit notes reverse an unpaid invoice in full using a linked journal.
ALTER TABLE public.finance_invoices
  ADD COLUMN IF NOT EXISTS credited_amount numeric(20,4) NOT NULL DEFAULT 0
  CHECK (credited_amount >= 0 AND credited_amount <= total_amount);
ALTER TABLE public.finance_invoices DROP CONSTRAINT IF EXISTS finance_invoices_status_check;
ALTER TABLE public.finance_invoices ADD CONSTRAINT finance_invoices_status_check
  CHECK (status IN ('draft','issued','partially_paid','paid','credited','cancelled'));

CREATE TABLE IF NOT EXISTS public.finance_invoice_credit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_code text NOT NULL REFERENCES public.finance_companies(company_code),
  invoice_id uuid NOT NULL REFERENCES public.finance_invoices(id),
  credit_note_number text NOT NULL,
  credit_date date NOT NULL,
  reason text NOT NULL,
  total_credit numeric(20,4) NOT NULL CHECK(total_credit>0),
  journal_id uuid NOT NULL UNIQUE REFERENCES public.finance_journals(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_code,credit_note_number)
);

CREATE OR REPLACE FUNCTION public.nyil_finance_immutable_credit_note()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Posted credit notes are immutable';
END;
$$;
DROP TRIGGER IF EXISTS finance_credit_notes_immutable ON public.finance_invoice_credit_notes;
CREATE TRIGGER finance_credit_notes_immutable
BEFORE UPDATE OR DELETE ON public.finance_invoice_credit_notes
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_immutable_credit_note();

CREATE OR REPLACE FUNCTION public.nyil_create_finance_credit_note(
  p_invoice_id uuid,p_credit_number text,p_credit_date date,p_reason text,p_actor text
)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  v_invoice public.finance_invoices%ROWTYPE;
  v_id uuid:=gen_random_uuid();
  v_journal uuid;
  v_lines jsonb;
BEGIN
  SELECT * INTO v_invoice FROM public.finance_invoices WHERE id=p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found'; END IF;
  IF v_invoice.status IN ('paid','partially_paid','credited','cancelled')
     OR v_invoice.paid_amount<>0 OR v_invoice.credited_amount<>0 THEN
    RAISE EXCEPTION 'Full credit note is only available for an unpaid invoice';
  END IF;
  IF trim(COALESCE(p_credit_number,''))='' OR trim(COALESCE(p_reason,''))=''
     OR p_credit_date<v_invoice.issue_date THEN
    RAISE EXCEPTION 'Invalid credit note details';
  END IF;
  IF EXISTS(SELECT 1 FROM public.finance_invoice_credit_notes
    WHERE company_code=v_invoice.company_code AND credit_note_number=p_credit_number) THEN
    RAISE EXCEPTION 'Credit note number already exists';
  END IF;

  SELECT jsonb_agg(jsonb_build_object(
    'account_id',account_id,
    'description','Full credit note '||p_credit_number,
    'debit',credit,
    'credit',debit
  ) ORDER BY id) INTO v_lines
  FROM public.finance_journal_lines WHERE journal_id=v_invoice.journal_id;
  IF v_lines IS NULL OR jsonb_array_length(v_lines)<2 THEN
    RAISE EXCEPTION 'Original invoice journal lines are missing';
  END IF;

  v_journal:=public.nyil_create_finance_journal(jsonb_build_object(
    'company_code',v_invoice.company_code,
    'currency',v_invoice.currency,
    'entry_date',p_credit_date,
    'reference',p_credit_number,
    'description','Full credit note for invoice '||v_invoice.invoice_number||': '||p_reason,
    'lines',v_lines
  ),p_actor);

  INSERT INTO public.finance_invoice_credit_notes(
    id,company_code,invoice_id,credit_note_number,credit_date,reason,total_credit,journal_id,created_by
  ) VALUES (
    v_id,v_invoice.company_code,v_invoice.id,p_credit_number,p_credit_date,p_reason,
    v_invoice.total_amount,v_journal,p_actor
  );

  UPDATE public.finance_invoices
  SET credited_amount=total_amount,status='credited'
  WHERE id=v_invoice.id;

  INSERT INTO public.admin_audit_log(admin_email,action,details)
  VALUES(p_actor,'finance.invoice.credit_note',jsonb_build_object(
    'invoice_id',v_invoice.id,'credit_note_id',v_id,'credit_note_number',p_credit_number,
    'total_credit',v_invoice.total_amount,'journal_id',v_journal
  ));
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.nyil_record_finance_invoice_payment(
  p_invoice_id uuid,p_amount numeric,p_payment_account_id uuid,p_payment_date date,p_actor text
)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  v_invoice public.finance_invoices%ROWTYPE;
  v_control uuid;
  v_journal uuid;
  v_payment uuid:=gen_random_uuid();
  v_outstanding numeric(20,4);
  v_bank_currency text;
BEGIN
  SELECT * INTO v_invoice FROM public.finance_invoices WHERE id=p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found'; END IF;
  IF v_invoice.status IN ('paid','credited','cancelled') THEN RAISE EXCEPTION 'Invoice is already settled or cancelled'; END IF;
  IF p_amount<=0 THEN RAISE EXCEPTION 'Payment amount must be positive'; END IF;
  v_outstanding:=v_invoice.total_amount-v_invoice.paid_amount-v_invoice.credited_amount;
  IF p_amount>v_outstanding THEN RAISE EXCEPTION 'Payment exceeds outstanding invoice balance'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.finance_accounts
    WHERE id=p_payment_account_id AND company_code=v_invoice.company_code AND account_type='asset' AND is_active) THEN
    RAISE EXCEPTION 'Payment account must be an active asset account in the same company';
  END IF;
  SELECT currency INTO v_bank_currency FROM public.finance_bank_accounts
  WHERE ledger_account_id=p_payment_account_id AND is_active;
  IF v_bank_currency IS NOT NULL AND v_bank_currency<>v_invoice.currency THEN
    RAISE EXCEPTION 'Payment bank account currency does not match invoice currency';
  END IF;
  SELECT id INTO v_control FROM public.finance_accounts
  WHERE company_code=v_invoice.company_code AND code=CASE WHEN v_invoice.direction='receivable' THEN '1200' ELSE '2000' END
    AND is_active;
  IF v_control IS NULL THEN RAISE EXCEPTION 'Required receivable/payable control account is missing'; END IF;
  v_journal:=public.nyil_create_finance_journal(jsonb_build_object(
    'company_code',v_invoice.company_code,'currency',v_invoice.currency,'entry_date',p_payment_date,
    'reference','PAY-'||v_invoice.invoice_number||'-'||v_payment,
    'description',CASE WHEN v_invoice.direction='receivable' THEN 'Receipt for invoice ' ELSE 'Payment for invoice ' END||v_invoice.invoice_number,
    'lines',jsonb_build_array(
      jsonb_build_object('account_id',CASE WHEN v_invoice.direction='receivable' THEN p_payment_account_id ELSE v_control END,
        'description','Invoice settlement','debit',p_amount,'credit',0),
      jsonb_build_object('account_id',CASE WHEN v_invoice.direction='receivable' THEN v_control ELSE p_payment_account_id END,
        'description','Invoice settlement','debit',0,'credit',p_amount)
    )
  ),p_actor);
  INSERT INTO public.finance_invoice_payments(id,invoice_id,payment_date,amount,payment_account_id,journal_id,created_by)
  VALUES(v_payment,p_invoice_id,p_payment_date,p_amount,p_payment_account_id,v_journal,p_actor);
  UPDATE public.finance_invoices
  SET paid_amount=paid_amount+p_amount,
      status=CASE WHEN paid_amount+p_amount+credited_amount>=total_amount THEN 'paid'
                  WHEN paid_amount+p_amount>0 THEN 'partially_paid' ELSE 'issued' END
  WHERE id=p_invoice_id;
  INSERT INTO public.admin_audit_log(admin_email,action,details)
  VALUES(p_actor,'finance.invoice.payment',jsonb_build_object(
    'invoice_id',p_invoice_id,'payment_id',v_payment,'amount',p_amount,'journal_id',v_journal
  ));
  RETURN v_payment;
END;
$$;
