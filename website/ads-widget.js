(()=>{'use strict';
const API='https://br-icy-breeze-bdbz7vs8-nyilcms.compute.c-8.us-east-2.aws.neon.tech';
const labels={en:'Featured',ps:'ځانګړي اعلانونه',fa:'پیشنهادهای ویژه',ar:'مميز',de:'Empfohlen',fr:'À la une',es:'Destacado',it:'In evidenza',pt:'Em destaque',nl:'Uitgelicht',sv:'Utvalt',no:'Utvalgt',da:'Udvalgt'};
const safeUrl=value=>{try{const url=new URL(value,location.href);return url.protocol==='https:'?url.href:''}catch{return''}};
const make=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node};
async function init(){
 try{
  const response=await fetch(API+'/content/ads',{headers:{Accept:'application/json'},cache:'no-store'});
  if(!response.ok)return;
  const result=await response.json(),config=result?.content?.content;
  const slides=(Array.isArray(config?.ads)?config.ads:[]).filter(ad=>ad&&ad.enabled&&/^https:\/\//i.test(ad.image_url||'')).slice(0,4);
  if(!config?.enabled||slides.length<3)return;
  const section=make('section','nyil-ad-carousel');section.setAttribute('aria-label',labels[document.documentElement.lang]||labels.en);
  const shell=make('div','nyil-ad-shell'),frame=make('div','nyil-ad-frame');frame.setAttribute('aria-live','off');
  const badge=make('span','nyil-ad-badge',labels[document.documentElement.lang]||labels.en);
  const content=make('div','nyil-ad-content'),title=make('strong','nyil-ad-title'),counter=make('span','nyil-ad-counter');
  const controls=make('div','nyil-ad-controls'),prev=make('button','nyil-ad-arrow','‹'),next=make('button','nyil-ad-arrow','›'),dots=make('div','nyil-ad-dots');
  prev.type=next.type='button';prev.setAttribute('aria-label','Previous advertisement');next.setAttribute('aria-label','Next advertisement');
  const image=make('img','nyil-ad-image');image.decoding='async';image.loading='eager';
  const link=make('a','nyil-ad-link');link.target='_blank';link.rel='noopener noreferrer';
  const media=make('div','nyil-ad-media');media.append(image);link.append(media);
  content.append(badge,title,counter);frame.append(link,content);controls.append(prev,dots,next);shell.append(frame,controls);section.append(shell);
  const header=document.querySelector('header');
  if(header)header.insertAdjacentElement('afterend',section);else{const main=document.querySelector('main');if(main)main.insertAdjacentElement('beforebegin',section);else document.body.prepend(section);}
  let current=0,paused=false;
  const dotButtons=slides.map((slide,index)=>{const dot=make('button','nyil-ad-dot');dot.type='button';dot.setAttribute('aria-label','Show advertisement '+(index+1));dot.addEventListener('click',()=>{current=index;render();});dots.append(dot);return dot;});
  function render(){
   const slide=slides[current],destination=safeUrl(slide.link_url);
   image.src=slide.image_url;image.alt=slide.alt||slide.title||'NYIL featured advertisement';
   title.textContent=slide.title||'';content.hidden=!slide.title;
   counter.textContent=(current+1)+' / '+slides.length;
   if(destination){link.href=destination;link.hidden=false;}else{link.removeAttribute('href');link.hidden=true;media.replaceChildren(image);frame.insertBefore(media,content);}
   if(destination){if(media.parentElement!==link)link.replaceChildren(media);if(frame.contains(media))frame.replaceChild(link,media);}
   dotButtons.forEach((dot,index)=>{dot.classList.toggle('active',index===current);dot.setAttribute('aria-current',index===current?'true':'false');});
   section.dataset.slide=String(current+1);
  }
  const advance=direction=>{current=(current+direction+slides.length)%slides.length;render();};
  prev.addEventListener('click',()=>advance(-1));next.addEventListener('click',()=>advance(1));
  section.addEventListener('pointerenter',()=>paused=true);section.addEventListener('pointerleave',()=>paused=false);
  section.addEventListener('focusin',()=>paused=true);section.addEventListener('focusout',event=>{if(!section.contains(event.relatedTarget))paused=false;});
  document.addEventListener('visibilitychange',()=>{paused=document.hidden;});
  render();window.setInterval(()=>{if(!paused)advance(1);},3000);
 }catch(error){console.warn('NYIL advertisements could not be loaded.',error);}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();