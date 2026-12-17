-- Fiscal periods, foreign-exchange rates and account budgets.
CREATE TABLE IF NOT EXISTS public.finance_fiscal_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_code text NOT NULL,
  period_name text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_by text,
  closed_at timestamptz,
  CHECK(end_date>=start_date),
  UNIQUE(company_code,period_name)
);

INSERT INTO public.finance_fiscal_periods(company_code,period_name,start_date,end_date,status,created_by)
VALUES('MAIN','FY-2026','2026-01-01','2026-12-31','open','system')
ON CONFLICT(company_code,period_name) DO NOTHING;

CREATE OR REPLACE FUNCTION public.nyil_finance_validate_period()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.finance_fiscal_periods p
    WHERE p.company_code=NEW.company_code
      AND p.id<>COALESCE(NEW.id,'00000000-0000-0000-0000-000000000000'::uuid)
      AND NEW.start_date<=p.end_date AND NEW.end_date>=p.start_date
  ) THEN
    RAISE EXCEPTION 'Fiscal periods for a company cannot overlap';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS finance_period_no_overlap ON public.finance_fiscal_periods;
CREATE TRIGGER finance_period_no_overlap
BEFORE INSERT OR UPDATE ON public.finance_fiscal_periods
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_validate_period();

CREATE OR REPLACE FUNCTION public.nyil_finance_require_open_period()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.finance_fiscal_periods p
    WHERE p.company_code=NEW.company_code
      AND NEW.entry_date BETWEEN p.start_date AND p.end_date
      AND p.status='open'
  ) THEN
    RAISE EXCEPTION 'No open fiscal period covers this journal date';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS finance_journal_open_period ON public.finance_journals;
CREATE TRIGGER finance_journal_open_period
BEFORE INSERT ON public.finance_journals
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_require_open_period();

CREATE TABLE IF NOT EXISTS public.finance_exchange_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_currency char(3) NOT NULL,
  to_currency char(3) NOT NULL,
  effective_date date NOT NULL,
  rate numeric(24,10) NOT NULL CHECK(rate>0),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(from_currency ~ '^[A-Z]{3}$'),
  CHECK(to_currency ~ '^[A-Z]{3}$'),
  CHECK(from_currency<>to_currency),
  UNIQUE(from_currency,to_currency,effective_date)
);
CREATE INDEX IF NOT EXISTS finance_exchange_rates_lookup_idx
  ON public.finance_exchange_rates(from_currency,to_currency,effective_date DESC);

CREATE OR REPLACE FUNCTION public.nyil_finance_immutable_exchange_rate()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Exchange rates are immutable; add a new effective-dated rate';
END;
$$;
DROP TRIGGER IF EXISTS finance_exchange_rates_immutable ON public.finance_exchange_rates;
CREATE TRIGGER finance_exchange_rates_immutable
BEFORE UPDATE OR DELETE ON public.finance_exchange_rates
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_immutable_exchange_rate();

CREATE TABLE IF NOT EXISTS public.finance_budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_code text NOT NULL,
  fiscal_period_id uuid NOT NULL REFERENCES public.finance_fiscal_periods(id),
  account_id uuid NOT NULL REFERENCES public.finance_accounts(id),
  currency char(3) NOT NULL,
  budget_amount numeric(20,4) NOT NULL CHECK(budget_amount>=0),
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','closed')),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_by text,
  approved_at timestamptz,
  UNIQUE(fiscal_period_id,account_id,currency),
  CHECK(currency ~ '^[A-Z]{3}$')
);

CREATE OR REPLACE FUNCTION public.nyil_finance_validate_budget()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_period_company text;
  v_account_company text;
  v_period_status text;
BEGIN
  SELECT company_code,status INTO v_period_company,v_period_status
  FROM public.finance_fiscal_periods WHERE id=NEW.fiscal_period_id;
  SELECT company_code INTO v_account_company FROM public.finance_accounts WHERE id=NEW.account_id;
  IF v_period_company IS NULL OR v_account_company IS NULL
    OR v_period_company<>NEW.company_code OR v_account_company<>NEW.company_code THEN
    RAISE EXCEPTION 'Budget period, account and company must match';
  END IF;
  IF v_period_status<>'open' THEN RAISE EXCEPTION 'Budgets can only be created for open fiscal periods'; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS finance_budget_company_guard ON public.finance_budgets;
CREATE TRIGGER finance_budget_company_guard
BEFORE INSERT OR UPDATE ON public.finance_budgets
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_validate_budget();

CREATE INDEX IF NOT EXISTS finance_budgets_period_idx
  ON public.finance_budgets(company_code,fiscal_period_id,status);
