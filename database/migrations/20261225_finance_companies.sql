-- Company master and safe company bootstrap with a standard control-account chart.
CREATE TABLE IF NOT EXISTS public.finance_companies (
  company_code text PRIMARY KEY,
  company_name text NOT NULL,
  legal_name text NOT NULL DEFAULT '',
  country_code char(2),
  base_currency char(3) NOT NULL DEFAULT 'USD',
  is_active boolean NOT NULL DEFAULT true,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(company_code ~ '^[A-Z0-9_-]{2,24}$'),
  CHECK(base_currency ~ '^[A-Z]{3}$'),
  CHECK(country_code IS NULL OR country_code ~ '^[A-Z]{2}$')
);

INSERT INTO public.finance_companies(company_code,company_name,created_by)
SELECT DISTINCT company_code,CASE WHEN company_code='MAIN' THEN 'Main company' ELSE company_code END,'system'
FROM public.finance_accounts
ON CONFLICT(company_code) DO NOTHING;

CREATE OR REPLACE FUNCTION public.nyil_create_finance_company(p_payload jsonb,p_actor text)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE
 v_code text:=upper(trim(COALESCE(p_payload->>'company_code','')));
 v_name text:=trim(COALESCE(p_payload->>'company_name',''));
 v_legal text:=trim(COALESCE(p_payload->>'legal_name',''));
 v_country text:=upper(trim(COALESCE(p_payload->>'country_code','')));
 v_currency text:=upper(trim(COALESCE(p_payload->>'base_currency','USD')));
 v_year int:=extract(year from CURRENT_DATE)::int;
BEGIN
 IF v_code !~ '^[A-Z0-9_-]{2,24}$' OR v_name='' OR v_currency !~ '^[A-Z]{3}$'
   OR (v_country<>'' AND v_country !~ '^[A-Z]{2}$') THEN
  RAISE EXCEPTION 'Invalid company details';
 END IF;

 INSERT INTO public.finance_companies(company_code,company_name,legal_name,country_code,base_currency,created_by)
 VALUES(v_code,v_name,v_legal,NULLIF(v_country,''),v_currency,p_actor);

 INSERT INTO public.finance_accounts(company_code,code,name,account_type) VALUES
  (v_code,'1000','Cash on hand','asset'),
  (v_code,'1100','Bank accounts','asset'),
  (v_code,'1200','Accounts receivable','asset'),
  (v_code,'2000','Accounts payable','liability'),
  (v_code,'3000','Owner equity','equity'),
  (v_code,'4000','Sales revenue','revenue'),
  (v_code,'5000','Operating expenses','expense')
 ON CONFLICT(company_code,code) DO NOTHING;

 INSERT INTO public.finance_fiscal_periods(company_code,period_name,start_date,end_date,status,created_by)
 VALUES(v_code,'FY-'||v_year,make_date(v_year,1,1),make_date(v_year,12,31),'open',p_actor)
 ON CONFLICT(company_code,period_name) DO NOTHING;

 INSERT INTO public.admin_audit_log(admin_email,action,details)
 VALUES(p_actor,'finance.company.create',jsonb_build_object('company_code',v_code,'company_name',v_name,'base_currency',v_currency));
 RETURN v_code;
END;
$$;
