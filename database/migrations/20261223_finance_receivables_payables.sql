-- Receivables, payables, invoice posting and payment allocation.
INSERT INTO public.finance_accounts(company_code,code,name,account_type)
VALUES('MAIN','1200','Accounts receivable','asset')
ON CONFLICT(company_code,code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.finance_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_code text NOT NULL,
  direction text NOT NULL CHECK(direction IN ('receivable','payable')),
  invoice_number text NOT NULL,
  contact_name text NOT NULL,
  issue_date date NOT NULL,
  due_date date NOT NULL,
  currency char(3) NOT NULL,
  subtotal numeric(20,4) NOT NULL CHECK(subtotal>0),
  total_amount numeric(20,4) NOT NULL CHECK(total_amount>0),
  paid_amount numeric(20,4) NOT NULL DEFAULT 0 CHECK(paid_amount>=0 AND paid_amount<=total_amount),
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','issued','partially_paid','paid','cancelled')),
  journal_id uuid NOT NULL UNIQUE REFERENCES public.finance_journals(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(due_date>=issue_date),
  CHECK(currency ~ '^[A-Z]{3}$'),
  UNIQUE(company_code,direction,invoice_number)
);

CREATE TABLE IF NOT EXISTS public.finance_invoice_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.finance_invoices(id),
  account_id uuid NOT NULL REFERENCES public.finance_accounts(id),
  description text NOT NULL,
  quantity numeric(20,4) NOT NULL CHECK(quantity>0),
  unit_price numeric(20,4) NOT NULL CHECK(unit_price>=0),
  line_total numeric(20,4) NOT NULL CHECK(line_total>0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.finance_invoice_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.finance_invoices(id),
  payment_date date NOT NULL,
  amount numeric(20,4) NOT NULL CHECK(amount>0),
  payment_account_id uuid NOT NULL REFERENCES public.finance_accounts(id),
  journal_id uuid NOT NULL UNIQUE REFERENCES public.finance_journals(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS finance_invoices_due_idx
  ON public.finance_invoices(company_code,direction,status,due_date);
CREATE INDEX IF NOT EXISTS finance_invoice_payments_invoice_idx
  ON public.finance_invoice_payments(invoice_id,payment_date DESC);

CREATE OR REPLACE FUNCTION public.nyil_finance_guard_invoice_lines()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_invoice_id uuid; v_status text;
BEGIN
 v_invoice_id:=CASE WHEN TG_OP='DELETE' THEN OLD.invoice_id ELSE NEW.invoice_id END;
 SELECT status INTO v_status FROM public.finance_invoices WHERE id=v_invoice_id;
 IF v_status IS DISTINCT FROM 'draft' THEN
  RAISE EXCEPTION 'Invoice lines are immutable after issue';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS finance_invoice_lines_immutable ON public.finance_invoice_lines;
CREATE TRIGGER finance_invoice_lines_immutable
BEFORE INSERT OR UPDATE OR DELETE ON public.finance_invoice_lines
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_guard_invoice_lines();

CREATE OR REPLACE FUNCTION public.nyil_finance_guard_invoice()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  IF OLD.status<>'draft' THEN RAISE EXCEPTION 'Issued invoices cannot be deleted'; END IF;
  RETURN OLD;
 END IF;
 IF OLD.status<>'draft' AND (
  NEW.company_code<>OLD.company_code OR NEW.direction<>OLD.direction OR
  NEW.invoice_number<>OLD.invoice_number OR NEW.contact_name<>OLD.contact_name OR
  NEW.issue_date<>OLD.issue_date OR NEW.due_date<>OLD.due_date OR
  NEW.currency<>OLD.currency OR NEW.subtotal<>OLD.subtotal OR
  NEW.total_amount<>OLD.total_amount OR NEW.journal_id<>OLD.journal_id
 ) THEN
  RAISE EXCEPTION 'Issued invoice details are immutable; use credit notes or adjustments';
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS finance_invoice_immutable ON public.finance_invoices;
CREATE TRIGGER finance_invoice_immutable
BEFORE UPDATE OR DELETE ON public.finance_invoices
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_guard_invoice();

CREATE OR REPLACE FUNCTION public.nyil_finance_reject_draft_invoice()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_status text;
BEGIN
 SELECT status INTO v_status FROM public.finance_invoices WHERE id=NEW.id;
 IF v_status='draft' THEN RAISE EXCEPTION 'Invoice must be issued before commit'; END IF;
 RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS finance_invoice_must_issue ON public.finance_invoices;
CREATE CONSTRAINT TRIGGER finance_invoice_must_issue
AFTER INSERT OR UPDATE ON public.finance_invoices
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION public.nyil_finance_reject_draft_invoice();

CREATE OR REPLACE FUNCTION public.nyil_create_finance_invoice(p_payload jsonb,p_actor text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
 v_id uuid:=gen_random_uuid();
 v_company text:=upper(COALESCE(NULLIF(trim(p_payload->>'company_code'),''),'MAIN'));
 v_direction text:=COALESCE(p_payload->>'direction','receivable');
 v_currency text:=upper(COALESCE(p_payload->>'currency','USD'));
 v_number text:=trim(COALESCE(p_payload->>'invoice_number',''));
 v_contact text:=trim(COALESCE(p_payload->>'contact_name',''));
 v_issue date:=COALESCE(NULLIF(p_payload->>'issue_date','')::date,CURRENT_DATE);
 v_due date:=COALESCE(NULLIF(p_payload->>'due_date','')::date,v_issue);
 v_subtotal numeric(20,4);
 v_control uuid;
 v_lines jsonb;
 v_journal_lines jsonb;
 v_journal_id uuid;
 v_item jsonb;
 v_qty numeric(20,4);
 v_price numeric(20,4);
 v_total numeric(20,4);
 v_account uuid;
 v_description text;
BEGIN
 IF v_direction NOT IN ('receivable','payable') OR length(v_currency)<>3 OR v_number='' OR v_contact='' OR v_due<v_issue THEN
  RAISE EXCEPTION 'Invalid invoice details';
 END IF;
 IF jsonb_typeof(p_payload->'lines')<>'array' OR jsonb_array_length(p_payload->'lines')<1 OR jsonb_array_length(p_payload->'lines')>100 THEN
  RAISE EXCEPTION 'Invoice must contain between 1 and 100 lines';
 END IF;

 v_lines:=p_payload->'lines';
 v_subtotal:=0;
 v_journal_lines:='[]'::jsonb;
 FOR v_item IN SELECT value FROM jsonb_array_elements(v_lines)
 LOOP
  v_account:=(v_item->>'account_id')::uuid;
  v_qty:=COALESCE(NULLIF(v_item->>'quantity','')::numeric,1);
  v_price:=COALESCE(NULLIF(v_item->>'unit_price','')::numeric,0);
  v_total:=round(v_qty*v_price,4);
  v_description:=trim(COALESCE(v_item->>'description',''));
  IF v_qty<=0 OR v_price<0 OR v_total<=0 OR v_description='' THEN RAISE EXCEPTION 'Invalid invoice line'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.finance_accounts a
    WHERE a.id=v_account AND a.company_code=v_company AND a.is_active
      AND a.account_type=CASE WHEN v_direction='receivable' THEN 'revenue' ELSE 'expense' END) THEN
   RAISE EXCEPTION 'Invoice line must use an active matching revenue/expense account from the same company';
  END IF;
  v_subtotal:=v_subtotal+v_total;
  v_journal_lines:=v_journal_lines||jsonb_build_array(jsonb_build_object(
    'account_id',v_account,'description',v_description,
    'debit',CASE WHEN v_direction='payable' THEN v_total ELSE 0 END,
    'credit',CASE WHEN v_direction='receivable' THEN v_total ELSE 0 END
  ));
 END LOOP;

 SELECT id INTO v_control FROM public.finance_accounts
 WHERE company_code=v_company AND code=CASE WHEN v_direction='receivable' THEN '1200' ELSE '2000' END
 AND is_active AND account_type=CASE WHEN v_direction='receivable' THEN 'asset' ELSE 'liability' END;
 IF v_control IS NULL THEN RAISE EXCEPTION 'Required receivable/payable control account is missing'; END IF;

 v_journal_lines:=jsonb_build_array(jsonb_build_object(
  'account_id',v_control,'description',CASE WHEN v_direction='receivable' THEN 'Accounts receivable' ELSE 'Accounts payable' END,
  'debit',CASE WHEN v_direction='receivable' THEN v_subtotal ELSE 0 END,
  'credit',CASE WHEN v_direction='payable' THEN v_subtotal ELSE 0 END
 ))||v_journal_lines;

 v_journal_id:=public.nyil_create_finance_journal(jsonb_build_object(
  'company_code',v_company,'currency',v_currency,'entry_date',v_issue,
  'reference',v_number,'description',CASE WHEN v_direction='receivable' THEN 'Receivable invoice ' ELSE 'Payable invoice ' END||v_number,
  'lines',v_journal_lines
 ),p_actor);

 INSERT INTO public.finance_invoices(id,company_code,direction,invoice_number,contact_name,issue_date,due_date,currency,subtotal,total_amount,journal_id,created_by,status)
 VALUES(v_id,v_company,v_direction,v_number,v_contact,v_issue,v_due,v_currency,v_subtotal,v_subtotal,v_journal_id,p_actor,'draft');

 FOR v_item IN SELECT value FROM jsonb_array_elements(v_lines)
 LOOP
  v_account:=(v_item->>'account_id')::uuid;
  v_qty:=COALESCE(NULLIF(v_item->>'quantity','')::numeric,1);
  v_price:=COALESCE(NULLIF(v_item->>'unit_price','')::numeric,0);
  v_total:=round(v_qty*v_price,4);
  v_description:=trim(COALESCE(v_item->>'description',''));
  INSERT INTO public.finance_invoice_lines(invoice_id,account_id,description,quantity,unit_price,line_total)
  VALUES(v_id,v_account,v_description,v_qty,v_price,v_total);
 END LOOP;

 UPDATE public.finance_invoices SET status='issued' WHERE id=v_id;

 INSERT INTO public.admin_audit_log(admin_email,action,details)
 VALUES(p_actor,'finance.invoice.create',jsonb_build_object('invoice_id',v_id,'direction',v_direction,'invoice_number',v_number,'total',v_subtotal,'currency',v_currency));
 RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.nyil_record_finance_invoice_payment(p_invoice_id uuid,p_amount numeric,p_payment_account_id uuid,p_payment_date date,p_actor text)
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
 IF v_invoice.status IN ('paid','cancelled') THEN RAISE EXCEPTION 'Invoice is already settled or cancelled'; END IF;
 IF p_amount<=0 THEN RAISE EXCEPTION 'Payment amount must be positive'; END IF;
 v_outstanding:=v_invoice.total_amount-v_invoice.paid_amount;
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
  'company_code',v_invoice.company_code,
  'currency',v_invoice.currency,
  'entry_date',p_payment_date,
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
     status=CASE WHEN paid_amount+p_amount=total_amount THEN 'paid' ELSE 'partially_paid' END
 WHERE id=p_invoice_id;

 INSERT INTO public.admin_audit_log(admin_email,action,details)
 VALUES(p_actor,'finance.invoice.payment',jsonb_build_object('invoice_id',p_invoice_id,'payment_id',v_payment,'amount',p_amount,'journal_id',v_journal));
 RETURN v_payment;
END;
$$;
