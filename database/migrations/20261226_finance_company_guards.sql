-- Enforce company-master referential integrity across the finance ledger.
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='finance_accounts_company_fk') THEN
  ALTER TABLE public.finance_accounts ADD CONSTRAINT finance_accounts_company_fk FOREIGN KEY(company_code) REFERENCES public.finance_companies(company_code);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='finance_journals_company_fk') THEN
  ALTER TABLE public.finance_journals ADD CONSTRAINT finance_journals_company_fk FOREIGN KEY(company_code) REFERENCES public.finance_companies(company_code);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='finance_periods_company_fk') THEN
  ALTER TABLE public.finance_fiscal_periods ADD CONSTRAINT finance_periods_company_fk FOREIGN KEY(company_code) REFERENCES public.finance_companies(company_code);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='finance_bank_accounts_company_fk') THEN
  ALTER TABLE public.finance_bank_accounts ADD CONSTRAINT finance_bank_accounts_company_fk FOREIGN KEY(company_code) REFERENCES public.finance_companies(company_code);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='finance_budgets_company_fk') THEN
  ALTER TABLE public.finance_budgets ADD CONSTRAINT finance_budgets_company_fk FOREIGN KEY(company_code) REFERENCES public.finance_companies(company_code);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='finance_invoices_company_fk') THEN
  ALTER TABLE public.finance_invoices ADD CONSTRAINT finance_invoices_company_fk FOREIGN KEY(company_code) REFERENCES public.finance_companies(company_code);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='finance_expenses_company_fk') THEN
  ALTER TABLE public.finance_expenses ADD CONSTRAINT finance_expenses_company_fk FOREIGN KEY(company_code) REFERENCES public.finance_companies(company_code);
 END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.nyil_finance_require_active_company()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.finance_companies WHERE company_code=NEW.company_code AND is_active=true) THEN
  RAISE EXCEPTION 'Finance operations require an active registered company';
 END IF;
 RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS finance_accounts_active_company ON public.finance_accounts;
CREATE TRIGGER finance_accounts_active_company
BEFORE INSERT OR UPDATE ON public.finance_accounts
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_require_active_company();

DROP TRIGGER IF EXISTS finance_journals_active_company ON public.finance_journals;
CREATE TRIGGER finance_journals_active_company
BEFORE INSERT ON public.finance_journals
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_require_active_company();

DROP TRIGGER IF EXISTS finance_periods_active_company ON public.finance_fiscal_periods;
CREATE TRIGGER finance_periods_active_company
BEFORE INSERT OR UPDATE ON public.finance_fiscal_periods
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_require_active_company();
