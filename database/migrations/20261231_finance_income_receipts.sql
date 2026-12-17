-- Direct income receipts for income streams not represented by customer invoices.
CREATE TABLE IF NOT EXISTS public.finance_income_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_code text NOT NULL REFERENCES public.finance_companies(company_code),
  receipt_date date NOT NULL,
  payer_name text NOT NULL DEFAULT '',
  description text NOT NULL,
  income_account_id uuid NOT NULL REFERENCES public.finance_accounts(id),
  deposit_account_id uuid NOT NULL REFERENCES public.finance_accounts(id),
  currency char(3) NOT NULL,
  amount numeric(20,4) NOT NULL CHECK(amount>0),
  receipt_reference text,
  journal_id uuid NOT NULL UNIQUE REFERENCES public.finance_journals(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(currency ~ '^[A-Z]{3}$')
);
CREATE INDEX IF NOT EXISTS finance_income_receipts_date_idx
 ON public.finance_income_receipts(company_code,receipt_date DESC);

CREATE OR REPLACE FUNCTION public.nyil_create_finance_income_receipt(p_payload jsonb,p_actor text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
 v_id uuid:=gen_random_uuid();
 v_company text:=upper(COALESCE(NULLIF(trim(p_payload->>'company_code'),''),'MAIN'));
 v_date date:=COALESCE(NULLIF(p_payload->>'receipt_date','')::date,CURRENT_DATE);
 v_payer text:=trim(COALESCE(p_payload->>'payer_name',''));
 v_description text:=trim(COALESCE(p_payload->>'description',''));
 v_income uuid:=(p_payload->>'income_account_id')::uuid;
 v_deposit uuid:=(p_payload->>'deposit_account_id')::uuid;
 v_currency text:=upper(COALESCE(p_payload->>'currency','USD'));
 v_amount numeric(20,4):=COALESCE(NULLIF(p_payload->>'amount','')::numeric,0);
 v_reference text:=NULLIF(trim(COALESCE(p_payload->>'receipt_reference','')),'');
 v_bank_currency text;
 v_journal uuid;
BEGIN
 IF v_description='' OR v_amount<=0 OR v_currency !~ '^[A-Z]{3}$' THEN
  RAISE EXCEPTION 'Invalid income receipt details';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.finance_accounts WHERE id=v_income AND company_code=v_company AND account_type='revenue' AND is_active) THEN
  RAISE EXCEPTION 'Income category must be an active revenue account in the same company';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.finance_accounts WHERE id=v_deposit AND company_code=v_company AND account_type='asset' AND is_active) THEN
  RAISE EXCEPTION 'Deposit account must be an active asset account in the same company';
 END IF;
 SELECT currency INTO v_bank_currency FROM public.finance_bank_accounts WHERE ledger_account_id=v_deposit AND is_active;
 IF v_bank_currency IS NOT NULL AND v_bank_currency<>v_currency THEN
  RAISE EXCEPTION 'Deposit bank account currency does not match receipt currency';
 END IF;

 v_journal:=public.nyil_create_finance_journal(jsonb_build_object(
  'company_code',v_company,'currency',v_currency,'entry_date',v_date,
  'reference','INC-'||v_id,'description','Income receipt: '||v_description,
  'lines',jsonb_build_array(
   jsonb_build_object('account_id',v_deposit,'description','Income deposit','debit',v_amount,'credit',0),
   jsonb_build_object('account_id',v_income,'description',v_description,'debit',0,'credit',v_amount)
  )
 ),p_actor);

 INSERT INTO public.finance_income_receipts(id,company_code,receipt_date,payer_name,description,income_account_id,deposit_account_id,currency,amount,receipt_reference,journal_id,created_by)
 VALUES(v_id,v_company,v_date,v_payer,v_description,v_income,v_deposit,v_currency,v_amount,v_reference,v_journal,p_actor);

 INSERT INTO public.admin_audit_log(admin_email,action,details)
 VALUES(p_actor,'finance.income_receipt.create',jsonb_build_object(
  'income_receipt_id',v_id,'company_code',v_company,'amount',v_amount,'currency',v_currency,'journal_id',v_journal
 ));
 RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.nyil_finance_immutable_income_receipt()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Posted income receipts are immutable; create an adjustment journal';
END;
$$;
DROP TRIGGER IF EXISTS finance_income_receipts_immutable ON public.finance_income_receipts;
CREATE TRIGGER finance_income_receipts_immutable
BEFORE UPDATE OR DELETE ON public.finance_income_receipts
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_immutable_income_receipt();
