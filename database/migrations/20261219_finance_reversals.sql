-- Reversals preserve the audit trail; posted journal rows are never edited or deleted.
CREATE TABLE IF NOT EXISTS public.finance_journal_reversals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_journal_id uuid NOT NULL UNIQUE REFERENCES public.finance_journals(id),
  reversal_journal_id uuid NOT NULL UNIQUE REFERENCES public.finance_journals(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (source_journal_id <> reversal_journal_id)
);

CREATE OR REPLACE FUNCTION public.nyil_reverse_finance_journal(p_journal_id uuid,p_actor text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  v_source public.finance_journals%ROWTYPE;
  v_reversal_id uuid;
  v_lines jsonb;
  v_payload jsonb;
BEGIN
  SELECT * INTO v_source
  FROM public.finance_journals
  WHERE id=p_journal_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Journal not found'; END IF;
  IF v_source.status<>'posted' THEN RAISE EXCEPTION 'Only posted journals can be reversed'; END IF;
  IF EXISTS (SELECT 1 FROM public.finance_journal_reversals WHERE source_journal_id=p_journal_id) THEN
    RAISE EXCEPTION 'This journal has already been reversed';
  END IF;

  SELECT jsonb_agg(jsonb_build_object(
    'account_id',account_id,
    'description',description,
    'debit',credit,
    'credit',debit
  ) ORDER BY created_at,id)
  INTO v_lines
  FROM public.finance_journal_lines
  WHERE journal_id=p_journal_id;

  v_payload:=jsonb_build_object(
    'company_code',v_source.company_code,
    'currency',v_source.currency,
    'entry_date',CURRENT_DATE,
    'reference','REV-'||v_source.journal_number,
    'description','Reversal of journal #'||v_source.journal_number,
    'lines',COALESCE(v_lines,'[]'::jsonb)
  );

  v_reversal_id:=public.nyil_create_finance_journal(v_payload,p_actor);

  INSERT INTO public.finance_journal_reversals(source_journal_id,reversal_journal_id,created_by)
  VALUES(p_journal_id,v_reversal_id,p_actor);

  INSERT INTO public.admin_audit_log(admin_email,action,details)
  VALUES(p_actor,'finance.journal.reverse',jsonb_build_object(
    'source_journal_id',p_journal_id,
    'reversal_journal_id',v_reversal_id
  ));

  RETURN v_reversal_id;
END;
$$;

CREATE INDEX IF NOT EXISTS finance_journal_reversals_created_at_idx
  ON public.finance_journal_reversals(created_at DESC);
