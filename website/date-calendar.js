(()=>{'use strict';
const TZ='Asia/Kabul',INTERVAL=5000;
const localeMap={en:'en-US',ps:'ps-AF',fa:'fa-AF',ar:'ar-AF',de:'de-DE',fr:'fr-FR',es:'es-ES',it:'it-IT',pt:'pt-PT',nl:'nl-NL',sv:'sv-SE',no:'nb-NO',da:'da-DK'};
const labels={en:['GREGORIAN','HIJRI SHAMSI','HIJRI QAMARI'],ps:['میلادي','هجري شمسي','هجري قمري'],fa:['میلادی','هجری شمسی','هجری قمری'],ar:['ميلادي','هجري شمسي','هجري قمري'],de:['GREGORIANISCH','HIJRI SCHAMSI','HIJRI QAMARI'],fr:['GRÉGORIEN','HÉGIRE SOLAIRE','HÉGIRE LUNAIRE'],es:['GREGORIANO','HÉGIRA SOLAR','HÉGIRA LUNAR'],it:['GREGORIANO','EGIRA SOLARE','EGIRA LUNARE'],pt:['GREGORIANO','HÉGIRA SOLAR','HÉGIRA LUNAR'],nl:['GREGORIAANS','HIJRI SHAMSI','HIJRI QAMARI'],sv:['GREGORIANSK','HIJRI SHAMSI','HIJRI QAMARI'],no:['GREGORIANSK','HIJRI SHAMSI','HIJRI QAMARI'],da:['GREGORIANSK','HIJRI SHAMSI','HIJRI QAMARI']};
const solarMonths={ps:['حمل','ثور','جوزا','سرطان','اسد','سنبله','میزان','عقرب','قوس','جدی','دلو','حوت'],fa:['حمل','ثور','جوزا','سرطان','اسد','سنبله','میزان','عقرب','قوس','جدی','دلو','حوت'],en:['Hamal','Saur','Jawza','Saratan','Asad','Sonbola','Mizan','Aqrab','Qaws','Jadi','Dalwa','Hoot']};
const lunarMonths=['محرم','صفر','ربیع الاول','ربیع الثاني','جمادی الاول','جمادی الثاني','رجب','شعبان','رمضان','شوال','ذوالقعده','ذوالحجه'];
const number=(value,locale)=>new Intl.NumberFormat(locale,{useGrouping:false}).format(value);
const parts=(date,calendar)=>{const f=new Intl.DateTimeFormat('en-US-u-ca-'+calendar+'-nu-latn',{timeZone:TZ,year:'numeric',month:'numeric',day:'numeric'});return Object.fromEntries(f.formatToParts(date).filter(p=>p.type!=='literal').map(p=>[p.type,Number(p.value)]));};
function dateText(date,kind,locale,key){
 const weekday=new Intl.DateTimeFormat(locale,{timeZone:TZ,weekday:'long'}).format(date);
 if(kind===0)return new Intl.DateTimeFormat(locale,{timeZone:TZ,weekday:'long',year:'numeric',month:'long',day:'numeric'}).format(date);
 if(kind===1){const p=parts(date,'persian');const months=solarMonths[key]||solarMonths.en;return weekday+' · '+number(p.day,locale)+' '+months[p.month-1]+' '+number(p.year,locale);}
 const p=parts(date,'islamic-umalqura');return weekday+' · '+number(p.day,locale)+' '+lunarMonths[p.month-1]+' '+number(p.year,locale);
}
function init(){
 const brands=document.querySelectorAll('header .brand,header .kc-brand');if(!brands.length)return;
 brands.forEach(brand=>{
  if(brand.dataset.calendarReady)return;brand.dataset.calendarReady='true';brand.classList.add('nyil-calendar-brand');
  const original=document.createElement('span');original.className='nyil-brand-original';
  while(brand.firstChild)original.append(brand.firstChild);
  const date=document.createElement('span');date.className='nyil-brand-date';date.hidden=true;
  const label=document.createElement('span');label.className='nyil-brand-date-label';
  const value=document.createElement('span');value.className='nyil-brand-date-value';
  date.append(label,value);brand.append(original,date);
  let phase=0;
  const show=()=>{
   const isLogo=phase===3;original.hidden=!isLogo;date.hidden=isLogo;
   const key=(document.documentElement.lang||'en').toLowerCase().split('-')[0],locale=localeMap[key]||'en-US',names=labels[key]||labels.en;
   if(!isLogo){const now=new Date();label.textContent=names[phase];value.textContent=dateText(now,phase,locale,key);date.setAttribute('aria-label',label.textContent+' '+value.textContent);}
   brand.setAttribute('aria-label',isLogo?'NYIL home':label.textContent+' '+value.textContent);
   phase=(phase+1)%4;
  };
  show();
  let timer=window.setInterval(show,INTERVAL);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){window.clearInterval(timer);timer=null;}else if(timer===null){show();timer=window.setInterval(show,INTERVAL);}});
 });
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();