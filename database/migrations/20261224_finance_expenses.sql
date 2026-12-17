-- Direct expense vouchers with receipt references and immutable ledger posting.
CREATE TABLE IF NOT EXISTS public.finance_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_code text NOT NULL,
  expense_date date NOT NULL,
  vendor_name text NOT NULL DEFAULT '',
  description text NOT NULL,
  category_account_id uuid NOT NULL REFERENCES public.finance_accounts(id),
  payment_account_id uuid NOT NULL REFERENCES public.finance_accounts(id),
  currency char(3) NOT NULL,
  amount numeric(20,4) NOT NULL CHECK(amount>0),
  receipt_reference text,
  journal_id uuid NOT NULL UNIQUE REFERENCES public.finance_journals(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(currency ~ '^[A-Z]{3}$')
);
CREATE INDEX IF NOT EXISTS finance_expenses_date_idx
  ON public.finance_expenses(company_code,expense_date DESC);

CREATE OR REPLACE FUNCTION public.nyil_create_finance_expense(p_payload jsonb,p_actor text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
 v_id uuid:=gen_random_uuid();
 v_company text:=upper(COALESCE(NULLIF(trim(p_payload->>'company_code'),''),'MAIN'));
 v_date date:=COALESCE(NULLIF(p_payload->>'expense_date','')::date,CURRENT_DATE);
 v_vendor text:=trim(COALESCE(p_payload->>'vendor_name',''));
 v_description text:=trim(COALESCE(p_payload->>'description',''));
 v_category uuid:=(p_payload->>'category_account_id')::uuid;
 v_payment uuid:=(p_payload->>'payment_account_id')::uuid;
 v_currency text:=upper(COALESCE(p_payload->>'currency','USD'));
 v_amount numeric(20,4):=COALESCE(NULLIF(p_payload->>'amount','')::numeric,0);
 v_receipt text:=NULLIF(trim(COALESCE(p_payload->>'receipt_reference','')),'');
 v_bank_currency text;
 v_journal uuid;
BEGIN
 IF v_description='' OR v_amount<=0 OR length(v_currency)<>3 THEN RAISE EXCEPTION 'Invalid expense details'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.finance_accounts WHERE id=v_category AND company_code=v_company AND account_type='expense' AND is_active) THEN
  RAISE EXCEPTION 'Expense category must be an active expense account in the same company';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.finance_accounts WHERE id=v_payment AND company_code=v_company AND account_type='asset' AND is_active) THEN
  RAISE EXCEPTION 'Payment account must be an active asset account in the same company';
 END IF;
 SELECT currency INTO v_bank_currency FROM public.finance_bank_accounts WHERE ledger_account_id=v_payment AND is_active;
 IF v_bank_currency IS NOT NULL AND v_bank_currency<>v_currency THEN RAISE EXCEPTION 'Payment bank account currency does not match expense currency'; END IF;

 v_journal:=public.nyil_create_finance_journal(jsonb_build_object(
  'company_code',v_company,'currency',v_currency,'entry_date',v_date,
  'reference','EXP-'||v_id,'description','Expense: '||v_description,
  'lines',jsonb_build_array(
   jsonb_build_object('account_id',v_category,'description',v_description,'debit',v_amount,'credit',0),
   jsonb_build_object('account_id',v_payment,'description','Expense payment','debit',0,'credit',v_amount)
  )
 ),p_actor);

 INSERT INTO public.finance_expenses(id,company_code,expense_date,vendor_name,description,category_account_id,payment_account_id,currency,amount,receipt_reference,journal_id,created_by)
 VALUES(v_id,v_company,v_date,v_vendor,v_description,v_category,v_payment,v_currency,v_amount,v_receipt,v_journal,p_actor);

 INSERT INTO public.admin_audit_log(admin_email,action,details)
 VALUES(p_actor,'finance.expense.create',jsonb_build_object('expense_id',v_id,'company_code',v_company,'amount',v_amount,'currency',v_currency,'journal_id',v_journal));
 RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.nyil_finance_immutable_expense()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Posted expense vouchers are immutable; create an adjustment journal';
END;
$$;
DROP TRIGGER IF EXISTS finance_expenses_immutable ON public.finance_expenses;
CREATE TRIGGER finance_expenses_immutable
BEFORE UPDATE OR DELETE ON public.finance_expenses
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_immutable_expense();
