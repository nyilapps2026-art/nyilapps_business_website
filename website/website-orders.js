(() => {
  const form=document.getElementById('websiteOrderForm');
  if(!form)return;
  const steps=[...form.querySelectorAll('.webdev-step')];
  const indicators=[...document.querySelectorAll('[data-step-indicator]')];
  const back=document.getElementById('webdevBack'),next=document.getElementById('webdevNext'),submit=document.getElementById('webdevSubmit');
  const count=document.getElementById('webdevStepCount'),review=document.getElementById('webdevReview'),status=document.getElementById('webdevStatus');
  let current=1;
  const tx=key=>window.NYILOrderText?.(key)||key;
  const selected=name=>[...form.querySelectorAll('[name="'+name+'"]:checked')].map(x=>x.value);
  const val=name=>String(new FormData(form).get(name)||'').trim();
  const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function render(){steps.forEach((s,i)=>s.classList.toggle('active',i===current-1));indicators.forEach((s,i)=>{s.classList.toggle('active',i===current-1);s.classList.toggle('done',i<current-1)});back.disabled=current===1;next.hidden=current===7;submit.hidden=current!==7;count.textContent=tx('Step')+' '+current+' '+tx('of')+' 7';if(current===7)buildReview();}
  const validation=document.createElement('p');validation.className='webdev-validation';validation.id='webdevValidation';validation.setAttribute('role','alert');validation.setAttribute('aria-live','polite');const actions=form.querySelector('.webdev-form-actions');if(actions)form.insertBefore(validation,actions);
  function showValidation(message,field){validation.textContent=message;validation.hidden=false;if(field){field.focus({preventScroll:true});field.scrollIntoView({behavior:'smooth',block:'center'});}return false;}
  function clearValidation(){validation.textContent='';validation.hidden=true;}
  function validStep(){clearValidation();const step=steps[current-1];
    if(current===1){if(!selected('siteType').length)return showValidation(tx('Please select a website type.'),step.querySelector('[name="siteType"]'));if(!val('projectName'))return showValidation(tx('Please enter your project name.'),step.querySelector('[name="projectName"]'));}
    if(current===2&&!selected('template').length)return showValidation(tx('Please choose one design reference before continuing.'),step.querySelector('[name="template"]'));
    if(current===3&&!selected('pages').length)return showValidation(tx('Please select at least one page for your website.'),step.querySelector('[name="pages"]'));
    if(current===5&&!selected('features').length&&!val('otherFeatures'))return showValidation(tx('Please select at least one feature or describe a special requirement.'),step.querySelector('[name="features"]'));
    const required=[...step.querySelectorAll('[required]')];for(const el of required){if(!el.checkValidity()){validation.textContent=tx('Please complete this required field.');validation.hidden=false;el.focus();return false;}}
    return true;
  }
  function validateEntireForm(){
    const checks=[
      {ok:selected('siteType').length>0,name:'siteType',message:tx('Please choose a valid project type.')},
      {ok:!!val('projectName'),name:'projectName',message:tx('Please enter your project name.')},
      {ok:selected('template').length>0,name:'template',message:tx('Please choose a design reference.')},
      {ok:selected('pages').length>0,name:'pages',message:tx('Please select at least one page.')},
      {ok:!!val('tier'),name:'tier',message:tx('Please choose a quality level.')}
    ];
    for(const item of checks){if(!item.ok){const field=form.querySelector('[name="'+item.name+'"]');const owner=field?.closest('.webdev-step');const index=steps.indexOf(owner);if(index>=0){current=index+1;render();}return showValidation(item.message,field);}}
    for(let i=0;i<steps.length;i++){
      const invalid=[...steps[i].querySelectorAll('[required]')].find(el=>!el.checkValidity());
      if(invalid){current=i+1;render();return showValidation(tx('Please complete this required field.'),invalid);}
    }
    return true;
  }
  function buildReview(){const groups=[['PROJECT', [['Website type',val('siteType')],['Project name',val('projectName')],['Design direction',val('template')],['Reference',val('referenceUrl')]]],['PAGES & CONTENT',[['Pages',selected('pages').join(', ')],['Additional pages',val('customPages')],['Content readiness',val('contentStatus')],['Languages',val('languages')]]],['QUALITY & FEATURES',[['Quality level',val('tier')],['Target launch',val('deadline')],['Budget range',val('budget')],['Features',selected('features').join(', ')],['Other requirements',val('otherFeatures')]]],['CLIENT DETAILS',[['Name',val('customerName')],['Company',val('company')],['Email',val('email')],['Phone',val('phone')],['Country',val('country')],['Contact method',val('contactMethod')],['Domain',val('domain')],['Business goals',val('businessDescription')],['Brand preferences',val('brandPreferences')]]]];review.innerHTML=groups.map(([title,items])=>'<article><h4>'+esc(title)+'</h4>'+items.filter(x=>x[1]).map(x=>'<p><b>'+esc(x[0])+':</b> '+esc(x[1])+'</p>').join('')+'</article>').join('');}
  back.addEventListener('click',()=>{if(current>1){current--;render();document.getElementById('webdevBuilder').scrollIntoView({behavior:'smooth',block:'start'})}});
  next.addEventListener('click',()=>{if(!validStep())return;if(current<7){current++;render();document.getElementById('webdevBuilder').scrollIntoView({behavior:'smooth',block:'start'})}});
  form.addEventListener('input',clearValidation);form.addEventListener('change',clearValidation);
  form.addEventListener('change',e=>{if(e.target.matches('input[name="tier"]'))document.querySelectorAll('.webdev-tier').forEach(x=>x.classList.toggle('selected',x.querySelector('input').checked))});
  form.addEventListener('submit',async e=>{e.preventDefault();clearValidation();if(!validateEntireForm())return;submit.disabled=true;submit.textContent=tx('Sending…');status.textContent=tx('Sending your project brief securely…');
    const fd=new FormData(form);const payload={project:{name:fd.get('projectName'),type:fd.get('siteType'),template:fd.get('template'),reference_url:fd.get('referenceUrl')},scope:{pages:selected('pages'),custom_pages:fd.get('customPages'),content_status:fd.get('contentStatus'),languages:fd.get('languages'),tier:fd.get('tier'),deadline:fd.get('deadline'),budget:fd.get('budget'),features:selected('features'),other_features:fd.get('otherFeatures')},customer:{name:fd.get('customerName'),company:fd.get('company'),email:fd.get('email'),phone:fd.get('phone'),country:fd.get('country'),contact_method:fd.get('contactMethod'),domain:fd.get('domain'),business_description:fd.get('businessDescription'),brand_preferences:fd.get('brandPreferences')},consent:fd.get('consent')==='on',website:fd.get('website')};
    try{const response=await fetch('https://br-icy-breeze-bdbz7vs8-nyilcms.compute.c-8.us-east-2.aws.neon.tech/website-orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const data=await response.json();if(!response.ok)throw new Error(data.error||'Unable to send your request.');status.innerHTML='Thank you. Your project request was received. Reference: <b>'+esc(data.reference)+'</b>. NYIL will contact you after reviewing the details.';submit.textContent=tx('Request sent ✓');form.querySelectorAll('input,select,textarea,button').forEach(x=>{if(x!==back)x.disabled=true});}
    catch(err){status.textContent=tx(err.message||'We could not send your request. Please try again.');submit.disabled=false;submit.textContent='Send project request ↗'}
  });
  render();
})();