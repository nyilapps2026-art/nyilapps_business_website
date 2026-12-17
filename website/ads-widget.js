(()=>{'use strict';
const API='https://br-icy-breeze-bdbz7vs8-nyilcms.compute.c-8.us-east-2.aws.neon.tech';
const labels={en:'Featured',ps:'ځانګړي اعلانونه',fa:'پیشنهادهای ویژه',ar:'مميز',de:'Empfohlen',fr:'À la une',es:'Destacado',it:'In evidenza',pt:'Em destaque',nl:'Uitgelicht',sv:'Utvalt',no:'Utvalgt',da:'Udvalgt'};
const make=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
async function init(){
 try{
  const response=await fetch(API+'/content/ads',{headers:{Accept:'application/json'},cache:'no-store'});
  if(!response.ok)return;
  const result=await response.json(),config=result?.content?.content;
  const slides=(Array.isArray(config?.ads)?config.ads:[]).filter(ad=>ad&&ad.enabled&&/^https:\/\//i.test(ad.image_url||'')).slice(0,4);
  if(!config?.enabled||slides.length<3)return;
  const section=make('section','nyil-ad-carousel');section.setAttribute('aria-label',labels[document.documentElement.lang]||labels.en);
  const shell=make('div','nyil-ad-shell'),frame=make('div','nyil-ad-frame');frame.setAttribute('aria-live','off');
  const image=make('img','nyil-ad-image');image.decoding='async';image.loading='eager';image.draggable=false;
  const counter=make('span','nyil-ad-counter');
  const controls=make('div','nyil-ad-controls'),prev=make('button','nyil-ad-arrow','‹'),next=make('button','nyil-ad-arrow','›'),dots=make('div','nyil-ad-dots');
  prev.type=next.type='button';prev.setAttribute('aria-label','Previous image');next.setAttribute('aria-label','Next image');
  frame.append(image,counter);controls.append(prev,dots,next);shell.append(frame,controls);section.append(shell);
  const header=document.querySelector('header');
  if(header)header.insertAdjacentElement('afterend',section);else{const main=document.querySelector('main');if(main)main.insertAdjacentElement('beforebegin',section);else document.body.prepend(section);}
  let current=0,paused=false,timer=null;
  const dotButtons=slides.map((slide,index)=>{const dot=make('button','nyil-ad-dot');dot.type='button';dot.setAttribute('aria-label','Show image '+(index+1));dot.addEventListener('click',()=>{current=index;render();restart();});dots.append(dot);return dot;});
  function render(){
   const slide=slides[current];
   image.src=slide.image_url;image.alt=slide.alt||slide.title||'NYIL featured image';
   counter.textContent=(current+1)+' / '+slides.length;
   dotButtons.forEach((dot,index)=>{dot.classList.toggle('active',index===current);dot.setAttribute('aria-current',index===current?'true':'false');});
   section.dataset.slide=String(current+1);
  }
  const advance=direction=>{current=(current+direction+slides.length)%slides.length;render();restart();};
  function stop(){if(timer!==null){window.clearTimeout(timer);timer=null;}}
  function schedule(){stop();if(paused)return;const seconds=Number(slides[current].duration_seconds);const delay=(Number.isFinite(seconds)?Math.min(60,Math.max(1,seconds)):3)*1000;timer=window.setTimeout(()=>{current=(current+1)%slides.length;render();schedule();},delay);}
  function restart(){stop();schedule();}
  prev.addEventListener('click',()=>advance(-1));next.addEventListener('click',()=>advance(1));
  section.addEventListener('pointerenter',()=>{paused=true;stop();});section.addEventListener('pointerleave',()=>{paused=false;schedule();});
  section.addEventListener('focusin',()=>{paused=true;stop();});section.addEventListener('focusout',event=>{if(!section.contains(event.relatedTarget)){paused=false;schedule();}});
  document.addEventListener('visibilitychange',()=>{paused=document.hidden;if(paused)stop();else schedule();});
  render();schedule();
 }catch(error){console.warn('NYIL advertisements could not be loaded.',error);}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();