-- NYIL Global Platform double-entry finance foundation
CREATE TABLE IF NOT EXISTS public.finance_accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_code text NOT NULL DEFAULT 'MAIN',
 code text NOT NULL,
 name text NOT NULL,
 account_type text NOT NULL CHECK(account_type IN ('asset','liability','equity','revenue','expense')),
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_code,code)
);
CREATE TABLE IF NOT EXISTS public.finance_journals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 journal_number bigserial UNIQUE,
 company_code text NOT NULL DEFAULT 'MAIN',
 reference text,
 entry_date date NOT NULL DEFAULT CURRENT_DATE,
 currency char(3) NOT NULL DEFAULT 'USD',
 description text NOT NULL,
 status text NOT NULL DEFAULT 'posted' CHECK(status IN ('posted','void')),
 created_by text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.finance_journal_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 journal_id uuid NOT NULL REFERENCES public.finance_journals(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES public.finance_accounts(id),
 description text NOT NULL DEFAULT '',
 debit numeric(20,4) NOT NULL DEFAULT 0 CHECK(debit>=0),
 credit numeric(20,4) NOT NULL DEFAULT 0 CHECK(credit>=0),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(NOT(debit>0 AND credit>0)),
 CHECK(debit>0 OR credit>0)
);
CREATE INDEX IF NOT EXISTS finance_journals_date_idx ON public.finance_journals(entry_date DESC);
CREATE INDEX IF NOT EXISTS finance_journals_company_idx ON public.finance_journals(company_code,currency);
CREATE INDEX IF NOT EXISTS finance_lines_journal_idx ON public.finance_journal_lines(journal_id);
CREATE INDEX IF NOT EXISTS finance_lines_account_idx ON public.finance_journal_lines(account_id);
INSERT INTO public.finance_accounts(company_code,code,name,account_type) VALUES
('MAIN','1000','Cash on hand','asset'),('MAIN','1100','Bank accounts','asset'),
('MAIN','2000','Accounts payable','liability'),('MAIN','3000','Owner equity','equity'),
('MAIN','4000','Sales revenue','revenue'),('MAIN','5000','Operating expenses','expense')
ON CONFLICT(company_code,code) DO NOTHING;
CREATE OR REPLACE FUNCTION public.nyil_create_finance_journal(p_payload jsonb,p_actor text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
 v_id uuid:=gen_random_uuid();
 v_company text:=upper(COALESCE(NULLIF(trim(p_payload->>'company_code'),''),'MAIN'));
 v_currency text:=upper(COALESCE(NULLIF(trim(p_payload->>'currency'),''),'USD'));
 v_debit numeric(20,4); v_credit numeric(20,4); v_line jsonb;
BEGIN
 IF jsonb_typeof(p_payload->'lines')<>'array' OR jsonb_array_length(p_payload->'lines')<2 THEN RAISE EXCEPTION 'A journal needs at least two lines'; END IF;
 SELECT COALESCE(sum((x->>'debit')::numeric),0),COALESCE(sum((x->>'credit')::numeric),0)
 INTO v_debit,v_credit FROM jsonb_array_elements(p_payload->'lines') x;
 IF v_debit<=0 OR round(v_debit,2)<>round(v_credit,2) THEN RAISE EXCEPTION 'Journal debits and credits must balance'; END IF;
 IF length(v_currency)<>3 OR trim(COALESCE(p_payload->>'description',''))='' THEN RAISE EXCEPTION 'Description and ISO currency are required'; END IF;
 INSERT INTO public.finance_journals(id,company_code,reference,entry_date,currency,description,created_by)
 VALUES(v_id,v_company,NULLIF(trim(p_payload->>'reference'),''),COALESCE(NULLIF(p_payload->>'entry_date','')::date,CURRENT_DATE),v_currency,trim(p_payload->>'description'),p_actor);
 FOR v_line IN SELECT value FROM jsonb_array_elements(p_payload->'lines')
 LOOP
  IF NOT EXISTS(SELECT 1 FROM public.finance_accounts a WHERE a.id=(v_line->>'account_id')::uuid AND a.company_code=v_company AND a.is_active) THEN
   RAISE EXCEPTION 'Account is inactive or belongs to another company';
  END IF;
  INSERT INTO public.finance_journal_lines(journal_id,account_id,description,debit,credit)
  VALUES(v_id,(v_line->>'account_id')::uuid,COALESCE(v_line->>'description',''),COALESCE(NULLIF(v_line->>'debit','')::numeric,0),COALESCE(NULLIF(v_line->>'credit','')::numeric,0));
 END LOOP;
 INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(p_actor,'finance.journal.create',jsonb_build_object('journal_id',v_id,'company_code',v_company,'currency',v_currency,'debit_total',v_debit));
 RETURN v_id;
END $$;
