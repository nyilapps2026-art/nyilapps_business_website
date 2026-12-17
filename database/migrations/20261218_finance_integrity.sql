-- NYIL finance integrity hardening: posted entries are immutable and balanced at commit.
CREATE INDEX IF NOT EXISTS finance_journals_status_date_idx
  ON public.finance_journals(status, entry_date DESC);

CREATE OR REPLACE FUNCTION public.nyil_finance_validate_journal_lines()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_journal_id uuid;
  v_company text;
  v_debits numeric(20,4);
  v_credits numeric(20,4);
BEGIN
  v_journal_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.journal_id ELSE NEW.journal_id END;

  SELECT company_code INTO v_company
  FROM public.finance_journals
  WHERE id = v_journal_id;

  IF v_company IS NULL THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.finance_journal_lines l
    JOIN public.finance_accounts a ON a.id = l.account_id
    WHERE l.journal_id = v_journal_id
      AND a.company_code <> v_company
  ) THEN
    RAISE EXCEPTION 'Journal lines must use accounts from the same company';
  END IF;

  SELECT COALESCE(sum(debit), 0), COALESCE(sum(credit), 0)
    INTO v_debits, v_credits
  FROM public.finance_journal_lines
  WHERE journal_id = v_journal_id;

  IF v_debits <= 0 OR round(v_debits, 2) <> round(v_credits, 2) THEN
    RAISE EXCEPTION 'Journal % must have balanced debit and credit totals', v_journal_id;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS finance_journal_lines_balance ON public.finance_journal_lines;
CREATE CONSTRAINT TRIGGER finance_journal_lines_balance
AFTER INSERT OR UPDATE OR DELETE ON public.finance_journal_lines
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_validate_journal_lines();

CREATE OR REPLACE FUNCTION public.nyil_finance_protect_posted_journal()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'posted' THEN
    RAISE EXCEPTION 'Posted journals are immutable; create a reversing journal instead';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS finance_journals_immutable ON public.finance_journals;
CREATE TRIGGER finance_journals_immutable
BEFORE UPDATE OR DELETE ON public.finance_journals
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_protect_posted_journal();

CREATE OR REPLACE FUNCTION public.nyil_finance_protect_posted_lines()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_journal_id uuid;
BEGIN
  v_journal_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.journal_id ELSE OLD.journal_id END;
  IF EXISTS (
    SELECT 1 FROM public.finance_journals
    WHERE id = v_journal_id AND status = 'posted'
  ) THEN
    RAISE EXCEPTION 'Lines in a posted journal are immutable';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS finance_journal_lines_immutable ON public.finance_journal_lines;
CREATE TRIGGER finance_journal_lines_immutable
BEFORE UPDATE OR DELETE ON public.finance_journal_lines
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_protect_posted_lines();

-- Guard direct inserts as well as API-created entries against cross-company accounts.
CREATE OR REPLACE FUNCTION public.nyil_finance_check_line_company()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_company text;
BEGIN
  SELECT company_code INTO v_company
  FROM public.finance_journals
  WHERE id = NEW.journal_id;

  IF v_company IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.finance_accounts
    WHERE id = NEW.account_id AND company_code = v_company
  ) THEN
    RAISE EXCEPTION 'Journal line account must belong to the journal company';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS finance_journal_line_company ON public.finance_journal_lines;
CREATE TRIGGER finance_journal_line_company
BEFORE INSERT OR UPDATE ON public.finance_journal_lines
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_check_line_company();
