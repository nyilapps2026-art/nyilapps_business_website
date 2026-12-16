(() => {
  const form=document.getElementById('websiteOrderForm');
  if(!form)return;
  const steps=[...form.querySelectorAll('.webdev-step')];
  const indicators=[...document.querySelectorAll('[data-step-indicator]')];
  const back=document.getElementById('webdevBack'),next=document.getElementById('webdevNext'),submit=document.getElementById('webdevSubmit');
  const count=document.getElementById('webdevStepCount'),review=document.getElementById('webdevReview'),status=document.getElementById('webdevStatus');
  let current=1;

  const colorSections=[['header','Header / Navigation'],['background','Page background'],['buttons','Buttons'],['text','Text'],['links','Links'],['footer','Footer'],['cards','Cards / Sections']];
  const languageCodes=["aa","ab","ae","af","ak","am","an","ar","as","av","ay","az","ba","be","bg","bh","bi","bm","bn","bo","br","bs","ca","ce","ch","co","cr","cs","cu","cv","cy","da","de","dv","dz","ee","el","en","eo","es","et","eu","fa","ff","fi","fj","fo","fr","fy","ga","gd","gl","gn","gu","gv","ha","he","hi","ho","hr","ht","hu","hy","hz","ia","id","ie","ig","ii","ik","io","is","it","iu","ja","jv","ka","kg","ki","kj","kk","kl","km","kn","ko","kr","ks","ku","kv","kw","ky","la","lb","lg","li","ln","lo","lt","lu","lv","mg","mh","mi","mk","ml","mn","mr","ms","mt","my","na","nb","nd","ne","ng","nl","nn","no","nr","nv","ny","oc","oj","om","or","os","pa","pi","pl","ps","pt","qu","rm","rn","ro","ru","rw","sa","sc","sd","se","sg","si","sk","sl","sm","sn","so","sq","sr","ss","st","su","sv","sw","ta","te","tg","th","ti","tk","tl","tn","to","tr","ts","tt","tw","ty","ug","uk","ur","uz","ve","vi","vo","wa","wo","xh","yi","yo","za","zh","zu"];
  const languageNames=new Intl.DisplayNames(['en'],{type:'language'});
  const languageDialog=document.createElement('dialog');
  languageDialog.className='webdev-language-dialog';
  languageDialog.innerHTML='<form method="dialog" class="webdev-language-dialog-inner"><div class="webdev-language-dialog-head"><div><h3>Choose website languages</h3><p>Select every language your website should support.</p></div><button type="button" id="closeLanguageDialog" aria-label="Close">×</button></div><input type="search" id="languageSearch" placeholder="Search languages…" autocomplete="off"><div id="languageOptions" class="webdev-language-options"></div><div class="webdev-language-dialog-actions"><span id="languageCount">0 selected</span><button type="button" id="applyLanguages" class="webdev-secondary-button">Apply selection</button></div></form>';
  (document.getElementById('website-development')||document.body).appendChild(languageDialog);
  const languageInput=document.getElementById('selectedLanguages');
  const languageOptions=languageDialog.querySelector('#languageOptions');
  const languageSearch=languageDialog.querySelector('#languageSearch');
  const selectedLanguageCodes=new Set();
  function renderLanguages(filter=''){
    const query=filter.trim().toLocaleLowerCase();
    const matches=languageCodes.map(code=>({code,name:languageNames.of(code)||code})).filter(item=>!query||item.name.toLocaleLowerCase().includes(query)||item.code.includes(query));
    languageOptions.innerHTML=matches.map(item=>'<label class="webdev-language-option"><input type="checkbox" value="'+item.code+'" '+(selectedLanguageCodes.has(item.code)?'checked':'')+'><span>'+item.name+'</span><small>'+item.code.toUpperCase()+'</small></label>').join('');
    languageDialog.querySelector('#languageCount').textContent=selectedLanguageCodes.size+' selected';
  }
  document.getElementById('openLanguageDialog').addEventListener('click',()=>{renderLanguages();languageSearch.value='';languageDialog.showModal();languageSearch.focus();});
  languageDialog.querySelector('#closeLanguageDialog').addEventListener('click',()=>languageDialog.close());
  languageSearch.addEventListener('input',()=>renderLanguages(languageSearch.value));
  languageOptions.addEventListener('change',event=>{const input=event.target;if(!(input instanceof HTMLInputElement))return;if(input.checked)selectedLanguageCodes.add(input.value);else selectedLanguageCodes.delete(input.value);languageDialog.querySelector('#languageCount').textContent=selectedLanguageCodes.size+' selected';});
  languageDialog.querySelector('#applyLanguages').addEventListener('click',()=>{languageInput.value=[...selectedLanguageCodes].map(code=>languageNames.of(code)||code).sort((a,b)=>a.localeCompare(b)).join(', ');languageInput.dispatchEvent(new Event('input',{bubbles:true}));languageInput.dispatchEvent(new Event('change',{bubbles:true}));languageDialog.close();});
  const customTemplateField=document.getElementById('customTemplateUrlField');
  const customTemplateInput=form.querySelector('[name="customTemplateUrl"]');
  function syncTemplateUrl(){const custom=val('template')==='Custom website link';customTemplateField.hidden=!custom;customTemplateInput.required=custom;if(!custom)customTemplateInput.value='';}
  const paymentPanel=document.getElementById('advancedPaymentDetails');
  function syncAdvancedPayment(){const tier=val('tier');const enabled=['Premium','Enterprise'].includes(tier)||selected('features').includes('Online payments');paymentPanel.hidden=!enabled;}
  form.addEventListener('change',event=>{if(event.target.matches('[name="template"]'))syncTemplateUrl();if(event.target.matches('[name="tier"],[name="features"]'))syncAdvancedPayment();});
  const sectionColorKeys=colorSections.map(([key])=>key);
  function selectedColors(){return Object.fromEntries(sectionColorKeys.map(key=>[key,selected('sectionColor_'+key)[0]||'']));}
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
    if(current===2&&!selected('template').length)return showValidation(tx('Please choose one design reference before continuing.'),step.querySelector('[name="template"]'));if(current===2&&val('template')==='Custom website link'&&!val('customTemplateUrl'))return showValidation('Please enter the external website link you want us to use.',customTemplateInput);
    if(current===3&&!selected('pages').length)return showValidation(tx('Please select at least one page for your website.'),step.querySelector('[name="pages"]'));
    if(current===5&&!selected('features').length&&!val('otherFeatures'))return showValidation(tx('Please select at least one feature or describe a special requirement.'),step.querySelector('[name="features"]'));if(current===6){const missing=sectionColorKeys.find(key=>!selected('sectionColor_'+key).length);if(missing)return showValidation('Please choose a color for every website section.',step.querySelector('[name="sectionColor_'+missing+'"]'));}
    const required=[...step.querySelectorAll('[required]')];for(const el of required){if(!el.checkValidity()){validation.textContent=tx('Please complete this required field.');validation.hidden=false;el.focus();return false;}}
    return true;
  }
  function validateEntireForm(){
    const checks=[
      {ok:selected('siteType').length>0,name:'siteType',message:tx('Please choose a valid project type.')},
      {ok:!!val('projectName'),name:'projectName',message:tx('Please enter your project name.')},
      {ok:selected('template').length>0,name:'template',message:tx('Please choose a design reference.')},{ok:val('template')!=='Custom website link'||!!val('customTemplateUrl'),name:'customTemplateUrl',message:'Please enter the external website link you want us to use.'},
      {ok:selected('pages').length>0,name:'pages',message:tx('Please select at least one page.')},
      {ok:!!val('tier'),name:'tier',message:tx('Please choose a quality level.')}
    ];
    for(const item of checks){if(!item.ok){const field=form.querySelector('[name="'+item.name+'"]');const owner=field?.closest('.webdev-step');const index=steps.indexOf(owner);if(index>=0){current=index+1;render();}return showValidation(item.message,field);}}
    const missingColor=sectionColorKeys.find(key=>!selected('sectionColor_'+key).length);if(missingColor){const field=form.querySelector('[name="sectionColor_'+missingColor+'"]');const owner=field?.closest('.webdev-step');const index=steps.indexOf(owner);if(index>=0){current=index+1;render();}return showValidation('Please choose a color for every website section.',field);}
    for(let i=0;i<steps.length;i++){
      const invalid=[...steps[i].querySelectorAll('[required]')].find(el=>!el.checkValidity());
      if(invalid){current=i+1;render();return showValidation(tx('Please complete this required field.'),invalid);}
    }
    return true;
  }
  function buildReview(){const groups=[['PROJECT', [['Website type',val('siteType')],['Project name',val('projectName')],['Design direction',val('template')],['Custom template URL',val('customTemplateUrl')],['Reference',val('referenceUrl')]]],['PAGES & CONTENT',[['Pages',selected('pages').join(', ')],['Additional pages',val('customPages')],['Content readiness',val('contentStatus')],['Languages',val('languages')]]],['QUALITY & FEATURES',[['Quality level',val('tier')],['Target launch',val('deadline')],['Budget range',val('budget')],['Features',selected('features').join(', ')],['Other requirements',val('otherFeatures')]]],['ADVANCED PAYMENT',[['Payment methods',selected('paymentMethods').join(', ')],['Payment model',val('paymentModel')],['Payment stage',val('paymentStage')],['Providers',val('paymentProviders')],['Currencies',val('paymentCurrencies')],['Regions',val('paymentRegions')],['Settlement',val('paymentSettlement')],['Refunds',val('paymentRefunds')],['Other payment requirements',val('paymentOther')]]],['WEBSITE COLORS',colorSections.map(([key,label])=>[label,selected('sectionColor_'+key)[0]||'Not selected'])],['CLIENT DETAILS',[['Name',val('customerName')],['Company',val('company')],['Email',val('email')],['Phone',val('phone')],['Country',val('country')],['Contact method',val('contactMethod')],['Domain',val('domain')],['Business goals',val('businessDescription')],['Brand preferences',val('brandPreferences')]]]];review.innerHTML=groups.map(([title,items])=>'<article><h4>'+esc(title)+'</h4>'+items.filter(x=>x[1]).map(x=>'<p><b>'+esc(x[0])+':</b> '+esc(x[1])+'</p>').join('')+'</article>').join('');}
  back.addEventListener('click',()=>{if(current>1){current--;render();document.getElementById('webdevBuilder').scrollIntoView({behavior:'smooth',block:'start'})}});
  next.addEventListener('click',()=>{if(!validStep())return;if(current<7){current++;render();document.getElementById('webdevBuilder').scrollIntoView({behavior:'smooth',block:'start'})}});
  form.addEventListener('input',clearValidation);form.addEventListener('change',clearValidation);
  form.addEventListener('change',e=>{if(e.target.matches('input[name="tier"]'))document.querySelectorAll('.webdev-tier').forEach(x=>x.classList.toggle('selected',x.querySelector('input').checked))});
  form.addEventListener('submit',async e=>{e.preventDefault();clearValidation();if(!validateEntireForm())return;submit.disabled=true;submit.textContent=tx('Sending…');status.textContent=tx('Sending your project brief securely…');
    const fd=new FormData(form);const payload={project:{name:fd.get('projectName'),type:fd.get('siteType'),template:fd.get('template'),custom_template_url:fd.get('customTemplateUrl'),reference_url:fd.get('referenceUrl')},scope:{pages:selected('pages'),custom_pages:fd.get('customPages'),content_status:fd.get('contentStatus'),languages:fd.get('languages'),tier:fd.get('tier'),deadline:fd.get('deadline'),budget:fd.get('budget'),features:selected('features'),other_features:fd.get('otherFeatures'),section_colors:selectedColors(),payment_details:{methods:selected('paymentMethods'),model:fd.get('paymentModel'),stage:fd.get('paymentStage'),providers:fd.get('paymentProviders'),currencies:fd.get('paymentCurrencies'),regions:fd.get('paymentRegions'),settlement:fd.get('paymentSettlement'),refunds:fd.get('paymentRefunds'),other:fd.get('paymentOther')}},customer:{name:fd.get('customerName'),company:fd.get('company'),email:fd.get('email'),phone:fd.get('phone'),country:fd.get('country'),contact_method:fd.get('contactMethod'),domain:fd.get('domain'),business_description:fd.get('businessDescription'),brand_preferences:fd.get('brandPreferences')},consent:fd.get('consent')==='on',website:fd.get('website')};
    try{const response=await fetch('https://nyil-central-payment-backend.onrender.com/website-orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const data=await response.json();if(!response.ok)throw new Error(data.error||'Unable to send your request.');status.innerHTML='Thank you. Your project request was received. Reference: <b>'+esc(data.referenceCode||data.reference)+'</b>. NYIL will contact you after reviewing the details.';submit.textContent=tx('Request sent ✓');form.querySelectorAll('input,select,textarea,button').forEach(x=>{if(x!==back)x.disabled=true});}
    catch(err){status.textContent=tx(err.message||'We could not send your request. Please try again.');submit.disabled=false;submit.textContent='Send project request ↗'}
  });
  syncTemplateUrl();syncAdvancedPayment();render();
})();