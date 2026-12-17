-- Generic configurable invoice taxes. Jurisdiction-specific tax rates are administered per company.
CREATE TABLE IF NOT EXISTS public.finance_tax_codes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_code text NOT NULL REFERENCES public.finance_companies(company_code),
 tax_code text NOT NULL,
 name text NOT NULL,
 jurisdiction text NOT NULL DEFAULT '',
 direction text NOT NULL CHECK(direction IN ('receivable','payable')),
 rate_percent numeric(9,6) NOT NULL CHECK(rate_percent>=0 AND rate_percent<=100),
 tax_account_id uuid NOT NULL REFERENCES public.finance_accounts(id),
 is_active boolean NOT NULL DEFAULT true,
 created_by text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_code,tax_code,direction)
);
ALTER TABLE public.finance_invoices
 ADD COLUMN IF NOT EXISTS tax_code_id uuid REFERENCES public.finance_tax_codes(id),
 ADD COLUMN IF NOT EXISTS tax_rate numeric(9,6) NOT NULL DEFAULT 0 CHECK(tax_rate>=0 AND tax_rate<=100),
 ADD COLUMN IF NOT EXISTS tax_amount numeric(20,4) NOT NULL DEFAULT 0 CHECK(tax_amount>=0);
INSERT INTO public.finance_accounts(company_code,code,name,account_type)
SELECT company_code,'2100','Sales tax payable','liability' FROM public.finance_companies WHERE is_active=true
ON CONFLICT(company_code,code) DO NOTHING;
INSERT INTO public.finance_accounts(company_code,code,name,account_type)
SELECT company_code,'1300','Input tax recoverable','asset' FROM public.finance_companies WHERE is_active=true
ON CONFLICT(company_code,code) DO NOTHING;

CREATE OR REPLACE FUNCTION public.nyil_finance_validate_tax_code()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_company text; v_type text;
BEGIN
 SELECT company_code,account_type INTO v_company,v_type FROM public.finance_accounts
 WHERE id=NEW.tax_account_id AND is_active;
 IF v_company IS NULL OR v_company<>NEW.company_code THEN RAISE EXCEPTION 'Tax ledger account must belong to the same company'; END IF;
 IF (NEW.direction='receivable' AND v_type<>'liability') OR (NEW.direction='payable' AND v_type<>'asset') THEN
  RAISE EXCEPTION 'Sales tax must use a liability account; purchase tax must use an asset account';
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS finance_tax_code_guard ON public.finance_tax_codes;
CREATE TRIGGER finance_tax_code_guard BEFORE INSERT OR UPDATE ON public.finance_tax_codes
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_validate_tax_code();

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
  NEW.tax_code_id IS DISTINCT FROM OLD.tax_code_id OR NEW.tax_rate<>OLD.tax_rate OR
  NEW.tax_amount<>OLD.tax_amount OR NEW.total_amount<>OLD.total_amount OR NEW.journal_id<>OLD.journal_id
 ) THEN
  RAISE EXCEPTION 'Issued invoice details are immutable; use credit notes or adjustments';
 END IF;
 RETURN NEW;
END;
$$;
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
 v_tax_code uuid:=NULLIF(p_payload->>'tax_code_id','')::uuid;
 v_tax_account uuid;
 v_tax_rate numeric(9,6):=0;
 v_tax_amount numeric(20,4):=0;
 v_invoice_total numeric(20,4);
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

 IF v_tax_code IS NOT NULL THEN
  SELECT rate_percent,tax_account_id INTO v_tax_rate,v_tax_account
  FROM public.finance_tax_codes
  WHERE id=v_tax_code AND company_code=v_company AND direction=v_direction AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active tax code for this company and invoice type was not found'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.finance_accounts WHERE id=v_tax_account AND company_code=v_company AND is_active
    AND account_type=CASE WHEN v_direction='receivable' THEN 'liability' ELSE 'asset' END) THEN
   RAISE EXCEPTION 'Tax account type does not match invoice direction';
  END IF;
  v_tax_amount:=round(v_subtotal*v_tax_rate/100,4);
 END IF;
 v_invoice_total:=v_subtotal+v_tax_amount;

 v_journal_lines:=jsonb_build_array(jsonb_build_object(
  'account_id',v_control,'description',CASE WHEN v_direction='receivable' THEN 'Accounts receivable' ELSE 'Accounts payable' END,
  'debit',CASE WHEN v_direction='receivable' THEN v_invoice_total ELSE 0 END,
  'credit',CASE WHEN v_direction='payable' THEN v_invoice_total ELSE 0 END
 ))||v_journal_lines;

 IF v_tax_amount>0 THEN
  v_journal_lines:=v_journal_lines||jsonb_build_array(jsonb_build_object(
   'account_id',v_tax_account,'description','Tax - '||v_number,
   'debit',CASE WHEN v_direction='payable' THEN v_tax_amount ELSE 0 END,
   'credit',CASE WHEN v_direction='receivable' THEN v_tax_amount ELSE 0 END
  ));
 END IF;

 v_journal_id:=public.nyil_create_finance_journal(jsonb_build_object(
  'company_code',v_company,'currency',v_currency,'entry_date',v_issue,
  'reference',v_number,'description',CASE WHEN v_direction='receivable' THEN 'Receivable invoice ' ELSE 'Payable invoice ' END||v_number,
  'lines',v_journal_lines
 ),p_actor);

 INSERT INTO public.finance_invoices(id,company_code,direction,invoice_number,contact_name,issue_date,due_date,currency,subtotal,tax_code_id,tax_rate,tax_amount,total_amount,journal_id,created_by,status)
 VALUES(v_id,v_company,v_direction,v_number,v_contact,v_issue,v_due,v_currency,v_subtotal,v_tax_code,v_tax_rate,v_tax_amount,v_invoice_total,v_journal_id,p_actor,'draft');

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
 VALUES(p_actor,'finance.invoice.create',jsonb_build_object('invoice_id',v_id,'direction',v_direction,'invoice_number',v_number,'subtotal',v_subtotal,'tax_amount',v_tax_amount,'total',v_invoice_total,'currency',v_currency));
 RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.nyil_finance_seed_tax_accounts()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO public.finance_accounts(company_code,code,name,account_type) VALUES
  (NEW.company_code,'2100','Sales tax payable','liability'),
  (NEW.company_code,'1300','Input tax recoverable','asset')
 ON CONFLICT(company_code,code) DO NOTHING;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS finance_company_seed_tax_accounts ON public.finance_companies;
CREATE TRIGGER finance_company_seed_tax_accounts
AFTER INSERT ON public.finance_companies
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_seed_tax_accounts();
