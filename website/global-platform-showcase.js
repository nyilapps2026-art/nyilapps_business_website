(() => {
  'use strict';
  const API='https://br-icy-breeze-bdbz7vs8-nyilcms.compute.c-8.us-east-2.aws.neon.tech';
  const keys=['administration','commerce','finance','banking','hr','inventory','projects','documents','reports','security'];
  const fallbackTitles=['Administration & governance','Commerce & sales','Finance & accounting','Banking & payments','Human resources','Inventory & procurement','Projects & operations','Documents & contracts','Reports & dashboards','Security & permissions'];
  const fallbackSummaries=['Organization structures, departments, policies and central controls.','Products, services, customers, suppliers, orders and sales workflows.','Budgets, transactions, ledgers, statements and financial controls.','Bank accounts, payment channels, reconciliation and payment tracking.','Employee records, roles, attendance, leave and payroll.','Stock, warehouses, purchasing, suppliers and inventory movements.','Projects, tasks, approvals, milestones and delivery tracking.','Contracts, files, document records, approvals and controlled access.','Management dashboards, analytics, reports and organization-wide visibility.','Role-based access, approval controls, audit trails and security administration.'];
  const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const localized=(v,lang)=>typeof v==='string'?v:(v&&typeof v==='object'?(v[lang]||v.en||Object.values(v).find(x=>typeof x==='string'&&x.trim())||''):'');
  const blockedImageNames=new Set(['1000213677.jpg','1000212577.jpg','1000213709.png','1000212579.png']);
  const imageFor=(media,key)=>{const items=media?.[key]?.images;return Array.isArray(items)?items.find(x=>x&&typeof x.url==='string'&&/^https:\/\//i.test(x.url)&&!blockedImageNames.has(String(x.name||''))):null;};
  function setText(id,value,lang,fallback){const node=document.getElementById(id);if(node)node.textContent=localized(value,lang)||fallback||'';}
  function render(content,lang){
    const rtl=['ps','fa','ar'].includes(lang);
    document.querySelectorAll('[data-showcase]').forEach(node=>{node.dir=rtl?'rtl':'ltr';});
    setText('gpPortalIntro',content.portal?.introduction||content.portalIntroduction,lang,'The official public portal for discovering the platform, learning about its capabilities and requesting access for your organization.');
    setText('gpPortalImportance',content.portal?.importance||content.portalImportance,lang,'Explore the platform’s capabilities, understand its modules and find the information your organization needs before getting started.');
    setText('gpPortalGettingStarted',content.portal?.gettingStarted||content.portalGettingStarted,lang,'Submit an interest request. The NYIL team can review your needs and follow up about the next steps. Registration is a request, not automatic account activation.');
    setText('gpPlatformIntro',content.platform?.introduction||content.platformIntroduction||content.introduction,lang,'A unified digital business system designed to connect administration, commerce, finance, banking, human resources, inventory, projects, documents, reporting and security in one coordinated environment.');
    const platformHero=imageFor(content.nyil_media,'platform')||imageFor(content.nyil_media,'hero');
    const platformHost=document.getElementById('gpPlatformMedia');
    if(platformHost&&platformHero)platformHost.innerHTML='<img src="'+safe(platformHero.url)+'" alt="'+safe(platformHero.name||'NYIL Global Platform')+'">';
    const hero=imageFor(content.nyil_media,'portal');
    const heroHost=document.getElementById('gpPortalHeroMedia');
    if(heroHost&&hero){heroHost.innerHTML='<img src="'+safe(hero.url)+'" alt="'+safe(hero.name||'NYIL Global Platform Portal')+'" style="width:100%;height:100%;min-height:300px;max-height:440px;object-fit:cover">';}
    
    const modules=document.getElementById('gpPlatformModules');
    if(modules){modules.innerHTML=keys.map((key,i)=>{const m=content.modules?.[i]||{};const title=localized(m.title,lang)||fallbackTitles[i];const summary=localized(m.summary,lang)||fallbackSummaries[i];const description=localized(m.description,lang)||summary;const usage=localized(m.usage,lang);const moduleKey=m.key||keys[i];const media=imageFor(content.nyil_media,moduleKey);const url=media?.url||(typeof m.image_url==='string'&&/^https:\/\//i.test(m.image_url)?m.image_url:'');return '<article class="gp-module-card">'+(url?'<img src="'+safe(url)+'" alt="'+safe(media?.name||title)+'" loading="lazy">':'')+'<div class="gp-module-card-copy"><small>MODULE '+String(i+1).padStart(2,'0')+'</small><h3>'+safe(title)+'</h3><p>'+safe(summary)+'</p><p>'+safe(description)+'</p>'+(usage?'<h4>How to use this module</h4><p>'+safe(usage)+'</p>':'')+'</div></article>';}).join('');}
    const gallery=document.getElementById('gpPlatformGallery');const galleryImages=content.nyil_media?.overview?.images;
    if(gallery&&Array.isArray(galleryImages)){gallery.innerHTML=galleryImages.filter(x=>x&&typeof x.url==='string'&&/^https:\/\//i.test(x.url)).map(x=>'<img src="'+safe(x.url)+'" alt="'+safe(x.name||'Global Platform overview')+'" loading="lazy">').join('');}
    for(const edition of ['web','desktop']){
      const cap=edition==='web'?'Web':'Desktop';
      setText('gp'+cap+'Title',content[edition]?.title,lang,'NYIL Global Platform — '+cap);
      setText('gp'+cap+'Summary',content[edition]?.summary,lang,edition==='web'?'A connected organization workspace, accessible through a modern web browser.':'A dedicated Windows application experience for organization teams.');
      setText('gp'+cap+'Description',content[edition]?.description,lang,'');
      setText('gp'+cap+'Usage',content[edition]?.usage,lang,'');
      const host=document.getElementById('gp'+cap+'Media');const media=imageFor(content.nyil_media,edition);
      if(host&&media)host.innerHTML='<img src="'+safe(media.url)+'" alt="'+safe(media.name||'NYIL Global Platform '+edition)+'">';
    }
  }
  
  let content={};
  async function load(){try{const r=await fetch(API+'/content/global-platform',{headers:{Accept:'application/json'},cache:'no-store'});if(!r.ok)throw new Error('CMS '+r.status);const data=await r.json();content=data?.content?.content||{};}catch(e){console.warn('Global Platform showcase CMS content unavailable',e);}const lang=localStorage.getItem('nyil-language')||'en';render(content,lang);}
  window.addEventListener('nyil:languagechange',e=>{const lang=e.detail?.language||'en';render(content,lang);});
  document.addEventListener('DOMContentLoaded',load);
})();