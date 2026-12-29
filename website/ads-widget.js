(()=>{'use strict';
const API='https://br-icy-breeze-bdbz7vs8-nyilcms.compute.c-8.us-east-2.aws.neon.tech';
const labels={en:'Featured',ps:'ځانګړي اعلانونه',fa:'پیشنهادهای ویژه',ar:'مميز',de:'Empfohlen',fr:'À la une',es:'Destacado',it:'In evidenza',pt:'Em destaque',nl:'Uitgelicht',sv:'Utvalt',no:'Utvalgt',da:'Udvalgt'};
const calendarNames={
 en:['GREGORIAN','HIJRI','SOLAR HIJRI'],ps:['میلادي','هجري قمري','هجري شمسي'],fa:['میلادی','هجری قمری','هجری شمسی'],ar:['ميلادي','هجري قمري','هجري شمسي'],
 de:['GREGORIANISCH','ISLAMISCH','PERSISCH'],fr:['GRÉGORIEN','HÉGIRIEN','SOLAIRE PERSAN'],es:['GREGORIANO','HÉGIRA','PERSA SOLAR'],
 it:['GREGORIANO','EGIRIANO','SOLARE PERSIANO'],pt:['GREGORIANO','HÉGIRA','PERSA SOLAR'],nl:['GREGORIAANS','HIDJRISCH','PERZISCH'],
 sv:['GREGORIANSK','HIJRI','PERSISK'],no:['GREGORIANSK','HIJRI','PERSISK'],da:['GREGORIANSK','HIJRI','PERSISK']
};
const locales={en:'en-US',ps:'ps-AF',fa:'fa-AF',ar:'ar',de:'de-DE',fr:'fr-FR',es:'es-ES',it:'it-IT',pt:'pt-PT',nl:'nl-NL',sv:'sv-SE',no:'nb-NO',da:'da-DK'};
const make=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
function initHeaderCalendar(){
 const brand=document.querySelector('.site-header .brand, .gp-header .brand');
 if(!brand||brand.dataset.calendarCycle==='ready')return;
 brand.dataset.calendarCycle='ready';
 const slot=make('span','nyil-calendar-slot');
 slot.setAttribute('aria-label','NYIL calendar dates and local time');
 slot.setAttribute('aria-live','off');
 const dateCard=make('span','nyil-calendar-card');
 const name=make('span','nyil-calendar-name'),weekday=make('span','nyil-calendar-weekday'),date=make('span','nyil-calendar-date'),clock=make('span','nyil-calendar-time');
 dateCard.append(name,weekday,date,clock);slot.append(dateCard);
 brand.insertAdjacentElement('afterend',slot);
 let phase=0,cycleTimer=null;
 const lang=()=>{const code=(document.documentElement.lang||'en').toLowerCase().split('-')[0];return locales[code]?code:'en';};
 const calendarIds=['gregory','islamic-umalqura','persian'];
 function updateClock(){
  const code=lang();
  clock.textContent=new Intl.DateTimeFormat(locales[code],{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:'Asia/Kabul'}).format(new Date())+' · KBL';
 }
 function showCalendar(index){
  const code=lang(),calendar=calendarIds[index],options={weekday:'long',day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kabul'};
  let formatter=null;
  const candidates=index===1?['islamic-umalqura','islamic','islamic-civil']:index===2?['persian']:['gregory'];
  for(const candidate of candidates){
   try{
    const locale=locales[code]+'-u-ca-'+candidate;
    const candidateFormatter=new Intl.DateTimeFormat(locale,options);
    if(candidateFormatter.resolvedOptions().calendar===candidate){formatter=candidateFormatter;break;}
   }catch(error){}
  }
  if(!formatter){
   for(const candidate of candidates){
    try{
     const candidateFormatter=new Intl.DateTimeFormat('en-u-ca-'+candidate,options);
     if(candidateFormatter.resolvedOptions().calendar===candidate){formatter=candidateFormatter;break;}
    }catch(error){}
   }
  }
  if(!formatter){
   console.warn('NYIL calendar is not supported by this browser:',calendar);
   formatter=new Intl.DateTimeFormat('en',{...options,calendar:'gregory'});
  }
  const parts=formatter.formatToParts(new Date()),part=type=>parts.find(item=>item.type===type)?.value||'';
  const week=part('weekday'),day=part('day'),month=part('month'),year=part('year');
  name.textContent=(calendarNames[code]||calendarNames.en)[index];
  weekday.textContent=week;date.textContent=day+' '+month+' '+year;
  dateCard.classList.remove('is-visible');void dateCard.offsetWidth;dateCard.classList.add('is-visible');
  slot.classList.add('is-active');
  slot.setAttribute('aria-label',name.textContent+' — '+week+' '+date.textContent+' — '+clock.textContent);
 }
 function startCycle(){
  window.clearTimeout(cycleTimer);phase=0;
  brand.classList.add('nyil-calendar-brand-hidden');
  showCalendar(phase);
  const advance=()=>{
   if(phase<2){phase++;showCalendar(phase);cycleTimer=window.setTimeout(advance,3000);return;}
   slot.classList.remove('is-active');
   brand.classList.remove('nyil-calendar-brand-hidden');
   brand.classList.remove('nyil-logo-return');void brand.offsetWidth;brand.classList.add('nyil-logo-return');
   cycleTimer=window.setTimeout(()=>{brand.classList.remove('nyil-logo-return');startCycle();},3000);
  };
  cycleTimer=window.setTimeout(advance,3000);
 }
 updateClock();window.setInterval(updateClock,1000);startCycle();
}
async function init(){
 initHeaderCalendar();
 try{
  const response=await fetch(API+'/content/ads',{headers:{Accept:'application/json'},cache:'no-store'});
  if(!response.ok)return;
  const result=await response.json(),config=result?.content?.content;
  const slides=(Array.isArray(config?.ads)?config.ads:[]).filter(ad=>ad&&ad.enabled&&/^https:\/\//i.test(ad.image_url||'')).slice(0,4);
  if(!config?.enabled||slides.length<3)return;
  const section=make('section','nyil-ad-carousel');section.setAttribute('aria-label',labels[document.documentElement.lang]||labels.en);
  const shell=make('div','nyil-ad-shell'),frame=make('div','nyil-ad-frame');frame.setAttribute('aria-live','off');
  const imageA=make('img','nyil-ad-image'),imageB=make('img','nyil-ad-image');
  [imageA,imageB].forEach(image=>{image.decoding='async';image.loading='eager';image.draggable=false;image.alt='NYIL featured image';});
  frame.append(imageA,imageB);shell.append(frame);section.append(shell);
  const header=document.querySelector('header');
  if(header)header.insertAdjacentElement('afterend',section);else{const main=document.querySelector('main');if(main)main.insertAdjacentElement('beforebegin',section);else document.body.prepend(section);}
  let current=0,paused=false,timer=null,activeImage=null;
  function render(){
   const slide=slides[current],nextImage=activeImage===imageA?imageB:imageA;
   nextImage.onload=()=>{
    nextImage.classList.add('is-active');
    if(activeImage)activeImage.classList.remove('is-active');
    activeImage=nextImage;nextImage.onload=null;
    section.dataset.slide=String(current+1);
   };
   nextImage.onerror=()=>{nextImage.onload=null;nextImage.onerror=null;};
   nextImage.alt=slide.alt||slide.title||'NYIL featured image';
   nextImage.src=slide.image_url;
  }
  function stop(){if(timer!==null){window.clearTimeout(timer);timer=null;}}
  function schedule(){stop();if(paused)return;const seconds=Number(slides[current].duration_seconds);const delay=(Number.isFinite(seconds)?Math.min(60,Math.max(1,seconds)):3)*1000;timer=window.setTimeout(()=>{current=(current+1)%slides.length;render();schedule();},delay);}
  section.addEventListener('pointerenter',()=>{paused=true;stop();});
  section.addEventListener('pointerleave',()=>{paused=false;schedule();});
  document.addEventListener('visibilitychange',()=>{paused=document.hidden;if(paused)stop();else schedule();});
  render();schedule();
 }catch(error){console.warn('NYIL advertisements could not be loaded.',error);}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();