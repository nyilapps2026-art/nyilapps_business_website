-- Support partial and full credit notes against the unpaid balance of an invoice.
ALTER TABLE public.finance_invoice_credit_notes
 ADD COLUMN IF NOT EXISTS subtotal_credit numeric(20,4) NOT NULL DEFAULT 0 CHECK(subtotal_credit>=0),
 ADD COLUMN IF NOT EXISTS tax_credit numeric(20,4) NOT NULL DEFAULT 0 CHECK(tax_credit>=0);

CREATE OR REPLACE FUNCTION public.nyil_create_finance_credit_note(
 p_invoice_id uuid,p_credit_number text,p_amount numeric,p_credit_date date,p_reason text,p_actor text
)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
 v_invoice public.finance_invoices%ROWTYPE;
 v_id uuid:=gen_random_uuid();
 v_journal uuid;
 v_control uuid;
 v_outstanding numeric(20,4);
 v_subtotal_credit numeric(20,4);
 v_tax_credit numeric(20,4);
 v_lines jsonb:='[]'::jsonb;
 v_line record;
 v_noncontrol_count int;
 v_noncontrol_index int:=0;
 v_allocated numeric(20,4):=0;
 v_piece numeric(20,4);
 v_original_amount numeric(20,4);
BEGIN
 SELECT * INTO v_invoice FROM public.finance_invoices WHERE id=p_invoice_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found'; END IF;
 IF v_invoice.status IN ('credited','cancelled') THEN RAISE EXCEPTION 'Invoice is already cancelled or fully credited'; END IF;
 IF trim(COALESCE(p_credit_number,''))='' OR trim(COALESCE(p_reason,''))=''
   OR p_amount<=0 OR p_credit_date<v_invoice.issue_date THEN
  RAISE EXCEPTION 'Invalid credit note details';
 END IF;
 v_outstanding:=v_invoice.total_amount-v_invoice.paid_amount-v_invoice.credited_amount;
 IF p_amount>v_outstanding THEN RAISE EXCEPTION 'Credit note exceeds the unpaid invoice balance'; END IF;
 IF EXISTS(SELECT 1 FROM public.finance_invoice_credit_notes
   WHERE company_code=v_invoice.company_code AND credit_note_number=p_credit_number) THEN
  RAISE EXCEPTION 'Credit note number already exists';
 END IF;

 v_subtotal_credit:=round(p_amount*v_invoice.subtotal/v_invoice.total_amount,4);
 v_tax_credit:=p_amount-v_subtotal_credit;
 SELECT id INTO v_control FROM public.finance_accounts
 WHERE company_code=v_invoice.company_code AND code=CASE WHEN v_invoice.direction='receivable' THEN '1200' ELSE '2000' END
 AND is_active;
 IF v_control IS NULL THEN RAISE EXCEPTION 'Required receivable/payable control account is missing'; END IF;

 SELECT count(*) INTO v_noncontrol_count FROM public.finance_journal_lines
 WHERE journal_id=v_invoice.journal_id AND account_id<>v_control;
 IF v_noncontrol_count<1 THEN RAISE EXCEPTION 'Original invoice journal lines are missing'; END IF;

 FOR v_line IN
  SELECT id,account_id,debit,credit FROM public.finance_journal_lines
  WHERE journal_id=v_invoice.journal_id ORDER BY id
 LOOP
  IF v_line.account_id=v_control THEN
   v_piece:=p_amount;
  ELSE
   v_noncontrol_index:=v_noncontrol_index+1;
   v_original_amount:=v_line.debit+v_line.credit;
   IF v_noncontrol_index=v_noncontrol_count THEN
    v_piece:=p_amount-v_allocated;
   ELSE
    v_piece:=round(v_original_amount*p_amount/v_invoice.total_amount,4);
    v_allocated:=v_allocated+v_piece;
   END IF;
  END IF;
  v_lines:=v_lines||jsonb_build_array(jsonb_build_object(
   'account_id',v_line.account_id,
   'description','Credit note reversal - '||p_credit_number,
   'debit',CASE WHEN v_line.credit>0 THEN v_piece ELSE 0 END,
   'credit',CASE WHEN v_line.debit>0 THEN v_piece ELSE 0 END
  ));
 END LOOP;

 v_journal:=public.nyil_create_finance_journal(jsonb_build_object(
  'company_code',v_invoice.company_code,'currency',v_invoice.currency,'entry_date',p_credit_date,
  'reference',p_credit_number,'description','Credit note for invoice '||v_invoice.invoice_number||': '||p_reason,
  'lines',v_lines
 ),p_actor);

 UPDATE public.finance_invoice_credit_notes
 SET total_credit=p_amount,subtotal_credit=v_subtotal_credit,tax_credit=v_tax_credit
 WHERE false;

 INSERT INTO public.finance_invoice_credit_notes(
  id,company_code,invoice_id,credit_note_number,credit_date,reason,subtotal_credit,tax_credit,total_credit,journal_id,created_by
 ) VALUES (
  v_id,v_invoice.company_code,v_invoice.id,p_credit_number,p_credit_date,p_reason,
  v_subtotal_credit,v_tax_credit,p_amount,v_journal,p_actor
 );

 UPDATE public.finance_invoices
 SET credited_amount=credited_amount+p_amount,
     status=CASE WHEN paid_amount+credited_amount+p_amount>=total_amount THEN 'credited'
                 WHEN paid_amount>0 THEN 'partially_paid' ELSE 'issued' END
 WHERE id=v_invoice.id;

 INSERT INTO public.admin_audit_log(admin_email,action,details)
 VALUES(p_actor,'finance.invoice.credit_note',jsonb_build_object(
  'invoice_id',v_invoice.id,'credit_note_id',v_id,'credit_note_number',p_credit_number,
  'subtotal_credit',v_subtotal_credit,'tax_credit',v_tax_credit,'total_credit',p_amount,'journal_id',v_journal
 ));
 RETURN v_id;
END;
$$;
