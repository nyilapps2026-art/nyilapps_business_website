(() => {
const form=document.getElementById('appOrderForm');if(!form)return;
const API='https://br-icy-breeze-bdbz7vs8-nyilcms.compute.c-8.us-east-2.aws.neon.tech';
const status=document.getElementById('appOrderStatus'),button=form.querySelector('button[type="submit"]');
const t=(key)=>{const lang=(localStorage.getItem('nyil-language')||'en');const dict=(window.__NYIL_APP_T||{});return dict[lang]?.[key]||dict.en?.[key]||key};
const hasTargetPlatform=()=>form.querySelectorAll('input[name="platforms"]:checked').length>0;
const updateSubmitState=()=>{
 const ready=form.checkValidity()&&hasTargetPlatform();
 button.disabled=!ready;
 button.setAttribute('aria-disabled',String(!ready));
};
form.addEventListener('input',updateSubmitState);
form.addEventListener('change',updateSubmitState);
updateSubmitState();
form.addEventListener('submit',async event=>{
 event.preventDefault();updateSubmitState();
 if(button.disabled||!form.reportValidity())return;
 const data=new FormData(form);const get=name=>String(data.get(name)||'').trim();const list=name=>data.getAll(name).map(v=>String(v));
 const payload={app:{service:'app-development',name:get('app_name'),type:get('app_type'),platforms:list('platforms'),target_audience:get('target_audience'),business_model:get('business_model')},design:{style:get('design_style'),theme:get('theme'),brand_name:get('brand_name'),brand_colors:get('brand_colors'),reference_url:get('design_reference'),notes:get('design_notes')},scope:{features:list('features'),languages:get('languages'),backend:get('backend'),integrations:get('integrations'),security_requirements:get('security_requirements'),other_features:get('other_features'),quality_level:get('quality_level'),deadline:get('deadline'),budget:get('budget'),screen_count:get('screen_count'),user_roles:get('user_roles'),expected_users:get('expected_users'),data_migration:get('data_migration'),hosting:get('hosting'),publish_to:list('publish_to'),test_types:list('test_types'),source_code_handover:get('source_code_handover'),maintenance_plan:get('maintenance_plan'),training:get('training')},customer:{name:get('name'),company:get('company'),email:get('email'),phone:get('phone'),country:get('country'),contact_method:get('contact_method'),existing_url:get('existing_url'),description:get('description'),notes:get('notes')},consent:data.get('consent')==='on',website:get('website'),language:localStorage.getItem('nyil-language')||'en'};
 if(payload.website)return;
 button.disabled=true;button.setAttribute('aria-disabled','true');status.textContent=t('sending');status.className='appdev-status pending';
 try{const response=await fetch(API+'/app-orders',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(payload)});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||'Request failed');status.textContent=t('success')+result.reference;status.className='appdev-status success';form.reset();updateSubmitState();status.scrollIntoView({behavior:'smooth',block:'center'});}
 catch(error){status.textContent=t('error');status.className='appdev-status error';}
 finally{updateSubmitState();}
});
window.addEventListener('nyil:languagechange',e=>{const lang=e.detail?.language||'en';const dict=window.__NYIL_APP_T?.[lang]||window.__NYIL_APP_T?.en;if(dict){const b=form.querySelector('button[type="submit"] span');if(b)b.textContent=dict.submit;}});
})();