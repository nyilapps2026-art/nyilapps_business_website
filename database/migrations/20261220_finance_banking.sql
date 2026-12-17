-- Cash and bank ledger accounts plus bank-statement reconciliation.
CREATE TABLE IF NOT EXISTS public.finance_bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_code text NOT NULL,
  ledger_account_id uuid NOT NULL UNIQUE REFERENCES public.finance_accounts(id),
  bank_name text NOT NULL,
  account_name text NOT NULL,
  account_number_masked text,
  currency char(3) NOT NULL,
  opening_balance numeric(20,4) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_code, bank_name, account_name),
  CHECK (currency ~ '^[A-Z]{3}$')
);

CREATE TABLE IF NOT EXISTS public.finance_bank_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_account_id uuid NOT NULL REFERENCES public.finance_bank_accounts(id),
  transaction_date date NOT NULL,
  external_reference text,
  description text NOT NULL,
  direction text NOT NULL CHECK(direction IN ('inflow','outflow')),
  amount numeric(20,4) NOT NULL CHECK(amount > 0),
  status text NOT NULL DEFAULT 'unmatched' CHECK(status IN ('unmatched','matched')),
  journal_id uuid UNIQUE REFERENCES public.finance_journals(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status='unmatched' AND journal_id IS NULL) OR (status='matched' AND journal_id IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS finance_bank_tx_external_ref_idx
  ON public.finance_bank_transactions(bank_account_id,external_reference)
  WHERE external_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS finance_bank_tx_date_idx
  ON public.finance_bank_transactions(bank_account_id,transaction_date DESC);

CREATE OR REPLACE FUNCTION public.nyil_finance_validate_bank_account()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.finance_accounts a
    WHERE a.id=NEW.ledger_account_id
      AND a.company_code=NEW.company_code
      AND a.account_type='asset'
  ) THEN
    RAISE EXCEPTION 'Bank account must link to an asset ledger account in the same company';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS finance_bank_account_ledger_guard ON public.finance_bank_accounts;
CREATE TRIGGER finance_bank_account_ledger_guard
BEFORE INSERT OR UPDATE ON public.finance_bank_accounts
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_validate_bank_account();

CREATE OR REPLACE FUNCTION public.nyil_match_bank_transaction(p_transaction_id uuid,p_journal_id uuid,p_actor text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  v_tx public.finance_bank_transactions%ROWTYPE;
  v_bank public.finance_bank_accounts%ROWTYPE;
  v_journal public.finance_journals%ROWTYPE;
  v_net numeric(20,4);
BEGIN
  SELECT * INTO v_tx FROM public.finance_bank_transactions
  WHERE id=p_transaction_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bank transaction not found'; END IF;
  IF v_tx.status<>'unmatched' THEN RAISE EXCEPTION 'Bank transaction is already matched'; END IF;

  SELECT * INTO v_bank FROM public.finance_bank_accounts WHERE id=v_tx.bank_account_id;
  IF NOT FOUND OR NOT v_bank.is_active THEN RAISE EXCEPTION 'Bank account is inactive or missing'; END IF;

  SELECT * INTO v_journal FROM public.finance_journals
  WHERE id=p_journal_id AND status='posted';
  IF NOT FOUND THEN RAISE EXCEPTION 'Posted journal not found'; END IF;
  IF v_journal.company_code<>v_bank.company_code OR v_journal.currency<>v_bank.currency THEN
    RAISE EXCEPTION 'Bank transaction and journal company/currency do not match';
  END IF;

  SELECT COALESCE(sum(debit-credit),0) INTO v_net
  FROM public.finance_journal_lines
  WHERE journal_id=p_journal_id AND account_id=v_bank.ledger_account_id;

  IF v_tx.direction='inflow' AND round(v_net,2)<>round(v_tx.amount,2) THEN
    RAISE EXCEPTION 'Journal bank debit does not match the statement amount';
  ELSIF v_tx.direction='outflow' AND round(-v_net,2)<>round(v_tx.amount,2) THEN
    RAISE EXCEPTION 'Journal bank credit does not match the statement amount';
  END IF;
  IF v_net=0 THEN RAISE EXCEPTION 'Journal does not contain a movement on this bank ledger account'; END IF;

  UPDATE public.finance_bank_transactions
  SET status='matched',journal_id=p_journal_id
  WHERE id=p_transaction_id;

  INSERT INTO public.admin_audit_log(admin_email,action,details)
  VALUES(p_actor,'finance.bank_transaction.match',jsonb_build_object(
    'bank_transaction_id',p_transaction_id,'journal_id',p_journal_id,'bank_account_id',v_bank.id
  ));
  RETURN p_transaction_id;
END;
$$;
