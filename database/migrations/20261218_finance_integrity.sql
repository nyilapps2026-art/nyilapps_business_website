-- NYIL finance integrity hardening: journal writes are atomic, balanced and immutable once posted.
ALTER TABLE public.finance_journals
  DROP CONSTRAINT IF EXISTS finance_journals_status_check;
ALTER TABLE public.finance_journals
  ADD CONSTRAINT finance_journals_status_check CHECK (status IN ('draft','posted','void'));

CREATE INDEX IF NOT EXISTS finance_journals_status_date_idx
  ON public.finance_journals(status, entry_date DESC);

CREATE OR REPLACE FUNCTION public.nyil_create_finance_journal(p_payload jsonb,p_actor text)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
 v_id uuid:=gen_random_uuid();
 v_company text:=upper(COALESCE(NULLIF(trim(p_payload->>'company_code'),''),'MAIN'));
 v_currency text:=upper(COALESCE(NULLIF(trim(p_payload->>'currency'),''),'USD'));
 v_debit numeric(20,4); v_credit numeric(20,4); v_line jsonb;
BEGIN
 IF jsonb_typeof(p_payload->'lines')<>'array' OR jsonb_array_length(p_payload->'lines')<2 THEN RAISE EXCEPTION 'A journal needs at least two lines'; END IF;
 IF jsonb_array_length(p_payload->'lines')>50 THEN RAISE EXCEPTION 'A journal cannot exceed 50 lines'; END IF;
 SELECT COALESCE(sum((x->>'debit')::numeric),0),COALESCE(sum((x->>'credit')::numeric),0)
 INTO v_debit,v_credit FROM jsonb_array_elements(p_payload->'lines') x;
 IF v_debit<=0 OR round(v_debit,2)<>round(v_credit,2) THEN RAISE EXCEPTION 'Journal debits and credits must balance'; END IF;
 IF length(v_currency)<>3 OR trim(COALESCE(p_payload->>'description',''))='' THEN RAISE EXCEPTION 'Description and ISO currency are required'; END IF;
 INSERT INTO public.finance_journals(id,company_code,reference,entry_date,currency,description,status,created_by)
 VALUES(v_id,v_company,NULLIF(trim(p_payload->>'reference'),''),COALESCE(NULLIF(p_payload->>'entry_date','')::date,CURRENT_DATE),v_currency,trim(p_payload->>'description'),'draft',p_actor);
 FOR v_line IN SELECT value FROM jsonb_array_elements(p_payload->'lines')
 LOOP
  IF NOT EXISTS(SELECT 1 FROM public.finance_accounts a WHERE a.id=(v_line->>'account_id')::uuid AND a.company_code=v_company AND a.is_active) THEN
   RAISE EXCEPTION 'Account is inactive or belongs to another company';
  END IF;
  INSERT INTO public.finance_journal_lines(journal_id,account_id,description,debit,credit)
  VALUES(v_id,(v_line->>'account_id')::uuid,COALESCE(v_line->>'description',''),COALESCE(NULLIF(v_line->>'debit','')::numeric,0),COALESCE(NULLIF(v_line->>'credit','')::numeric,0));
 END LOOP;
 UPDATE public.finance_journals SET status='posted' WHERE id=v_id;
 INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(p_actor,'finance.journal.create',jsonb_build_object('journal_id',v_id,'company_code',v_company,'currency',v_currency,'debit_total',v_debit));
 RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.nyil_finance_validate_journal_lines()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 v_journal_id uuid;
 v_company text;
 v_debits numeric(20,4);
 v_credits numeric(20,4);
BEGIN
 v_journal_id := CASE WHEN TG_OP='DELETE' THEN OLD.journal_id ELSE NEW.journal_id END;
 SELECT company_code INTO v_company FROM public.finance_journals WHERE id=v_journal_id;
 IF v_company IS NULL THEN RETURN NULL; END IF;
 IF EXISTS (
  SELECT 1 FROM public.finance_journal_lines l
  JOIN public.finance_accounts a ON a.id=l.account_id
  WHERE l.journal_id=v_journal_id AND a.company_code<>v_company
 ) THEN RAISE EXCEPTION 'Journal lines must use accounts from the same company'; END IF;
 SELECT COALESCE(sum(debit),0),COALESCE(sum(credit),0)
 INTO v_debits,v_credits FROM public.finance_journal_lines WHERE journal_id=v_journal_id;
 IF v_debits<=0 OR round(v_debits,2)<>round(v_credits,2) THEN
  RAISE EXCEPTION 'Journal % must have balanced debit and credit totals',v_journal_id;
 END IF;
 RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS finance_journal_lines_balance ON public.finance_journal_lines;
CREATE CONSTRAINT TRIGGER finance_journal_lines_balance
AFTER INSERT OR UPDATE OR DELETE ON public.finance_journal_lines
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION public.nyil_finance_validate_journal_lines();

CREATE OR REPLACE FUNCTION public.nyil_finance_protect_posted_journal()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status='posted' THEN
  RAISE EXCEPTION 'Posted journals are immutable; create a reversing journal instead';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS finance_journals_immutable ON public.finance_journals;
CREATE TRIGGER finance_journals_immutable
BEFORE UPDATE OR DELETE ON public.finance_journals
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_protect_posted_journal();

CREATE OR REPLACE FUNCTION public.nyil_finance_protect_posted_lines()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM public.finance_journals WHERE id=OLD.journal_id AND status='posted') THEN
  RAISE EXCEPTION 'Lines in a posted journal are immutable';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS finance_journal_lines_immutable ON public.finance_journal_lines;
CREATE TRIGGER finance_journal_lines_immutable
BEFORE UPDATE OR DELETE ON public.finance_journal_lines
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_protect_posted_lines();

CREATE OR REPLACE FUNCTION public.nyil_finance_check_line_company()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 v_company text;
 v_status text;
BEGIN
 SELECT company_code,status INTO v_company,v_status
 FROM public.finance_journals WHERE id=NEW.journal_id;
 IF v_company IS NULL OR v_status<>'draft' THEN
  RAISE EXCEPTION 'New journal lines can only be added while the journal is being posted';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM public.finance_accounts
   WHERE id=NEW.account_id AND company_code=v_company AND is_active) THEN
  RAISE EXCEPTION 'Journal line account must be active and belong to the journal company';
 END IF;
 RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS finance_journal_line_company ON public.finance_journal_lines;
CREATE TRIGGER finance_journal_line_company
BEFORE INSERT OR UPDATE ON public.finance_journal_lines
FOR EACH ROW EXECUTE FUNCTION public.nyil_finance_check_line_company();

CREATE OR REPLACE FUNCTION public.nyil_finance_reject_unposted_journal()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 v_status text;
BEGIN
 SELECT status INTO v_status FROM public.finance_journals WHERE id=NEW.id;
 IF v_status='draft' THEN
  RAISE EXCEPTION 'A draft journal cannot be committed; post it with balanced lines';
 END IF;
 RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS finance_journal_must_post ON public.finance_journals;
CREATE CONSTRAINT TRIGGER finance_journal_must_post
AFTER INSERT OR UPDATE ON public.finance_journals
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION public.nyil_finance_reject_unposted_journal();
