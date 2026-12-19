(() => {
  'use strict';
  const API_BASE = 'https://nyil-central-payment-backend.onrender.com';
  const languages = ['en','ps','fa','ar','de','fr','es','it','pt','nl','sv','no','da'];
  const languageNames = {en:'English',ps:'پښتو',fa:'دری',ar:'العربية',de:'Deutsch',fr:'Français',es:'Español',it:'Italiano',pt:'Português',nl:'Nederlands',sv:'Svenska',no:'Norsk',da:'Dansk'};
  const documentIds = ['platform','privacy','app','website','payments','subscriptions','service'];
  const documentLabels = {
    en:['Platform Terms of Service','Privacy Policy','Mobile & Desktop Application Terms','Website & Online Services Terms','Payments, Cancellations & Refunds','Plans, Licenses & Renewals','Digital Services & Development Agreement'],
    ps:['د پلېټفارم د خدمتونو شرایط','د محرمیت تګلاره','د موبایل او ډیسکتاپ اپلیکیشن شرایط','د وېب‌سایټ او انلاین خدمتونو شرایط','تادیات، لغوه کول او بېرته ورکړه','پلانونه، جوازونه او تمدید','د ډیجیټلي خدمتونو او پراختیا تړون'],
    fa:['شرایط استفاده از پلتفرم','سیاست حفظ حریم خصوصی','شرایط برنامه موبایل و دسکتاپ','شرایط وب‌سایت و خدمات آنلاین','پرداخت‌ها، لغو و بازپرداخت','طرح‌ها، مجوزها و تمدید','توافق‌نامه خدمات دیجیتال و توسعه'],
    ar:['شروط استخدام المنصة','سياسة الخصوصية','شروط تطبيق الهاتف والحاسوب','شروط الموقع والخدمات عبر الإنترنت','المدفوعات والإلغاء والاسترداد','الخطط والتراخيص والتجديد','اتفاقية الخدمات الرقمية والتطوير'],
    de:['Plattform-Nutzungsbedingungen','Datenschutzerklärung','Bedingungen für Mobil- und Desktop-App','Website- und Online-Dienste','Zahlungen, Stornierungen und Erstattungen','Pakete, Lizenzen und Verlängerungen','Vertrag über digitale Dienste und Entwicklung'],
    fr:['Conditions de la plateforme','Politique de confidentialité','Conditions de l’application mobile et ordinateur','Conditions du site et services en ligne','Paiements, annulations et remboursements','Offres, licences et renouvellements','Contrat de services numériques et développement'],
    es:['Términos de la plataforma','Política de privacidad','Condiciones de la aplicación móvil y de escritorio','Términos del sitio web y servicios en línea','Pagos, cancelaciones y reembolsos','Planes, licencias y renovaciones','Acuerdo de servicios digitales y desarrollo'],
    it:['Termini della piattaforma','Informativa sulla privacy','Termini dell’app mobile e desktop','Termini del sito web e servizi online','Pagamenti, cancellazioni e rimborsi','Piani, licenze e rinnovi','Accordo per servizi digitali e sviluppo'],
    pt:['Termos da plataforma','Política de privacidade','Termos da aplicação móvel e desktop','Termos do site e serviços online','Pagamentos, cancelamentos e reembolsos','Planos, licenças e renovações','Acordo de serviços digitais e desenvolvimento'],
    nl:['Gebruiksvoorwaarden platform','Privacyverklaring','Voorwaarden mobiele en desktopapp','Voorwaarden website en online diensten','Betalingen, annuleringen en terugbetalingen','Abonnementen, licenties en verlengingen','Overeenkomst digitale diensten en ontwikkeling'],
    sv:['Plattformens användarvillkor','Integritetspolicy','Villkor för mobil- och datorapp','Villkor för webbplats och onlinetjänster','Betalningar, avbokningar och återbetalningar','Planer, licenser och förnyelser','Avtal om digitala tjänster och utveckling'],
    no:['Plattformens brukervilkår','Personvernerklæring','Vilkår for mobil- og skrivebordsapp','Vilkår for nettsted og nettjenester','Betalinger, avbestilling og refusjon','Planer, lisenser og fornyelser','Avtale om digitale tjenester og utvikling'],
    da:['Platformens servicevilkår','Privatlivspolitik','Vilkår for mobil- og desktopapp','Vilkår for website og onlinetjenester','Betalinger, aflysninger og tilbagebetaling','Planer, licenser og fornyelser','Aftale om digitale tjenester og udvikling']
  };
  const ui = {
    en:{back:'Back to website',language:'Language',eyebrow:'NYIL · LEGAL INFORMATION',title:'Terms & Policies',intro:'Read the terms and policies relevant to NYIL\'s platform, applications, website, payments and services.',document:'Document',loading:'Loading document…',error:'This document is not available yet. Please try again later.',note:'Some documents contain blank fields for names, dates, amounts and other details that must be completed for a specific transaction or agreement.',home:'NYIL Home'},
    ps:{back:'وېب‌سایټ ته بېرته ستنېدل',language:'ژبه',eyebrow:'NYIL · حقوقي معلومات',title:'شرایط او تګلارې',intro:'د NYIL د پلېټفارم، اپلیکیشنونو، وېب‌سایټ، تادیاتو او خدمتونو اړوند شرایط ولولئ.',document:'سند',loading:'سند لوستل کېږي…',error:'دا سند اوس مهال شتون نه لري. وروسته بیا هڅه وکړئ.',note:'ځینې اسناد د نوم، نېټې، پیسو او نورو معلوماتو تش ځایونه لري چې د ځانګړې معاملې یا تړون لپاره باید بشپړ شي.',home:'د NYIL کورپاڼه'},
    fa:{back:'بازگشت به وب‌سایت',language:'زبان',eyebrow:'NYIL · اطلاعات حقوقی',title:'شرایط و سیاست‌ها',intro:'شرایط مربوط به پلتفرم، برنامه‌ها، وب‌سایت، پرداخت‌ها و خدمات NYIL را بخوانید.',document:'سند',loading:'در حال بارگذاری سند…',error:'این سند فعلاً در دسترس نیست. بعداً دوباره تلاش کنید.',note:'برخی اسناد دارای جای خالی برای نام، تاریخ، مبلغ و اطلاعات لازم برای هر معامله یا توافق هستند.',home:'صفحه اصلی NYIL'},
    ar:{back:'العودة إلى الموقع',language:'اللغة',eyebrow:'NYIL · معلومات قانونية',title:'الشروط والسياسات',intro:'اقرأ الشروط المتعلقة بمنصة NYIL وتطبيقاتها وموقعها ومدفوعاتها وخدماتها.',document:'المستند',loading:'جارٍ تحميل المستند…',error:'هذا المستند غير متاح حالياً. يرجى المحاولة لاحقاً.',note:'تحتوي بعض المستندات على حقول فارغة للاسم والتاريخ والمبلغ وغيرها من التفاصيل التي يجب إكمالها لكل معاملة أو اتفاق.',home:'الصفحة الرئيسية لـ NYIL'},
    de:{back:'Zurück zur Website',language:'Sprache',eyebrow:'NYIL · RECHTLICHE INFORMATIONEN',title:'Bedingungen & Richtlinien',intro:'Lesen Sie die Bedingungen für Plattform, Apps, Website, Zahlungen und Dienste von NYIL.',document:'Dokument',loading:'Dokument wird geladen…',error:'Dieses Dokument ist derzeit nicht verfügbar.',note:'Einige Dokumente enthalten Leerfelder für Namen, Daten, Beträge und weitere Angaben, die für einen konkreten Vorgang ergänzt werden müssen.',home:'NYIL Startseite'},
    fr:{back:'Retour au site',language:'Langue',eyebrow:'NYIL · INFORMATIONS JURIDIQUES',title:'Conditions et politiques',intro:'Consultez les conditions de la plateforme, des applications, du site, des paiements et des services NYIL.',document:'Document',loading:'Chargement du document…',error:'Ce document est momentanément indisponible.',note:'Certains documents comportent des champs à compléter pour les noms, dates, montants et autres détails propres à chaque opération.',home:'Accueil NYIL'},
    es:{back:'Volver al sitio web',language:'Idioma',eyebrow:'NYIL · INFORMACIÓN LEGAL',title:'Términos y políticas',intro:'Consulte los términos de la plataforma, aplicaciones, sitio web, pagos y servicios de NYIL.',document:'Documento',loading:'Cargando documento…',error:'Este documento no está disponible por el momento.',note:'Algunos documentos contienen campos en blanco para nombres, fechas, importes y otros datos que deben completarse para cada operación.',home:'Inicio de NYIL'},
    it:{back:'Torna al sito',language:'Lingua',eyebrow:'NYIL · INFORMAZIONI LEGALI',title:'Termini e politiche',intro:'Consulta i termini della piattaforma, delle app, del sito, dei pagamenti e dei servizi NYIL.',document:'Documento',loading:'Caricamento documento…',error:'Questo documento non è attualmente disponibile.',note:'Alcuni documenti contengono campi vuoti per nomi, date, importi e altri dettagli da completare per ogni operazione.',home:'Home NYIL'},
    pt:{back:'Voltar ao site',language:'Idioma',eyebrow:'NYIL · INFORMAÇÕES LEGAIS',title:'Termos e políticas',intro:'Consulte os termos da plataforma, aplicações, site, pagamentos e serviços NYIL.',document:'Documento',loading:'A carregar documento…',error:'Este documento não está disponível neste momento.',note:'Alguns documentos contêm campos em branco para nomes, datas, valores e outros dados que devem ser preenchidos em cada operação.',home:'Página inicial NYIL'},
    nl:{back:'Terug naar website',language:'Taal',eyebrow:'NYIL · JURIDISCHE INFORMATIE',title:'Voorwaarden en beleid',intro:'Lees de voorwaarden voor het NYIL-platform, apps, website, betalingen en diensten.',document:'Document',loading:'Document laden…',error:'Dit document is momenteel niet beschikbaar.',note:'Sommige documenten bevatten lege velden voor namen, datums, bedragen en andere gegevens die per overeenkomst moeten worden ingevuld.',home:'NYIL Home'},
    sv:{back:'Tillbaka till webbplatsen',language:'Språk',eyebrow:'NYIL · JURIDISK INFORMATION',title:'Villkor och policyer',intro:'Läs villkoren för NYIL:s plattform, appar, webbplats, betalningar och tjänster.',document:'Dokument',loading:'Läser in dokument…',error:'Dokumentet är inte tillgängligt just nu.',note:'Vissa dokument har tomma fält för namn, datum, belopp och andra uppgifter som måste fyllas i för varje avtal.',home:'NYIL startsida'},
    no:{back:'Tilbake til nettstedet',language:'Språk',eyebrow:'NYIL · JURIDISK INFORMASJON',title:'Vilkår og retningslinjer',intro:'Les vilkårene for NYILs plattform, apper, nettsted, betalinger og tjenester.',document:'Dokument',loading:'Laster dokument…',error:'Dokumentet er ikke tilgjengelig akkurat nå.',note:'Noen dokumenter har tomme felt for navn, datoer, beløp og andre opplysninger som må fylles inn for hver avtale.',home:'NYIL Hjem'},
    da:{back:'Tilbage til website',language:'Sprog',eyebrow:'NYIL · JURIDISK INFORMATION',title:'Vilkår og politikker',intro:'Læs vilkårene for NYILs platform, apps, website, betalinger og tjenester.',document:'Dokument',loading:'Indlæser dokument…',error:'Dokumentet er ikke tilgængeligt lige nu.',note:'Nogle dokumenter indeholder tomme felter til navne, datoer, beløb og andre oplysninger, som skal udfyldes for hver aftale.',home:'NYIL Forside'}
  };
  const languageSelect=document.getElementById('legalLanguage');
  const documentSelect=document.getElementById('legalDocument');
  const status=document.getElementById('legalStatus');
  const content=document.getElementById('legalDocumentContent');
  const title=document.getElementById('legalDocumentTitle');
  const text=document.getElementById('legalDocumentText');
  const effective=document.getElementById('legalEffective');
  const params=new URLSearchParams(location.search);
  let savedLanguage='en';
  try { savedLanguage=localStorage.getItem('nyil-language')||'en'; } catch {}
  let language=languages.includes(params.get('language'))?params.get('language'):savedLanguage;
  if(!languages.includes(language)) language='en';
  let documentId=documentIds.includes(params.get('document'))?params.get('document'):'platform';
  function setCopy(){
    const copy=ui[language]||ui.en;
    document.documentElement.lang=language;
    document.documentElement.dir=['ps','fa','ar'].includes(language)?'rtl':'ltr';
    document.querySelectorAll('[data-legal-ui]').forEach(node=>{const key=node.dataset.legalUi;if(copy[key])node.textContent=copy[key]});
    languageSelect.value=language;
    const options=documentLabels[language]||documentLabels.en;
    documentSelect.innerHTML='';
    documentIds.forEach((id,index)=>{const option=document.createElement('option');option.value=id;option.textContent=options[index];documentSelect.appendChild(option)});
    documentSelect.value=documentId;
  }
  async function loadDocument(){
    content.hidden=true;status.hidden=false;status.classList.remove('is-error');status.textContent=(ui[language]||ui.en).loading;
    const url=API_BASE+'/legal/'+encodeURIComponent(documentId)+'?language='+encodeURIComponent(language);
    try{
      const response=await fetch(url,{headers:{Accept:'application/json'}});
      const data=await response.json().catch(()=>null);
      if(!response.ok||!data||typeof data.content!=='string')throw new Error('unavailable');
      const labels=(documentLabels[language]||documentLabels.en);
      title.textContent=labels[documentIds.indexOf(documentId)];
      const fixedFields = {
        company_name: 'NYIL — Naseebullah Yaqini Invention Lab',
        app_name: 'NYIL Global Platform',
        website_url: 'https://nyil-business-website.pages.dev',
        support_email: 'nyilapps2026@gmail.com'
      };
      text.textContent=data.content.replace(/\{\{([a-z0-9_]+)\}\}/gi,(_match,key)=>fixedFields[key]||'________________');
      effective.textContent=data.updatedAt?new Date(data.updatedAt).toLocaleDateString(language):'';
      status.hidden=true;content.hidden=false;
      const next=new URL(location.href);next.searchParams.set('document',documentId);next.searchParams.set('language',language);history.replaceState({},'',next);
    }catch{
      status.hidden=false;status.classList.add('is-error');status.textContent=(ui[language]||ui.en).error;
    }
  }
  languages.forEach(code=>{const option=document.createElement('option');option.value=code;option.textContent=languageNames[code];languageSelect.appendChild(option)});
  setCopy();void loadDocument();
  languageSelect.addEventListener('change',()=>{language=languageSelect.value;try{localStorage.setItem('nyil-language',language)}catch{}setCopy();void loadDocument()});
  documentSelect.addEventListener('change',()=>{documentId=documentSelect.value;void loadDocument()});
})();
