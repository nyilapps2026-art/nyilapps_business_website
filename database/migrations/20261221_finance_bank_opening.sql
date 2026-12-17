-- Opening balances must be reflected in the general ledger, not stored as display-only values.
ALTER TABLE public.finance_bank_accounts
  ADD CONSTRAINT finance_bank_accounts_opening_balance_nonnegative CHECK(opening_balance >= 0);

CREATE OR REPLACE FUNCTION public.nyil_create_finance_bank_account(p_payload jsonb,p_actor text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  v_id uuid:=gen_random_uuid();
  v_company text:=upper(COALESCE(NULLIF(trim(p_payload->>'company_code'),''),'MAIN'));
  v_ledger uuid:=(p_payload->>'ledger_account_id')::uuid;
  v_currency text:=upper(COALESCE(NULLIF(trim(p_payload->>'currency'),''),'USD'));
  v_bank text:=trim(COALESCE(p_payload->>'bank_name',''));
  v_name text:=trim(COALESCE(p_payload->>'account_name',''));
  v_opening numeric(20,4):=COALESCE(NULLIF(p_payload->>'opening_balance','')::numeric,0);
  v_equity uuid;
BEGIN
  IF v_bank='' OR v_name='' OR length(v_currency)<>3 OR v_opening<0 THEN
    RAISE EXCEPTION 'Invalid bank account details';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.finance_accounts WHERE id=v_ledger AND company_code=v_company AND account_type='asset' AND is_active) THEN
    RAISE EXCEPTION 'Bank account must use an active asset ledger account from the same company';
  END IF;

  INSERT INTO public.finance_bank_accounts(id,company_code,ledger_account_id,bank_name,account_name,account_number_masked,currency,opening_balance)
  VALUES(v_id,v_company,v_ledger,v_bank,v_name,NULLIF(trim(p_payload->>'account_number_masked'),''),v_currency,v_opening);

  IF v_opening>0 THEN
    SELECT id INTO v_equity FROM public.finance_accounts
    WHERE company_code=v_company AND code='3000' AND account_type='equity' AND is_active;
    IF v_equity IS NULL THEN RAISE EXCEPTION 'An active owner equity account (code 3000) is required for opening balances'; END IF;
    PERFORM public.nyil_create_finance_journal(jsonb_build_object(
      'company_code',v_company,
      'currency',v_currency,
      'entry_date',CURRENT_DATE,
      'reference','BANK-OPENING-'||v_id,
      'description','Opening balance - '||v_bank||' / '||v_name,
      'lines',jsonb_build_array(
        jsonb_build_object('account_id',v_ledger,'description','Bank opening balance','debit',v_opening,'credit',0),
        jsonb_build_object('account_id',v_equity,'description','Opening balance equity','debit',0,'credit',v_opening)
      )
    ),p_actor);
  END IF;

  INSERT INTO public.admin_audit_log(admin_email,action,details)
  VALUES(p_actor,'finance.bank_account.create',jsonb_build_object(
    'bank_account_id',v_id,'company_code',v_company,'currency',v_currency,'opening_balance',v_opening
  ));
  RETURN v_id;
END;
$$;
