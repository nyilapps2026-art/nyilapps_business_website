export function isIsoDate(value) {
 if(typeof value!=='string'||! /^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
 const date=new Date(value+'T00:00:00.000Z');
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}

export async function handleFinanceRoute({request,url,sql,email,origin,response,safeText}) {
 const path=url.pathname;
 if(!path.startsWith('/admin/finance/')) return null;

 if(request.method==='GET'&&path==='/admin/finance/companies'){
  const rows=await sql`SELECT company_code,company_name,legal_name,country_code,base_currency,is_active,created_by,created_at FROM public.finance_companies ORDER BY company_code`;
  return response({companies:rows},200,origin);
 }
 if(request.method==='POST'&&path==='/admin/finance/companies'){
  const b=await request.json(),company=safeText(b.company_code,24).toUpperCase(),name=safeText(b.company_name,160),legal=safeText(b.legal_name,200),country=safeText(b.country_code,2).toUpperCase(),currency=safeText(b.base_currency||'USD',3).toUpperCase();
  if(!/^[A-Z0-9_-]{2,24}$/.test(company)||!name||!/^[A-Z]{3}$/.test(currency)||(country&&!/^[A-Z]{2}$/.test(country)))return response({error:'Invalid company details.'},400,origin);
  const [exists]=await sql`SELECT company_code FROM public.finance_companies WHERE company_code=${company}`;
  if(exists)return response({error:'Company code already exists.'},409,origin);
  await sql`SELECT public.nyil_create_finance_company(${JSON.stringify({company_code:company,company_name:name,legal_name:legal,country_code:country,base_currency:currency})}::jsonb,${email}) AS company_code`;
  const [row]=await sql`SELECT * FROM public.finance_companies WHERE company_code=${company}`;
  return response({company:row},201,origin);
 }
 const companyMatch=path.match(/^\/admin\/finance\/companies\/([A-Z0-9_-]{2,24})$/);
 if(companyMatch&&request.method==='PATCH'){
  const b=await request.json(),name=safeText(b.company_name,160),legal=safeText(b.legal_name,200),currency=safeText(b.base_currency,3).toUpperCase();
  if(!name||!/^[A-Z]{3}$/.test(currency))return response({error:'Invalid company details.'},400,origin);
  const [row]=await sql`UPDATE public.finance_companies SET company_name=${name},legal_name=${legal},base_currency=${currency} WHERE company_code=${companyMatch[1]} RETURNING *`;
  if(!row)return response({error:'Company not found.'},404,origin);
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.company.update',${JSON.stringify({company_code:row.company_code,base_currency:currency})}::jsonb)`;
  return response({company:row},200,origin);
 }
 if(request.method==='GET'&&path==='/admin/finance/accounts'){
  const rows=await sql`SELECT id,company_code,code,name,account_type,is_active,created_at,updated_at FROM public.finance_accounts ORDER BY company_code,code`;
  return response({accounts:rows},200,origin);
 }
 if(request.method==='POST'&&path==='/admin/finance/accounts'){
  const b=await request.json(), company=safeText(b.company_code||'MAIN',24).toUpperCase(), code=safeText(b.code,24).toUpperCase(), name=safeText(b.name,120), type=safeText(b.account_type,20);
  if(!/^[A-Z0-9_-]{2,24}$/.test(company)||!/^[A-Z0-9_-]{2,24}$/.test(code)||!name||!['asset','liability','equity','revenue','expense'].includes(type)) return response({error:'Invalid account details.'},400,origin);
  const [row]=await sql`INSERT INTO public.finance_accounts(company_code,code,name,account_type) VALUES(${company},${code},${name},${type}) RETURNING id,company_code,code,name,account_type,is_active`;
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.account.create',${JSON.stringify({account_id:row.id,company,code})}::jsonb)`;
  return response({account:row},201,origin);
 }

 const ledgerMatch=path.match(/^\/admin\/finance\/accounts\/([a-f0-9-]{36})\/ledger$/i);
 if(ledgerMatch&&request.method==='GET'){
  const from=safeText(url.searchParams.get('from')||'1900-01-01',10),to=safeText(url.searchParams.get('to')||new Date().toISOString().slice(0,10),10);
  if(!isIsoDate(from)||!isIsoDate(to)||to<from)return response({error:'Invalid ledger date range.'},400,origin);
  const [account]=await sql`SELECT id,company_code,code,name,account_type FROM public.finance_accounts WHERE id=${ledgerMatch[1]}`;
  if(!account)return response({error:'Account not found.'},404,origin);
  const [opening,entries]=await Promise.all([
   sql`SELECT j.currency,COALESCE(sum(l.debit-l.credit),0) AS opening_balance FROM public.finance_journal_lines l JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted' WHERE l.account_id=${ledgerMatch[1]} AND j.entry_date<${from}::date GROUP BY j.currency`,
   sql`WITH entries AS (SELECT j.id,j.journal_number,j.entry_date,j.reference,j.description,j.currency,j.created_by,l.description AS line_description,l.debit,l.credit,l.created_at FROM public.finance_journal_lines l JOIN public.finance_journals j ON j.id=l.journal_id WHERE l.account_id=${ledgerMatch[1]} AND j.status='posted' AND j.entry_date BETWEEN ${from}::date AND ${to}::date), opening AS (SELECT j.currency,COALESCE(sum(l.debit-l.credit),0) AS balance FROM public.finance_journal_lines l JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted' WHERE l.account_id=${ledgerMatch[1]} AND j.entry_date<${from}::date GROUP BY j.currency) SELECT e.*,COALESCE(o.balance,0)+sum(e.debit-e.credit) OVER(PARTITION BY e.currency ORDER BY e.entry_date,e.journal_number,e.created_at ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_balance FROM entries e LEFT JOIN opening o ON o.currency=e.currency ORDER BY e.entry_date,e.journal_number,e.created_at`
  ]);
  return response({account,period:{from,to},opening_balances:opening,entries},200,origin);
 }
 const am=path.match(/^\/admin\/finance\/accounts\/([a-f0-9-]{36})$/i);
 if(am&&request.method==='PATCH'){
  const b=await request.json(); if(typeof b.is_active!=='boolean') return response({error:'Invalid account status.'},400,origin);
  const [row]=await sql`UPDATE public.finance_accounts SET is_active=${b.is_active},updated_at=now() WHERE id=${am[1]} RETURNING id,company_code,code,name,account_type,is_active`;
  if(!row)return response({error:'Account not found.'},404,origin);
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.account.status',${JSON.stringify({account_id:row.id,is_active:row.is_active})}::jsonb)`;
  return response({account:row},200,origin);
 }
 const reversalMatch=path.match(/^\/admin\/finance\/journals\/([a-f0-9-]{36})\/reverse$/i);
 if(reversalMatch&&request.method==='POST'){
  try{
   const [created]=await sql`SELECT public.nyil_reverse_finance_journal(${reversalMatch[1]}::uuid,${email}) AS id`;
   return response({journal:{id:created.id},message:'Reversal posted.'},201,origin);
  }catch(error){
   const message=String(error?.message||'Could not reverse journal.');
   const status=message.includes('already been reversed')?409:message.includes('Journal not found')?404:message.includes('Only posted journals')?409:500;
   return response({error:status===500?'Could not reverse journal.':message},status,origin);
  }
 }
 if(request.method==='GET'&&path==='/admin/finance/bank-accounts'){
  const rows=await sql`SELECT b.id,b.company_code,b.bank_name,b.account_name,b.account_number_masked,b.currency,b.opening_balance,b.is_active,b.ledger_account_id,a.code AS ledger_code,a.name AS ledger_name FROM public.finance_bank_accounts b JOIN public.finance_accounts a ON a.id=b.ledger_account_id ORDER BY b.company_code,b.bank_name,b.account_name`;
  return response({bank_accounts:rows},200,origin);
 }
 if(request.method==='POST'&&path==='/admin/finance/bank-accounts'){
  const b=await request.json(),company=safeText(b.company_code||'MAIN',24).toUpperCase(),ledger=String(b.ledger_account_id||''),bank=safeText(b.bank_name,120),name=safeText(b.account_name,120),currency=safeText(b.currency||'USD',3).toUpperCase(),number=safeText(b.account_number_masked,40),opening=Number(b.opening_balance||0);
  if(!/^[A-Z0-9_-]{2,24}$/.test(company)||!/^[0-9a-f-]{36}$/i.test(ledger)||!bank||!name||!/^[A-Z]{3}$/.test(currency)||!Number.isFinite(opening)||opening<0)return response({error:'Invalid bank account details.'},400,origin);
  const [duplicate]=await sql`SELECT id FROM public.finance_bank_accounts WHERE ledger_account_id=${ledger} OR (company_code=${company} AND bank_name=${bank} AND account_name=${name}) LIMIT 1`;
  if(duplicate)return response({error:'This bank account is already registered.'},409,origin);
  const payload={company_code:company,ledger_account_id:ledger,bank_name:bank,account_name:name,account_number_masked:number,currency,opening_balance:opening};
  const [created]=await sql`SELECT public.nyil_create_finance_bank_account(${JSON.stringify(payload)}::jsonb,${email}) AS id`;
  const [row]=await sql`SELECT * FROM public.finance_bank_accounts WHERE id=${created.id}`;
  return response({bank_account:row},201,origin);
 }
 if(request.method==='GET'&&path==='/admin/finance/bank-transactions'){
  const rows=await sql`SELECT t.id,t.transaction_date,t.external_reference,t.description,t.direction,t.amount,t.status,t.journal_id,j.journal_number,b.id AS bank_account_id,b.bank_name,b.account_name,b.company_code,b.currency FROM public.finance_bank_transactions t JOIN public.finance_bank_accounts b ON b.id=t.bank_account_id LEFT JOIN public.finance_journals j ON j.id=t.journal_id ORDER BY t.transaction_date DESC,t.created_at DESC LIMIT 500`;
  return response({transactions:rows},200,origin);
 }
 if(request.method==='POST'&&path==='/admin/finance/bank-transactions'){
  const b=await request.json(),bankId=String(b.bank_account_id||''),date=safeText(b.transaction_date,10),reference=safeText(b.external_reference,100),description=safeText(b.description,500),direction=safeText(b.direction,10),amount=Number(b.amount);
  if(!/^[0-9a-f-]{36}$/i.test(bankId)||!isIsoDate(date)||!description||!['inflow','outflow'].includes(direction)||!Number.isFinite(amount)||amount<=0)return response({error:'Invalid bank transaction details.'},400,origin);
  const [bank]=await sql`SELECT id FROM public.finance_bank_accounts WHERE id=${bankId} AND is_active=true`;
  if(!bank)return response({error:'Active bank account not found.'},404,origin);
  if(reference){const [duplicate]=await sql`SELECT id FROM public.finance_bank_transactions WHERE bank_account_id=${bankId} AND external_reference=${reference} LIMIT 1`;if(duplicate)return response({error:'This bank statement reference already exists.'},409,origin);}
  const [row]=await sql`INSERT INTO public.finance_bank_transactions(bank_account_id,transaction_date,external_reference,description,direction,amount,created_by) VALUES(${bankId},${date},${reference||null},${description},${direction},${amount},${email}) RETURNING *`;
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.bank_transaction.create',${JSON.stringify({bank_transaction_id:row.id,bank_account_id:bankId,direction,amount})}::jsonb)`;
  return response({transaction:row},201,origin);
 }
 const matchBank=path.match(/^\/admin\/finance\/bank-transactions\/([a-f0-9-]{36})\/match$/i);
 if(matchBank&&request.method==='POST'){
  const b=await request.json(),journalId=String(b.journal_id||'');
  if(!/^[0-9a-f-]{36}$/i.test(journalId))return response({error:'A valid journal ID is required.'},400,origin);
  try{
   const [row]=await sql`SELECT public.nyil_match_bank_transaction(${matchBank[1]}::uuid,${journalId}::uuid,${email}) AS id`;
   return response({matched:true,transaction_id:row.id},200,origin);
  }catch(error){
   const message=String(error?.message||'Could not match bank transaction.');
   const status=message.includes('not found')?404:message.includes('already matched')?409:message.includes('does not match')||message.includes('does not contain')||message.includes('do not match')||message.includes('inactive')?409:500;
   return response({error:status===500?'Could not match bank transaction.':message},status,origin);
  }
 }
 if(request.method==='GET'&&path==='/admin/finance/journals'){
  const rows=await sql`SELECT j.id,j.journal_number,j.company_code,j.reference,j.entry_date,j.currency,j.description,j.status,j.created_by,j.created_at,EXISTS(SELECT 1 FROM public.finance_journal_reversals rv WHERE rv.source_journal_id=j.id) AS is_reversed,COALESCE(json_agg(json_build_object('id',l.id,'account_id',a.id,'account_code',a.code,'account_name',a.name,'description',l.description,'debit',l.debit,'credit',l.credit)) FILTER(WHERE l.id IS NOT NULL),'[]'::json) AS lines FROM public.finance_journals j LEFT JOIN public.finance_journal_lines l ON l.journal_id=j.id LEFT JOIN public.finance_accounts a ON a.id=l.account_id GROUP BY j.id ORDER BY j.entry_date DESC,j.journal_number DESC LIMIT 250`;
  return response({journals:rows},200,origin);
 }
 if(request.method==='POST'&&path==='/admin/finance/journals'){
  const b=await request.json(), lines=Array.isArray(b.lines)?b.lines:[];
  if(lines.length<2||lines.length>50)return response({error:'A journal needs 2–50 lines.'},400,origin);
  let d=0,c=0;
  for(const l of lines){const x=Number(l.debit||0),y=Number(l.credit||0);if(!/^[0-9a-f-]{36}$/i.test(String(l.account_id||''))||!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||(x>0&&y>0)||(x===0&&y===0))return response({error:'Each line needs an account and either debit or credit.'},400,origin);d+=x;c+=y;}
  if(d<=0||Math.round(d*100)!==Math.round(c*100))return response({error:'Debits and credits must balance.'},400,origin);
  const payload={company_code:safeText(b.company_code||'MAIN',24).toUpperCase(),currency:safeText(b.currency||'USD',3).toUpperCase(),entry_date:safeText(b.entry_date,10),reference:safeText(b.reference,80),description:safeText(b.description,500),lines:lines.map(l=>({account_id:String(l.account_id),description:safeText(l.description,250),debit:Number(l.debit||0),credit:Number(l.credit||0)}))};
  if(!/^[A-Z0-9_-]{2,24}$/.test(payload.company_code)||!/^[A-Z]{3}$/.test(payload.currency)||!isIsoDate(payload.entry_date)||!payload.description)return response({error:'Invalid company, currency, date or description.'},400,origin);
  const [created]=await sql`SELECT public.nyil_create_finance_journal(${JSON.stringify(payload)}::jsonb,${email}) AS id`;
  return response({journal:{id:created.id},message:'Journal posted.'},201,origin);
 }



 if(request.method==='GET'&&path==='/admin/finance/expenses'){
  const rows=await sql`SELECT e.id,e.company_code,e.expense_date,e.vendor_name,e.description,e.currency,e.amount,e.receipt_reference,e.journal_id,j.journal_number,e.created_by,e.created_at,ca.code AS category_code,ca.name AS category_name,pa.code AS payment_code,pa.name AS payment_name FROM public.finance_expenses e JOIN public.finance_journals j ON j.id=e.journal_id JOIN public.finance_accounts ca ON ca.id=e.category_account_id JOIN public.finance_accounts pa ON pa.id=e.payment_account_id ORDER BY e.expense_date DESC,e.created_at DESC LIMIT 500`;
  return response({expenses:rows},200,origin);
 }
 if(request.method==='POST'&&path==='/admin/finance/expenses'){
  const b=await request.json(),company=safeText(b.company_code||'MAIN',24).toUpperCase(),date=safeText(b.expense_date,10),vendor=safeText(b.vendor_name,160),description=safeText(b.description,500),category=String(b.category_account_id||''),payment=String(b.payment_account_id||''),currency=safeText(b.currency||'USD',3).toUpperCase(),amount=Number(b.amount),receipt=safeText(b.receipt_reference,300);
  if(!/^[A-Z0-9_-]{2,24}$/.test(company)||!isIsoDate(date)||!description||!/^[0-9a-f-]{36}$/i.test(category)||!/^[0-9a-f-]{36}$/i.test(payment)||!/^[A-Z]{3}$/.test(currency)||!Number.isFinite(amount)||amount<=0)return response({error:'Invalid expense details.'},400,origin);
  const payload={company_code:company,expense_date:date,vendor_name:vendor,description,category_account_id:category,payment_account_id:payment,currency,amount,receipt_reference:receipt};
  const [created]=await sql`SELECT public.nyil_create_finance_expense(${JSON.stringify(payload)}::jsonb,${email}) AS id`;
  const [row]=await sql`SELECT * FROM public.finance_expenses WHERE id=${created.id}`;
  return response({expense:row},201,origin);
 }
 if(request.method==='GET'&&path==='/admin/finance/tax-codes'){
  const rows=await sql`SELECT t.id,t.company_code,t.tax_code,t.name,t.jurisdiction,t.direction,t.rate_percent,t.tax_account_id,a.code AS account_code,a.name AS account_name,t.is_active FROM public.finance_tax_codes t JOIN public.finance_accounts a ON a.id=t.tax_account_id ORDER BY t.company_code,t.direction,t.tax_code`;
  return response({tax_codes:rows},200,origin);
 }
 if(request.method==='POST'&&path==='/admin/finance/tax-codes'){
  const b=await request.json(),company=safeText(b.company_code||'MAIN',24).toUpperCase(),code=safeText(b.tax_code,32).toUpperCase(),name=safeText(b.name,120),jurisdiction=safeText(b.jurisdiction,120),direction=safeText(b.direction,16),account=String(b.tax_account_id||''),rate=Number(b.rate_percent);
  if(!/^[A-Z0-9_-]{2,24}$/.test(company)||!code||!name||!['receivable','payable'].includes(direction)||!/^[0-9a-f-]{36}$/i.test(account)||!Number.isFinite(rate)||rate<0||rate>100)return response({error:'Invalid tax code details.'},400,origin);
  const [row]=await sql`INSERT INTO public.finance_tax_codes(company_code,tax_code,name,jurisdiction,direction,rate_percent,tax_account_id,created_by) VALUES(${company},${code},${name},${jurisdiction},${direction},${rate},${account},${email}) RETURNING *`;
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.tax_code.create',${JSON.stringify({tax_code_id:row.id,company_code:company,direction,rate_percent:rate})}::jsonb)`;
  return response({tax_code:row},201,origin);
 }
 if(request.method==='GET'&&path==='/admin/finance/invoices'){
  const rows=await sql`SELECT i.id,i.company_code,i.direction,i.invoice_number,i.contact_name,i.issue_date,i.due_date,i.currency,i.subtotal,i.tax_code_id,i.tax_rate,i.tax_amount,i.total_amount,i.paid_amount,i.total_amount-i.paid_amount AS outstanding,i.status,CASE WHEN i.status IN ('issued','partially_paid') AND i.due_date<CURRENT_DATE THEN 'overdue' ELSE i.status END AS display_status,i.journal_id,j.journal_number,i.created_by,i.created_at FROM public.finance_invoices i JOIN public.finance_journals j ON j.id=i.journal_id ORDER BY i.issue_date DESC,i.created_at DESC LIMIT 500`;
  return response({invoices:rows},200,origin);
 }
 if(request.method==='POST'&&path==='/admin/finance/invoices'){
  const b=await request.json(),company=safeText(b.company_code||'MAIN',24).toUpperCase(),direction=safeText(b.direction,16),number=safeText(b.invoice_number,80),contact=safeText(b.contact_name,160),issue=safeText(b.issue_date,10),due=safeText(b.due_date,10),currency=safeText(b.currency||'USD',3).toUpperCase(),taxCode=String(b.tax_code_id||''),lines=Array.isArray(b.lines)?b.lines:[];
  if(!/^[A-Z0-9_-]{2,24}$/.test(company)||!['receivable','payable'].includes(direction)||!number||!contact||!isIsoDate(issue)||!isIsoDate(due)||due<issue||!/^[A-Z]{3}$/.test(currency)||(taxCode&&!/^[0-9a-f-]{36}$/i.test(taxCode))||!lines.length||lines.length>100)return response({error:'Invalid invoice details.'},400,origin);
  for(const line of lines){if(!/^[0-9a-f-]{36}$/i.test(String(line.account_id||''))||!String(line.description||'').trim()||!Number.isFinite(Number(line.quantity||1))||Number(line.quantity||1)<=0||!Number.isFinite(Number(line.unit_price))||Number(line.unit_price)<=0)return response({error:'Invalid invoice line.'},400,origin);}
  const payload={company_code:company,direction,invoice_number:number,contact_name:contact,issue_date:issue,due_date:due,currency,tax_code_id:taxCode||null,lines};
  const [created]=await sql`SELECT public.nyil_create_finance_invoice(${JSON.stringify(payload)}::jsonb,${email}) AS id`;
  const [row]=await sql`SELECT * FROM public.finance_invoices WHERE id=${created.id}`;
  return response({invoice:row},201,origin);
 }
 if(request.method==='GET'&&path==='/admin/finance/invoice-payments'){
  const rows=await sql`SELECT p.id,p.invoice_id,p.payment_date,p.amount,p.amount-COALESCE(r.refunded,0) AS refundable,p.payment_account_id,p.journal_id,j.journal_number,i.invoice_number,i.direction,i.contact_name,i.currency,p.created_by,p.created_at FROM public.finance_invoice_payments p JOIN public.finance_invoices i ON i.id=p.invoice_id JOIN public.finance_journals j ON j.id=p.journal_id LEFT JOIN (SELECT invoice_payment_id,sum(amount) AS refunded FROM public.finance_invoice_refunds GROUP BY invoice_payment_id) r ON r.invoice_payment_id=p.id ORDER BY p.payment_date DESC,p.created_at DESC LIMIT 500`;
  return response({payments:rows},200,origin);
 }
 if(request.method==='GET'&&path==='/admin/finance/invoice-refunds'){
  const rows=await sql`SELECT r.id,r.invoice_payment_id,r.invoice_id,r.refund_date,r.amount,r.refund_account_id,r.journal_id,j.journal_number,i.invoice_number,i.direction,i.contact_name,i.currency,r.created_by,r.created_at FROM public.finance_invoice_refunds r JOIN public.finance_invoices i ON i.id=r.invoice_id JOIN public.finance_journals j ON j.id=r.journal_id ORDER BY r.refund_date DESC,r.created_at DESC LIMIT 500`;
  return response({refunds:rows},200,origin);
 }
 const refundParts=path.split('/');
 const invoiceRefund=refundParts.length===6&&refundParts[1]==='admin'&&refundParts[2]==='finance'&&refundParts[3]==='invoice-payments'&&/^[a-f0-9-]{36}$/i.test(refundParts[4])&&refundParts[5]==='refunds'?[path,refundParts[4]]:null;
 if(invoiceRefund&&request.method==='POST'){
  const b=await request.json(),amount=Number(b.amount),account=String(b.refund_account_id||''),date=safeText(b.refund_date,10);
  if(!Number.isFinite(amount)||amount<=0||!/^[0-9a-f-]{36}$/i.test(account)||!isIsoDate(date))return response({error:'Invalid invoice refund details.'},400,origin);
  try{
   const [created]=await sql`SELECT public.nyil_record_finance_invoice_refund(${invoiceRefund[1]}::uuid,${amount},${account}::uuid,${date}::date,${email}) AS id`;
   return response({refund:{id:created.id},message:'Refund posted and allocated.'},201,origin);
  }catch(error){
   const message=String(error?.message||'Could not post invoice refund.');
   const status=message.includes('not found')?404:message.includes('exceeds')||message.includes('must be an active')||message.includes('currency does not match')?409:500;
   return response({error:status===500?'Could not post invoice refund.':message},status,origin);
  }
 }
 const invoicePayment=path.match(/^\/admin\/finance\/invoices\/([a-f0-9-]{36})\/payments$/i);
 if(invoicePayment&&request.method==='POST'){
  const b=await request.json(),amount=Number(b.amount),account=String(b.payment_account_id||''),date=safeText(b.payment_date,10);
  if(!Number.isFinite(amount)||amount<=0||!/^[0-9a-f-]{36}$/i.test(account)||!isIsoDate(date))return response({error:'Invalid invoice payment details.'},400,origin);
  try{
   const [created]=await sql`SELECT public.nyil_record_finance_invoice_payment(${invoicePayment[1]}::uuid,${amount},${account}::uuid,${date}::date,${email}) AS id`;
   return response({payment:{id:created.id},message:'Payment posted and allocated.'},201,origin);
  }catch(error){
   const message=String(error?.message||'Could not post invoice payment.');
   const status=message.includes('Invoice not found')?404:message.includes('exceeds outstanding')||message.includes('already settled')||message.includes('must be an active')||message.includes('currency does not match')?409:500;
   return response({error:status===500?'Could not post invoice payment.':message},status,origin);
  }
 }
 if(request.method==='GET'&&path==='/admin/finance/fiscal-periods'){
  const rows=await sql`SELECT id,company_code,period_name,start_date,end_date,status,created_by,created_at,closed_by,closed_at FROM public.finance_fiscal_periods ORDER BY start_date DESC,company_code`;
  return response({periods:rows},200,origin);
 }
 if(request.method==='POST'&&path==='/admin/finance/fiscal-periods'){
  const b=await request.json(),company=safeText(b.company_code||'MAIN',24).toUpperCase(),name=safeText(b.period_name,80),start=safeText(b.start_date,10),end=safeText(b.end_date,10);
  if(!/^[A-Z0-9_-]{2,24}$/.test(company)||!name||!isIsoDate(start)||!isIsoDate(end)||end<start)return response({error:'Invalid fiscal period details.'},400,origin);
  const [row]=await sql`INSERT INTO public.finance_fiscal_periods(company_code,period_name,start_date,end_date,created_by) VALUES(${company},${name},${start},${end},${email}) RETURNING *`;
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.period.create',${JSON.stringify({period_id:row.id,company_code:company,period_name:name})}::jsonb)`;
  return response({period:row},201,origin);
 }
 const closePeriod=path.match(/^\/admin\/finance\/fiscal-periods\/([a-f0-9-]{36})\/close$/i);
 if(closePeriod&&request.method==='POST'){
  const [period]=await sql`SELECT id,company_code,start_date,end_date FROM public.finance_fiscal_periods WHERE id=${closePeriod[1]} AND status='open'`;
  if(!period)return response({error:'Open fiscal period not found.'},404,origin);
  const [pending]=await sql`SELECT count(*)::int AS count FROM public.finance_bank_transactions t JOIN public.finance_bank_accounts b ON b.id=t.bank_account_id WHERE b.company_code=${period.company_code} AND t.transaction_date BETWEEN ${period.start_date} AND ${period.end_date} AND t.status='unmatched'`;
  if(Number(pending.count)>0)return response({error:'Reconcile all bank statement transactions before closing this period.'},409,origin);
  const [drafts]=await sql`SELECT count(*)::int AS count FROM public.finance_budgets WHERE fiscal_period_id=${period.id} AND status='draft'`;
  if(Number(drafts.count)>0)return response({error:'Approve or remove draft budgets before closing this period.'},409,origin);
  const [row]=await sql`UPDATE public.finance_fiscal_periods SET status='closed',closed_by=${email},closed_at=now() WHERE id=${closePeriod[1]} AND status='open' RETURNING *`;
  if(!row)return response({error:'Open fiscal period not found.'},404,origin);
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.period.close',${JSON.stringify({period_id:row.id,company_code:row.company_code})}::jsonb)`;
  return response({period:row},200,origin);
 }
 if(request.method==='GET'&&path==='/admin/finance/exchange-rates'){
  const rows=await sql`SELECT id,from_currency,to_currency,effective_date,rate,created_by,created_at FROM public.finance_exchange_rates ORDER BY effective_date DESC,from_currency,to_currency LIMIT 500`;
  return response({exchange_rates:rows},200,origin);
 }
 if(request.method==='POST'&&path==='/admin/finance/exchange-rates'){
  const b=await request.json(),from=safeText(b.from_currency,3).toUpperCase(),to=safeText(b.to_currency,3).toUpperCase(),date=safeText(b.effective_date,10),rate=Number(b.rate);
  if(!/^[A-Z]{3}$/.test(from)||!/^[A-Z]{3}$/.test(to)||from===to||!isIsoDate(date)||!Number.isFinite(rate)||rate<=0)return response({error:'Invalid exchange rate details.'},400,origin);
  const [row]=await sql`INSERT INTO public.finance_exchange_rates(from_currency,to_currency,effective_date,rate,created_by) VALUES(${from},${to},${date},${rate},${email}) RETURNING *`;
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.exchange_rate.create',${JSON.stringify({rate_id:row.id,from,to,date,rate})}::jsonb)`;
  return response({exchange_rate:row},201,origin);
 }
 if(request.method==='GET'&&path==='/admin/finance/budgets'){
  const rows=await sql`SELECT b.id,b.company_code,b.currency,b.budget_amount,b.notes,b.status,b.created_by,b.created_at,b.approved_by,b.approved_at,p.id AS fiscal_period_id,p.period_name,p.start_date,p.end_date,a.id AS account_id,a.code,a.name,a.account_type,COALESCE(sum(l.debit-l.credit) FILTER (WHERE j.status='posted'),0) AS actual_net FROM public.finance_budgets b JOIN public.finance_fiscal_periods p ON p.id=b.fiscal_period_id JOIN public.finance_accounts a ON a.id=b.account_id LEFT JOIN public.finance_journals j ON j.company_code=b.company_code AND j.currency=b.currency AND j.entry_date BETWEEN p.start_date AND p.end_date LEFT JOIN public.finance_journal_lines l ON l.journal_id=j.id AND l.account_id=b.account_id GROUP BY b.id,p.id,a.id ORDER BY p.start_date DESC,a.code`;
  return response({budgets:rows},200,origin);
 }
 if(request.method==='POST'&&path==='/admin/finance/budgets'){
  const b=await request.json(),company=safeText(b.company_code||'MAIN',24).toUpperCase(),period=String(b.fiscal_period_id||''),account=String(b.account_id||''),currency=safeText(b.currency||'USD',3).toUpperCase(),amount=Number(b.budget_amount),notes=safeText(b.notes,1000);
  if(!/^[A-Z0-9_-]{2,24}$/.test(company)||!/^[0-9a-f-]{36}$/i.test(period)||!/^[0-9a-f-]{36}$/i.test(account)||!/^[A-Z]{3}$/.test(currency)||!Number.isFinite(amount)||amount<0)return response({error:'Invalid budget details.'},400,origin);
  const [row]=await sql`INSERT INTO public.finance_budgets(company_code,fiscal_period_id,account_id,currency,budget_amount,notes,created_by) VALUES(${company},${period},${account},${currency},${amount},${notes},${email}) RETURNING *`;
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.budget.create',${JSON.stringify({budget_id:row.id,company_code:company,account_id:account,amount,currency})}::jsonb)`;
  return response({budget:row},201,origin);
 }
 const approveBudget=path.match(/^\/admin\/finance\/budgets\/([a-f0-9-]{36})\/approve$/i);
 if(approveBudget&&request.method==='POST'){
  const [row]=await sql`UPDATE public.finance_budgets SET status='approved',approved_by=${email},approved_at=now() WHERE id=${approveBudget[1]} AND status='draft' RETURNING *`;
  if(!row)return response({error:'Draft budget not found.'},404,origin);
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.budget.approve',${JSON.stringify({budget_id:row.id,company_code:row.company_code})}::jsonb)`;
  return response({budget:row},200,origin);
 }

 if(request.method==='GET'&&path==='/admin/finance/reports/tax'){
  const from=safeText(url.searchParams.get('from')||new Date().toISOString().slice(0,4)+'-01-01',10),to=safeText(url.searchParams.get('to')||new Date().toISOString().slice(0,10),10),company=safeText(url.searchParams.get('company')||'',24).toUpperCase();
  if(!isIsoDate(from)||!isIsoDate(to)||to<from)return response({error:'Invalid tax reporting date range.'},400,origin);
  const rows=await sql`SELECT i.company_code,t.tax_code,t.name,t.jurisdiction,t.direction,i.currency,count(*) AS invoice_count,sum(i.subtotal) AS taxable_base,sum(i.tax_amount) AS tax_amount,sum(i.total_amount) AS gross_amount FROM public.finance_invoices i JOIN public.finance_tax_codes t ON t.id=i.tax_code_id WHERE i.status<>'cancelled' AND i.issue_date BETWEEN ${from}::date AND ${to}::date AND (${company}='' OR i.company_code=${company}) GROUP BY i.company_code,t.id,i.currency ORDER BY i.company_code,t.direction,t.tax_code,i.currency`;
  return response({period:{from,to,company:company||null},tax_summary:rows},200,origin);
 }
 if(request.method==='GET'&&path==='/admin/finance/reports/statements'){
  const from=safeText(url.searchParams.get('from')||new Date().toISOString().slice(0,4)+'-01-01',10),to=safeText(url.searchParams.get('to')||new Date().toISOString().slice(0,10),10);
  if(!isIsoDate(from)||!isIsoDate(to)||to<from)return response({error:'Invalid reporting date range.'},400,origin);
  const [trial,profit,position,cash,aging,earnings,companyRows,rateRows,cashFlow]=await Promise.all([
   sql`SELECT a.company_code,a.code,a.name,a.account_type,j.currency,COALESCE(sum(l.debit) FILTER (WHERE j.status='posted'),0) AS debits,COALESCE(sum(l.credit) FILTER (WHERE j.status='posted'),0) AS credits,COALESCE(sum(l.debit-l.credit) FILTER (WHERE j.status='posted'),0) AS net_debit FROM public.finance_accounts a LEFT JOIN public.finance_journal_lines l ON l.account_id=a.id LEFT JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted' AND j.entry_date BETWEEN ${from}::date AND ${to}::date GROUP BY a.id,j.currency ORDER BY a.company_code,a.code,j.currency`,
   sql`SELECT a.company_code,a.code,a.name,a.account_type,j.currency,CASE WHEN a.account_type='revenue' THEN COALESCE(sum(l.credit-l.debit),0) ELSE COALESCE(sum(l.debit-l.credit),0) END AS amount FROM public.finance_accounts a JOIN public.finance_journal_lines l ON l.account_id=a.id JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted' AND j.entry_date BETWEEN ${from}::date AND ${to}::date WHERE a.account_type IN ('revenue','expense') GROUP BY a.id,j.currency ORDER BY a.company_code,a.account_type,a.code,j.currency`,
   sql`SELECT a.company_code,a.code,a.name,a.account_type,j.currency,CASE WHEN a.account_type='asset' THEN COALESCE(sum(l.debit-l.credit) FILTER (WHERE j.status='posted'),0) ELSE COALESCE(sum(l.credit-l.debit) FILTER (WHERE j.status='posted'),0) END AS balance FROM public.finance_accounts a LEFT JOIN public.finance_journal_lines l ON l.account_id=a.id LEFT JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted' AND j.entry_date<=${to}::date WHERE a.account_type IN ('asset','liability','equity') GROUP BY a.id,j.currency ORDER BY a.company_code,a.account_type,a.code,j.currency`,
   sql`SELECT b.company_code,b.bank_name,b.account_name,b.currency,COALESCE(sum(l.debit) FILTER (WHERE j.status='posted'),0) AS inflows,COALESCE(sum(l.credit) FILTER (WHERE j.status='posted'),0) AS outflows,COALESCE(sum(l.debit-l.credit) FILTER (WHERE j.status='posted'),0) AS net_movement FROM public.finance_bank_accounts b LEFT JOIN public.finance_journal_lines l ON l.account_id=b.ledger_account_id LEFT JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted' AND j.entry_date BETWEEN ${from}::date AND ${to}::date GROUP BY b.id ORDER BY b.company_code,b.bank_name`,
   sql`SELECT company_code,direction,currency,CASE WHEN due_date>=CURRENT_DATE THEN 'current' WHEN CURRENT_DATE-due_date<=30 THEN '1-30 days' WHEN CURRENT_DATE-due_date<=60 THEN '31-60 days' WHEN CURRENT_DATE-due_date<=90 THEN '61-90 days' ELSE 'over 90 days' END AS aging_bucket,COALESCE(sum(total_amount-paid_amount),0) AS outstanding,count(*)::int AS invoice_count FROM public.finance_invoices WHERE status IN ('issued','partially_paid') AND total_amount>paid_amount GROUP BY company_code,direction,currency,aging_bucket ORDER BY company_code,direction,currency,aging_bucket`,
   sql`SELECT a.company_code,j.currency,COALESCE(sum(l.credit-l.debit),0) AS balance FROM public.finance_accounts a JOIN public.finance_journal_lines l ON l.account_id=a.id JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted' AND j.entry_date<=${to}::date WHERE a.account_type IN ('revenue','expense') GROUP BY a.company_code,j.currency`,
   sql`SELECT company_code,base_currency FROM public.finance_companies WHERE is_active=true`,
   sql`SELECT from_currency,to_currency,effective_date,rate FROM public.finance_exchange_rates WHERE effective_date<=${to}::date ORDER BY effective_date DESC`,
   sql`WITH cash_movements AS (
    SELECT j.id,j.company_code,j.currency,COALESCE(sum(l.debit-l.credit),0) AS net_movement
    FROM public.finance_bank_accounts b
    JOIN public.finance_journal_lines l ON l.account_id=b.ledger_account_id
    JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted' AND j.entry_date BETWEEN ${from}::date AND ${to}::date
    GROUP BY j.id,j.company_code,j.currency
   ), categories AS (
    SELECT j.id,j.company_code,j.currency,
     CASE WHEN bool_or(a.account_type IN ('revenue','expense') OR a.code IN ('1200','2000')) THEN 'operating'
          WHEN bool_or(a.account_type='asset') THEN 'investing'
          WHEN bool_or(a.account_type IN ('liability','equity')) THEN 'financing'
          ELSE 'unclassified' END AS activity
    FROM public.finance_journals j
    JOIN public.finance_journal_lines l ON l.journal_id=j.id
    JOIN public.finance_accounts a ON a.id=l.account_id
    WHERE j.status='posted' AND j.entry_date BETWEEN ${from}::date AND ${to}::date
      AND NOT EXISTS(SELECT 1 FROM public.finance_bank_accounts b WHERE b.ledger_account_id=a.id)
    GROUP BY j.id,j.company_code,j.currency
   )
   SELECT m.company_code,m.currency,c.activity,
    COALESCE(sum(GREATEST(m.net_movement,0)),0) AS inflows,
    COALESCE(sum(GREATEST(-m.net_movement,0)),0) AS outflows,
    COALESCE(sum(m.net_movement),0) AS net_change
   FROM cash_movements m JOIN categories c ON c.id=m.id
   WHERE c.activity<>'unclassified'
   GROUP BY m.company_code,m.currency,c.activity
   ORDER BY m.company_code,m.currency,c.activity`
  ]);
  for(const e of earnings)position.push({company_code:e.company_code,code:'CURRENT-EARNINGS',name:'Accumulated earnings',account_type:'equity',currency:e.currency,balance:e.balance});
  const baseCurrency=new Map(companyRows.map(c=>[c.company_code,c.base_currency]));
  const fxRate=(from,toCurrency)=>{
   if(!from||!toCurrency)return null;
   if(from===toCurrency)return 1;
   const direct=rateRows.find(r=>r.from_currency===from&&r.to_currency===toCurrency);
   if(direct)return Number(direct.rate);
   const inverse=rateRows.find(r=>r.from_currency===toCurrency&&r.to_currency===from);
   return inverse?1/Number(inverse.rate):null;
  };
  const convert=(rows,fields)=>rows.map(row=>{
   const base=baseCurrency.get(row.company_code)||row.currency;
   const rate=fxRate(row.currency,base);
   const next={...row,base_currency:base,fx_rate:rate};
   for(const [source,target] of fields)next[target]=rate===null||row[source]===null?null:Number(row[source]||0)*rate;
   return next;
  });
  return response({
   period:{from,to},
   trial_balance:convert(trial,[['debits','base_debits'],['credits','base_credits'],['net_debit','base_net_debit']]),
   profit_and_loss:convert(profit,[['amount','base_amount']]),
   balance_sheet:convert(position,[['balance','base_balance']]),
   cash_activity:convert(cash,[['inflows','base_inflows'],['outflows','base_outflows'],['net_movement','base_net_movement']]),
   cash_flow_statement:convert(cashFlow,[['inflows','base_inflows'],['outflows','base_outflows'],['net_change','base_net_change']]),
   receivables_payables_aging:convert(aging,[['outstanding','base_outstanding']])
  },200,origin);
 }
 if(request.method==='GET'&&path==='/admin/finance/reports'){
  const totals=await sql`SELECT currency,sum(l.debit) AS total_debits,sum(l.credit) AS total_credits,count(DISTINCT j.id) AS posted_journals FROM public.finance_journals j JOIN public.finance_journal_lines l ON l.journal_id=j.id WHERE j.status='posted' GROUP BY currency ORDER BY currency`;
  const accounts=await sql`SELECT a.id,a.company_code,a.code,a.name,a.account_type,a.is_active,j.currency,COALESCE(sum(l.debit) FILTER (WHERE j.status='posted'),0) AS debits,COALESCE(sum(l.credit) FILTER (WHERE j.status='posted'),0) AS credits FROM public.finance_accounts a LEFT JOIN public.finance_journal_lines l ON l.account_id=a.id LEFT JOIN public.finance_journals j ON j.id=l.journal_id GROUP BY a.id,j.currency ORDER BY a.company_code,a.code`;
  return response({totals,accounts},200,origin);
 }
 return response({error:'Finance endpoint not found.'},404,origin);
}
,'i'));
 if(invoiceRefund&&request.method==='POST'){
  const b=await request.json(),amount=Number(b.amount),account=String(b.refund_account_id||''),date=safeText(b.refund_date,10);
  if(!Number.isFinite(amount)||amount<=0||!/^[0-9a-f-]{36}$/i.test(account)||!isIsoDate(date))return response({error:'Invalid invoice refund details.'},400,origin);
  try{
   const [created]=await sql`SELECT public.nyil_record_finance_invoice_refund(${invoiceRefund[1]}::uuid,${amount},${account}::uuid,${date}::date,${email}) AS id`;
   return response({refund:{id:created.id},message:'Refund posted and allocated.'},201,origin);
  }catch(error){
   const message=String(error?.message||'Could not post invoice refund.');
   const status=message.includes('not found')?404:message.includes('exceeds')||message.includes('must be an active')||message.includes('currency does not match')?409:500;
   return response({error:status===500?'Could not post invoice refund.':message},status,origin);
  }
 }
 const invoicePayment=path.match(/^\/admin\/finance\/invoices\/([a-f0-9-]{36})\/payments$/i);
 if(invoicePayment&&request.method==='POST'){
  const b=await request.json(),amount=Number(b.amount),account=String(b.payment_account_id||''),date=safeText(b.payment_date,10);
  if(!Number.isFinite(amount)||amount<=0||!/^[0-9a-f-]{36}$/i.test(account)||!isIsoDate(date))return response({error:'Invalid invoice payment details.'},400,origin);
  try{
   const [created]=await sql`SELECT public.nyil_record_finance_invoice_payment(${invoicePayment[1]}::uuid,${amount},${account}::uuid,${date}::date,${email}) AS id`;
   return response({payment:{id:created.id},message:'Payment posted and allocated.'},201,origin);
  }catch(error){
   const message=String(error?.message||'Could not post invoice payment.');
   const status=message.includes('Invoice not found')?404:message.includes('exceeds outstanding')||message.includes('already settled')||message.includes('must be an active')||message.includes('currency does not match')?409:500;
   return response({error:status===500?'Could not post invoice payment.':message},status,origin);
  }
 }
 if(request.method==='GET'&&path==='/admin/finance/fiscal-periods'){
  const rows=await sql`SELECT id,company_code,period_name,start_date,end_date,status,created_by,created_at,closed_by,closed_at FROM public.finance_fiscal_periods ORDER BY start_date DESC,company_code`;
  return response({periods:rows},200,origin);
 }
 if(request.method==='POST'&&path==='/admin/finance/fiscal-periods'){
  const b=await request.json(),company=safeText(b.company_code||'MAIN',24).toUpperCase(),name=safeText(b.period_name,80),start=safeText(b.start_date,10),end=safeText(b.end_date,10);
  if(!/^[A-Z0-9_-]{2,24}$/.test(company)||!name||!isIsoDate(start)||!isIsoDate(end)||end<start)return response({error:'Invalid fiscal period details.'},400,origin);
  const [row]=await sql`INSERT INTO public.finance_fiscal_periods(company_code,period_name,start_date,end_date,created_by) VALUES(${company},${name},${start},${end},${email}) RETURNING *`;
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.period.create',${JSON.stringify({period_id:row.id,company_code:company,period_name:name})}::jsonb)`;
  return response({period:row},201,origin);
 }
 const closePeriod=path.match(/^\/admin\/finance\/fiscal-periods\/([a-f0-9-]{36})\/close$/i);
 if(closePeriod&&request.method==='POST'){
  const [period]=await sql`SELECT id,company_code,start_date,end_date FROM public.finance_fiscal_periods WHERE id=${closePeriod[1]} AND status='open'`;
  if(!period)return response({error:'Open fiscal period not found.'},404,origin);
  const [pending]=await sql`SELECT count(*)::int AS count FROM public.finance_bank_transactions t JOIN public.finance_bank_accounts b ON b.id=t.bank_account_id WHERE b.company_code=${period.company_code} AND t.transaction_date BETWEEN ${period.start_date} AND ${period.end_date} AND t.status='unmatched'`;
  if(Number(pending.count)>0)return response({error:'Reconcile all bank statement transactions before closing this period.'},409,origin);
  const [drafts]=await sql`SELECT count(*)::int AS count FROM public.finance_budgets WHERE fiscal_period_id=${period.id} AND status='draft'`;
  if(Number(drafts.count)>0)return response({error:'Approve or remove draft budgets before closing this period.'},409,origin);
  const [row]=await sql`UPDATE public.finance_fiscal_periods SET status='closed',closed_by=${email},closed_at=now() WHERE id=${closePeriod[1]} AND status='open' RETURNING *`;
  if(!row)return response({error:'Open fiscal period not found.'},404,origin);
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.period.close',${JSON.stringify({period_id:row.id,company_code:row.company_code})}::jsonb)`;
  return response({period:row},200,origin);
 }
 if(request.method==='GET'&&path==='/admin/finance/exchange-rates'){
  const rows=await sql`SELECT id,from_currency,to_currency,effective_date,rate,created_by,created_at FROM public.finance_exchange_rates ORDER BY effective_date DESC,from_currency,to_currency LIMIT 500`;
  return response({exchange_rates:rows},200,origin);
 }
 if(request.method==='POST'&&path==='/admin/finance/exchange-rates'){
  const b=await request.json(),from=safeText(b.from_currency,3).toUpperCase(),to=safeText(b.to_currency,3).toUpperCase(),date=safeText(b.effective_date,10),rate=Number(b.rate);
  if(!/^[A-Z]{3}$/.test(from)||!/^[A-Z]{3}$/.test(to)||from===to||!isIsoDate(date)||!Number.isFinite(rate)||rate<=0)return response({error:'Invalid exchange rate details.'},400,origin);
  const [row]=await sql`INSERT INTO public.finance_exchange_rates(from_currency,to_currency,effective_date,rate,created_by) VALUES(${from},${to},${date},${rate},${email}) RETURNING *`;
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.exchange_rate.create',${JSON.stringify({rate_id:row.id,from,to,date,rate})}::jsonb)`;
  return response({exchange_rate:row},201,origin);
 }
 if(request.method==='GET'&&path==='/admin/finance/budgets'){
  const rows=await sql`SELECT b.id,b.company_code,b.currency,b.budget_amount,b.notes,b.status,b.created_by,b.created_at,b.approved_by,b.approved_at,p.id AS fiscal_period_id,p.period_name,p.start_date,p.end_date,a.id AS account_id,a.code,a.name,a.account_type,COALESCE(sum(l.debit-l.credit) FILTER (WHERE j.status='posted'),0) AS actual_net FROM public.finance_budgets b JOIN public.finance_fiscal_periods p ON p.id=b.fiscal_period_id JOIN public.finance_accounts a ON a.id=b.account_id LEFT JOIN public.finance_journals j ON j.company_code=b.company_code AND j.currency=b.currency AND j.entry_date BETWEEN p.start_date AND p.end_date LEFT JOIN public.finance_journal_lines l ON l.journal_id=j.id AND l.account_id=b.account_id GROUP BY b.id,p.id,a.id ORDER BY p.start_date DESC,a.code`;
  return response({budgets:rows},200,origin);
 }
 if(request.method==='POST'&&path==='/admin/finance/budgets'){
  const b=await request.json(),company=safeText(b.company_code||'MAIN',24).toUpperCase(),period=String(b.fiscal_period_id||''),account=String(b.account_id||''),currency=safeText(b.currency||'USD',3).toUpperCase(),amount=Number(b.budget_amount),notes=safeText(b.notes,1000);
  if(!/^[A-Z0-9_-]{2,24}$/.test(company)||!/^[0-9a-f-]{36}$/i.test(period)||!/^[0-9a-f-]{36}$/i.test(account)||!/^[A-Z]{3}$/.test(currency)||!Number.isFinite(amount)||amount<0)return response({error:'Invalid budget details.'},400,origin);
  const [row]=await sql`INSERT INTO public.finance_budgets(company_code,fiscal_period_id,account_id,currency,budget_amount,notes,created_by) VALUES(${company},${period},${account},${currency},${amount},${notes},${email}) RETURNING *`;
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.budget.create',${JSON.stringify({budget_id:row.id,company_code:company,account_id:account,amount,currency})}::jsonb)`;
  return response({budget:row},201,origin);
 }
 const approveBudget=path.match(/^\/admin\/finance\/budgets\/([a-f0-9-]{36})\/approve$/i);
 if(approveBudget&&request.method==='POST'){
  const [row]=await sql`UPDATE public.finance_budgets SET status='approved',approved_by=${email},approved_at=now() WHERE id=${approveBudget[1]} AND status='draft' RETURNING *`;
  if(!row)return response({error:'Draft budget not found.'},404,origin);
  await sql`INSERT INTO public.admin_audit_log(admin_email,action,details) VALUES(${email},'finance.budget.approve',${JSON.stringify({budget_id:row.id,company_code:row.company_code})}::jsonb)`;
  return response({budget:row},200,origin);
 }

 if(request.method==='GET'&&path==='/admin/finance/reports/tax'){
  const from=safeText(url.searchParams.get('from')||new Date().toISOString().slice(0,4)+'-01-01',10),to=safeText(url.searchParams.get('to')||new Date().toISOString().slice(0,10),10),company=safeText(url.searchParams.get('company')||'',24).toUpperCase();
  if(!isIsoDate(from)||!isIsoDate(to)||to<from)return response({error:'Invalid tax reporting date range.'},400,origin);
  const rows=await sql`SELECT i.company_code,t.tax_code,t.name,t.jurisdiction,t.direction,i.currency,count(*) AS invoice_count,sum(i.subtotal) AS taxable_base,sum(i.tax_amount) AS tax_amount,sum(i.total_amount) AS gross_amount FROM public.finance_invoices i JOIN public.finance_tax_codes t ON t.id=i.tax_code_id WHERE i.status<>'cancelled' AND i.issue_date BETWEEN ${from}::date AND ${to}::date AND (${company}='' OR i.company_code=${company}) GROUP BY i.company_code,t.id,i.currency ORDER BY i.company_code,t.direction,t.tax_code,i.currency`;
  return response({period:{from,to,company:company||null},tax_summary:rows},200,origin);
 }
 if(request.method==='GET'&&path==='/admin/finance/reports/statements'){
  const from=safeText(url.searchParams.get('from')||new Date().toISOString().slice(0,4)+'-01-01',10),to=safeText(url.searchParams.get('to')||new Date().toISOString().slice(0,10),10);
  if(!isIsoDate(from)||!isIsoDate(to)||to<from)return response({error:'Invalid reporting date range.'},400,origin);
  const [trial,profit,position,cash,aging,earnings,companyRows,rateRows,cashFlow]=await Promise.all([
   sql`SELECT a.company_code,a.code,a.name,a.account_type,j.currency,COALESCE(sum(l.debit) FILTER (WHERE j.status='posted'),0) AS debits,COALESCE(sum(l.credit) FILTER (WHERE j.status='posted'),0) AS credits,COALESCE(sum(l.debit-l.credit) FILTER (WHERE j.status='posted'),0) AS net_debit FROM public.finance_accounts a LEFT JOIN public.finance_journal_lines l ON l.account_id=a.id LEFT JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted' AND j.entry_date BETWEEN ${from}::date AND ${to}::date GROUP BY a.id,j.currency ORDER BY a.company_code,a.code,j.currency`,
   sql`SELECT a.company_code,a.code,a.name,a.account_type,j.currency,CASE WHEN a.account_type='revenue' THEN COALESCE(sum(l.credit-l.debit),0) ELSE COALESCE(sum(l.debit-l.credit),0) END AS amount FROM public.finance_accounts a JOIN public.finance_journal_lines l ON l.account_id=a.id JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted' AND j.entry_date BETWEEN ${from}::date AND ${to}::date WHERE a.account_type IN ('revenue','expense') GROUP BY a.id,j.currency ORDER BY a.company_code,a.account_type,a.code,j.currency`,
   sql`SELECT a.company_code,a.code,a.name,a.account_type,j.currency,CASE WHEN a.account_type='asset' THEN COALESCE(sum(l.debit-l.credit) FILTER (WHERE j.status='posted'),0) ELSE COALESCE(sum(l.credit-l.debit) FILTER (WHERE j.status='posted'),0) END AS balance FROM public.finance_accounts a LEFT JOIN public.finance_journal_lines l ON l.account_id=a.id LEFT JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted' AND j.entry_date<=${to}::date WHERE a.account_type IN ('asset','liability','equity') GROUP BY a.id,j.currency ORDER BY a.company_code,a.account_type,a.code,j.currency`,
   sql`SELECT b.company_code,b.bank_name,b.account_name,b.currency,COALESCE(sum(l.debit) FILTER (WHERE j.status='posted'),0) AS inflows,COALESCE(sum(l.credit) FILTER (WHERE j.status='posted'),0) AS outflows,COALESCE(sum(l.debit-l.credit) FILTER (WHERE j.status='posted'),0) AS net_movement FROM public.finance_bank_accounts b LEFT JOIN public.finance_journal_lines l ON l.account_id=b.ledger_account_id LEFT JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted' AND j.entry_date BETWEEN ${from}::date AND ${to}::date GROUP BY b.id ORDER BY b.company_code,b.bank_name`,
   sql`SELECT company_code,direction,currency,CASE WHEN due_date>=CURRENT_DATE THEN 'current' WHEN CURRENT_DATE-due_date<=30 THEN '1-30 days' WHEN CURRENT_DATE-due_date<=60 THEN '31-60 days' WHEN CURRENT_DATE-due_date<=90 THEN '61-90 days' ELSE 'over 90 days' END AS aging_bucket,COALESCE(sum(total_amount-paid_amount),0) AS outstanding,count(*)::int AS invoice_count FROM public.finance_invoices WHERE status IN ('issued','partially_paid') AND total_amount>paid_amount GROUP BY company_code,direction,currency,aging_bucket ORDER BY company_code,direction,currency,aging_bucket`,
   sql`SELECT a.company_code,j.currency,COALESCE(sum(l.credit-l.debit),0) AS balance FROM public.finance_accounts a JOIN public.finance_journal_lines l ON l.account_id=a.id JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted' AND j.entry_date<=${to}::date WHERE a.account_type IN ('revenue','expense') GROUP BY a.company_code,j.currency`,
   sql`SELECT company_code,base_currency FROM public.finance_companies WHERE is_active=true`,
   sql`SELECT from_currency,to_currency,effective_date,rate FROM public.finance_exchange_rates WHERE effective_date<=${to}::date ORDER BY effective_date DESC`,
   sql`WITH cash_movements AS (
    SELECT j.id,j.company_code,j.currency,COALESCE(sum(l.debit-l.credit),0) AS net_movement
    FROM public.finance_bank_accounts b
    JOIN public.finance_journal_lines l ON l.account_id=b.ledger_account_id
    JOIN public.finance_journals j ON j.id=l.journal_id AND j.status='posted' AND j.entry_date BETWEEN ${from}::date AND ${to}::date
    GROUP BY j.id,j.company_code,j.currency
   ), categories AS (
    SELECT j.id,j.company_code,j.currency,
     CASE WHEN bool_or(a.account_type IN ('revenue','expense') OR a.code IN ('1200','2000')) THEN 'operating'
          WHEN bool_or(a.account_type='asset') THEN 'investing'
          WHEN bool_or(a.account_type IN ('liability','equity')) THEN 'financing'
          ELSE 'unclassified' END AS activity
    FROM public.finance_journals j
    JOIN public.finance_journal_lines l ON l.journal_id=j.id
    JOIN public.finance_accounts a ON a.id=l.account_id
    WHERE j.status='posted' AND j.entry_date BETWEEN ${from}::date AND ${to}::date
      AND NOT EXISTS(SELECT 1 FROM public.finance_bank_accounts b WHERE b.ledger_account_id=a.id)
    GROUP BY j.id,j.company_code,j.currency
   )
   SELECT m.company_code,m.currency,c.activity,
    COALESCE(sum(GREATEST(m.net_movement,0)),0) AS inflows,
    COALESCE(sum(GREATEST(-m.net_movement,0)),0) AS outflows,
    COALESCE(sum(m.net_movement),0) AS net_change
   FROM cash_movements m JOIN categories c ON c.id=m.id
   WHERE c.activity<>'unclassified'
   GROUP BY m.company_code,m.currency,c.activity
   ORDER BY m.company_code,m.currency,c.activity`
  ]);
  for(const e of earnings)position.push({company_code:e.company_code,code:'CURRENT-EARNINGS',name:'Accumulated earnings',account_type:'equity',currency:e.currency,balance:e.balance});
  const baseCurrency=new Map(companyRows.map(c=>[c.company_code,c.base_currency]));
  const fxRate=(from,toCurrency)=>{
   if(!from||!toCurrency)return null;
   if(from===toCurrency)return 1;
   const direct=rateRows.find(r=>r.from_currency===from&&r.to_currency===toCurrency);
   if(direct)return Number(direct.rate);
   const inverse=rateRows.find(r=>r.from_currency===toCurrency&&r.to_currency===from);
   return inverse?1/Number(inverse.rate):null;
  };
  const convert=(rows,fields)=>rows.map(row=>{
   const base=baseCurrency.get(row.company_code)||row.currency;
   const rate=fxRate(row.currency,base);
   const next={...row,base_currency:base,fx_rate:rate};
   for(const [source,target] of fields)next[target]=rate===null||row[source]===null?null:Number(row[source]||0)*rate;
   return next;
  });
  return response({
   period:{from,to},
   trial_balance:convert(trial,[['debits','base_debits'],['credits','base_credits'],['net_debit','base_net_debit']]),
   profit_and_loss:convert(profit,[['amount','base_amount']]),
   balance_sheet:convert(position,[['balance','base_balance']]),
   cash_activity:convert(cash,[['inflows','base_inflows'],['outflows','base_outflows'],['net_movement','base_net_movement']]),
   cash_flow_statement:convert(cashFlow,[['inflows','base_inflows'],['outflows','base_outflows'],['net_change','base_net_change']]),
   receivables_payables_aging:convert(aging,[['outstanding','base_outstanding']])
  },200,origin);
 }
 if(request.method==='GET'&&path==='/admin/finance/reports'){
  const totals=await sql`SELECT currency,sum(l.debit) AS total_debits,sum(l.credit) AS total_credits,count(DISTINCT j.id) AS posted_journals FROM public.finance_journals j JOIN public.finance_journal_lines l ON l.journal_id=j.id WHERE j.status='posted' GROUP BY currency ORDER BY currency`;
  const accounts=await sql`SELECT a.id,a.company_code,a.code,a.name,a.account_type,a.is_active,j.currency,COALESCE(sum(l.debit) FILTER (WHERE j.status='posted'),0) AS debits,COALESCE(sum(l.credit) FILTER (WHERE j.status='posted'),0) AS credits FROM public.finance_accounts a LEFT JOIN public.finance_journal_lines l ON l.account_id=a.id LEFT JOIN public.finance_journals j ON j.id=l.journal_id GROUP BY a.id,j.currency ORDER BY a.company_code,a.code`;
  return response({totals,accounts},200,origin);
 }
 return response({error:'Finance endpoint not found.'},404,origin);
}
