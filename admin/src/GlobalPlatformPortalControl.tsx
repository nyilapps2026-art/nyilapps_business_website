import { useEffect, useState } from 'react'
import './GlobalPlatformPortalControl.css'

type PortalImage = { url: string; alt?: string }
type PortalVideo = { url: string; name: string }
type SitePage = { page_key: string; content: Record<string, any>; published: boolean; updated_at: string }
type Request = (path: string, init?: RequestInit) => Promise<any>
type Localized = Record<string, string>
const editorLanguages = [
  ['en','English'],['ps','پښتو'],['fa','دری'],['ar','العربية'],['de','Deutsch'],['fr','Français'],['es','Español'],['it','Italiano'],['pt','Português'],['nl','Nederlands'],
] as const
const moduleKeys = ['administration','commerce','finance','banking','hr','inventory','projects','documents','reports','security']
const moduleLabels = ['Administration & governance','Commerce & sales','Finance & accounting','Banking & payments','Human resources','Inventory & procurement','Projects & operations','Documents & contracts','Reports & dashboards','Security & permissions']
const localized = (value: unknown): Localized => typeof value === 'string' ? { en: value } : value && typeof value === 'object' ? value as Localized : {}

const slots = [
  { key: 'hero', title: 'Global Platform main hero image', ps: 'د نړیوال پلاتفورم اصلي انځور', note: 'Main visual at the top of the NYIL Global Platform product section.' },
  { key: 'overview', title: 'Platform overview', ps: 'د پلاتفورم د پېژندنې انځور', note: 'Image gallery in the platform introduction section.' },
  { key: 'web', title: 'Web platform experience', ps: 'د وېب پلاتفورم تجربه', note: 'Screenshot or illustration for the NYIL Global Platform Web edition.' },
  { key: 'desktop', title: 'Windows desktop experience', ps: 'د وینډوز ډیسکتاپ تجربه', note: 'Screenshot or illustration for the NYIL Global Platform Desktop edition.' },
  { key: 'portal', title: 'NYIL Global Platform Portal image', ps: 'د NYIL Global Platform Portal انځور', note: 'Main visual for the independent NYIL Global Platform Portal section on the public website.' },
  { key: 'administration', title: 'Administration & governance', ps: 'اداره او حاکمیت', note: 'Image for the Administration module card.' },
  { key: 'commerce', title: 'Commerce & sales', ps: 'سوداګري او پلور', note: 'Image for the Commerce and Sales module card.' },
  { key: 'finance', title: 'Finance & accounting', ps: 'مالي چارې او محاسبه', note: 'Image for the Finance module card.' },
  { key: 'banking', title: 'Banking & payments', ps: 'بانکي چارې او تادیات', note: 'Image for the Banking and Payments module card.' },
  { key: 'hr', title: 'Human resources', ps: 'بشري سرچینې', note: 'Image for the Human Resources module card.' },
  { key: 'inventory', title: 'Inventory & procurement', ps: 'زېرمتون او تدارکات', note: 'Image for the Inventory and Procurement module card.' },
  { key: 'projects', title: 'Projects & operations', ps: 'پروژې او عملیات', note: 'Image for the Projects and Operations module card.' },
  { key: 'documents', title: 'Documents & records', ps: 'اسناد او ریکارډونه', note: 'Image for the Documents module card.' },
  { key: 'reports', title: 'Reports & dashboards', ps: 'راپورونه او ډشبورډونه', note: 'Image for the Reports and Dashboards module card.' },
  { key: 'security', title: 'Security & permissions', ps: 'امنیت او اجازې', note: 'Image for the Security and Permissions module card.' },
]

function readPortalImages(page?: SitePage): Record<string, PortalImage> {
  const media = page?.content?.nyil_media ?? {}
  const result: Record<string, PortalImage> = {}
  for (const slot of slots) {
    const images = Array.isArray(media[slot.key]?.images) ? media[slot.key].images : []
    const first = images.find((item: any) => item && typeof item.url === 'string' && item.url.startsWith('https://'))
    if (first) result[slot.key] = { url: first.url, alt: first.name || slot.title }
  }
  return result
}

export default function GlobalPlatformPortalControl({ request, sitePages, onSaved }: {
  request: Request
  sitePages: SitePage[]
  onSaved: (page: SitePage) => void
}) {
  const page = sitePages.find(item => item.page_key === 'global-platform')
  const [images, setImages] = useState<Record<string, PortalImage>>({})
  const [heroImages, setHeroImages] = useState<PortalImage[]>([])
  const [overviewImages, setOverviewImages] = useState<PortalImage[]>([])
  const [rotationSeconds, setRotationSeconds] = useState<number | ''>(5)
  const [video, setVideo] = useState<PortalVideo | null>(null)
  const [uploading, setUploading] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [contentLanguage, setContentLanguage] = useState('en')
  const [contentArea, setContentArea] = useState<'overview'|'modules'|'web'|'desktop'>('overview')
  const [selectedModule, setSelectedModule] = useState(0)
  const [contentForm, setContentForm] = useState<Record<string, any>>({ introduction: {}, importance: {}, useCases: {}, gettingStarted: {}, modules: moduleKeys.map(key => ({ key, title: {}, summary: {}, description: {}, usage: {} })), web: { title: {}, summary: {}, description: {}, usage: {} }, desktop: { title: {}, summary: {}, description: {}, usage: {} } })

  useEffect(() => {
    const existing = page?.content ?? {}
    const savedModules = Array.isArray(existing.modules) ? existing.modules : []
    setContentForm({
      introduction: localized(existing.introduction),
      importance: localized(existing.importance),
      useCases: localized(existing.useCases),
      gettingStarted: localized(existing.gettingStarted),
      modules: moduleKeys.map((key, index) => {
        const saved = savedModules[index] ?? {}
        return { ...saved, key, title: localized(saved.title), summary: localized(saved.summary), description: localized(saved.description), usage: localized(saved.usage) }
      }),
      web: { ...(existing.web ?? {}), title: localized(existing.web?.title), summary: localized(existing.web?.summary), description: localized(existing.web?.description), usage: localized(existing.web?.usage) },
      desktop: { ...(existing.desktop ?? {}), title: localized(existing.desktop?.title), summary: localized(existing.desktop?.summary), description: localized(existing.desktop?.description), usage: localized(existing.desktop?.usage) },
    })
    setImages(readPortalImages(page))
    const savedOverview = page?.content?.nyil_media?.overview
    const savedOverviewImages = Array.isArray(savedOverview?.images) ? savedOverview.images.filter((item: any) => item && typeof item.url === 'string' && item.url.startsWith('https://')).map((item: any) => ({ url: item.url, alt: item.name || 'NYIL Global Platform overview' })) : []
    setOverviewImages(savedOverviewImages)
    const savedHero = page?.content?.nyil_media?.hero
    const savedHeroImages = Array.isArray(savedHero?.images) ? savedHero.images.filter((item: any) => item && typeof item.url === 'string' && item.url.startsWith('https://')).map((item: any) => ({ url: item.url, alt: item.name || 'NYIL Global Platform' })) : []
    setHeroImages(savedHeroImages)
    const savedRotation = Number(savedHero?.rotation_seconds)
    setRotationSeconds(Number.isFinite(savedRotation) && savedRotation >= 1 && savedRotation <= 3600 ? Math.round(savedRotation) : 5)
    const savedVideo = page?.content?.nyil_media?.video
    setVideo(savedVideo && typeof savedVideo.url === 'string' && savedVideo.url.startsWith('https://') ? { url: savedVideo.url, name: savedVideo.name || 'NYIL Global Platform overview' } : null)
  }, [page?.updated_at])

  const updateLocalized = (field: string, value: string) => setContentForm(current => ({ ...current, [field]: { ...(current[field] ?? {}), [contentLanguage]: value } }))
  const updateModuleLocalized = (field: string, value: string) => setContentForm(current => ({
    ...current,
    modules: current.modules.map((module: any, index: number) => index === selectedModule ? { ...module, [field]: { ...(module[field] ?? {}), [contentLanguage]: value } } : module),
  }))
  const updateEditionLocalized = (edition: 'web'|'desktop', field: string, value: string) => setContentForm(current => ({
    ...current,
    [edition]: { ...current[edition], [field]: { ...(current[edition]?.[field] ?? {}), [contentLanguage]: value } },
  }))

  const upload = async (key: string, file?: File) => {
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) {
      setMessage('Please choose a JPEG, PNG, WebP or AVIF image.')
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      setMessage('Each image must be 8 MB or smaller.')
      return
    }
    setUploading(key)
    setMessage('')
    try {
      const result = await request('/admin/uploads', {
        method: 'POST',
        body: file,
        headers: { 'Content-Type': file.type, 'X-NYIL-MEDIA-SCOPE': 'global-platform', 'X-Upload-Size': String(file.size) },
      })
      setImages(current => ({ ...current, [key]: { url: result.url, alt: current[key]?.alt || file.name.replace(/\.[^.]+$/, '') } }))
      setMessage('Image uploaded. Save the portal settings to publish it.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Image upload failed.')
    } finally {
      setUploading(null)
    }
  }


  const uploadHeroImages = async (files: File[]) => {
    if (!files.length) return
    const selected = files
    const invalid = selected.find(file => !['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type) || file.size > 8 * 1024 * 1024)
    if (invalid) { setMessage('Choose JPEG, PNG, WebP or AVIF images, each 8 MB or smaller.'); return }
    setUploading('hero'); setMessage('')
    try {
      const uploaded = await Promise.all(selected.map(async file => {
        const result = await request('/admin/uploads', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'X-NYIL-MEDIA-SCOPE': 'global-platform', 'X-Upload-Size': String(file.size) } })
        return { url: result.url, alt: file.name.replace(/\.[^.]+$/, '') || 'NYIL Global Platform' }
      }))
      setHeroImages(current => [...current, ...uploaded])
      setMessage(uploaded.length + ' hero image(s) uploaded. Save & publish to activate the slideshow.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Hero images upload failed.') }
    finally { setUploading(null) }
  }
  const uploadOverviewImages = async (files: File[]) => {
    if (!files.length) return
    const invalid = files.find(file => !['image/jpeg','image/png','image/webp','image/avif'].includes(file.type) || file.size > 8 * 1024 * 1024)
    if (invalid) { setMessage('Choose JPEG, PNG, WebP or AVIF images, each 8 MB or smaller.'); return }
    setUploading('overview')
    setMessage('')
    try {
      const uploaded = await Promise.all(files.map(async file => {
        const result = await request('/admin/uploads', { method: 'POST', body: file, headers: { 'Content-Type': file.type, 'X-NYIL-Media-SCOPE': 'global-platform', 'X-Upload-Size': String(file.size) } })
        return { url: result.url, alt: file.name.replace(/\.[^.]+$/, '') || 'NYIL Global Platform overview' }
      }))
      setOverviewImages(current => [...current, ...uploaded])
      setMessage(uploaded.length + ' overview image(s) uploaded. Save & publish to update the public gallery.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Overview images upload failed.') }
    finally { setUploading(null) }
  }

  const uploadVideo = async (file?: File) => {
    if (!file) return
    const allowed = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v']
    if (!allowed.includes(file.type)) {
      setMessage('Please choose an MP4, WebM or MOV video.')
      return
    }
    if (file.size > 100 * 1024 * 1024) {
      setMessage('The video must be 100 MB or smaller.')
      return
    }
    setUploading('video')
    setMessage('')
    try {
      const result = await request('/admin/uploads', {
        method: 'POST',
        body: file,
        headers: { 'Content-Type': file.type, 'X-NYIL-MEDIA-SCOPE': 'global-platform', 'X-Upload-Size': String(file.size) },
      })
      setVideo({ url: result.url, name: file.name.replace(/\.[^.]+$/, '') || 'NYIL Global Platform overview' })
      setMessage('Video uploaded. Save & publish to display it on the public portal.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Video upload failed.')
    } finally {
      setUploading(null)
    }
  }

  const save = async () => {
    setSaving(true)
    setMessage('')
    try {
      const existingContent = page?.content ?? {}
      const existingMedia = existingContent.nyil_media ?? {}
      const nyil_media = { ...existingMedia }
      for (const slot of slots) {
        const asset = images[slot.key]
        nyil_media[slot.key] = {
          ...(existingMedia[slot.key] ?? {}),
          images: slot.key === 'hero' ? heroImages.map(item => ({ url: item.url, name: item.alt?.trim() || slot.title })) : slot.key === 'overview' ? overviewImages.map(item => ({ url: item.url, name: item.alt?.trim() || slot.title })) : asset?.url ? [{ url: asset.url, name: asset.alt?.trim() || slot.title }] : [],
          ...(slot.key === 'hero' ? { rotation_seconds: Math.min(3600, Math.max(1, Math.round(Number(rotationSeconds) || 5))) } : {}),
        }
      }
      nyil_media.video = video?.url ? { url: video.url, name: video.name.trim() || 'NYIL Global Platform overview' } : null
      const content = { ...existingContent, ...contentForm, modules: moduleKeys.map((key, index) => ({ ...(contentForm.modules?.[index] ?? {}), key })), nyil_media }
      const result = await request('/admin/content/global-platform', {
        method: 'PUT',
        body: JSON.stringify({ content, published: true }),
      })
      const saved = result.page ?? { page_key: 'global-platform', content, published: true, updated_at: new Date().toISOString() }
      onSaved(saved)
      setMessage('Platform descriptions, instructions and media saved and published successfully.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Portal settings could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="panel page-panel gpp-control">
      <div className="panel-title">
        <div>
          <span className="overline">NYIL · GLOBAL PLATFORM</span>
          <h2>NYIL Global Platform — Content & Media Manager</h2>
          <p>Write and publish the complete platform introduction, module explanations, practical usage instructions, Web and Windows Desktop guides, images and walkthrough video in 10 languages.</p>
        </div>
        <button className="btn primary" onClick={() => void save()} disabled={saving || uploading !== null}>
          <span aria-hidden="true">✓</span> {saving ? 'Saving…' : 'Save & publish all content'}
        </button>
      </div>
      <div className="gpp-control-note"><span aria-hidden="true">✦</span><span>All public descriptions are managed here. Select a language, edit the content, add matching images below, then use Save & publish all content. Unfilled language fields continue to use the website's built-in translations.</span></div>

      <section className="gpp-editions-hub" aria-label="NYIL Global Platform editions">
        <div className="gpp-editions-heading">
          <div><span>THREE CONNECTED EXPERIENCES</span><h3>NYIL Global Platform — درې جلا، خو تړلې برخې</h3><p>هره برخه ځانګړی هدف لري: د ورځني کار وېب چاپېریال، د کمپیوټر ډیسکتاپ اپلېکېشن، او عامه پورټل چې خلک پلاتفورم پېژني او له NYIL سره اړیکه نیسي.</p></div>
          <div className="gpp-editions-count"><strong>03</strong><small>EDITIONS</small></div>
        </div>
        <div className="gpp-edition-cards">
          <article className="gpp-edition-card gpp-edition-web">
            <div className="gpp-edition-icon" aria-hidden="true">⌘</div><span className="gpp-edition-kicker">01 · WORKSPACE</span>
            <h4>NYIL Global Platform Web</h4><p>د براوزر له لارې د ادارې اصلي کاري چاپېریال. مجاز کاروونکي د شرکتونو، څانګو، ماډیولونو او معلوماتو سره د وېب له لارې کار کوي.</p>
            <ul><li>له ملاتړ شوي براوزر څخه لاسرسی</li><li>د ادارې ماډیولونه او ګډ کاري بهیرونه</li><li>د انټرنېټ له لارې د معلوماتو همغږي</li></ul>
            <span className="gpp-edition-status">WEB EDITION</span>
          </article>
          <article className="gpp-edition-card gpp-edition-desktop">
            <div className="gpp-edition-icon" aria-hidden="true">▣</div><span className="gpp-edition-kicker">02 · WINDOWS APP</span>
            <h4>NYIL Global Platform Desktop</h4><p>د وینډوز لپاره د نصبېدونکي اپلېکېشن تجربه؛ د کمپیوټر له ډیسکتاپ څخه د ورځني کار لپاره ځانګړی چاپېریال.</p>
            <ul><li>په وینډوز کمپیوټر کې نصب</li><li>د ډیسکتاپ لپاره ځانګړی کاري انترفېس</li><li>همغږي او افلاین امکانات د رسمي خپرونې له مخې</li></ul>
            <span className="gpp-edition-status">DESKTOP EDITION</span>
          </article>
          <article className="gpp-edition-card gpp-edition-portal">
            <div className="gpp-edition-icon" aria-hidden="true">◎</div><span className="gpp-edition-kicker">03 · PUBLIC WEBSITE</span>
            <h4>NYIL Global Platform Portal</h4><p>عامه پېژندنیز پورټل؛ لیدونکي پکې د پلاتفورم موخه، ټول ماډیولونه، د Web او Desktop نسخې، د استعمال لارښودونه، انځورونه او ویډیو ګوري او د علاقې یا ډیمو غوښتنه ثبتوي.</p>
            <ul><li>عامه پېژندنه او بشپړ تشریحات</li><li>د Web او Desktop نسخو پرتله او لارښوونې</li><li>د علاقې ثبت، د ډیمو غوښتنه او اړیکه</li></ul>
            <a className="gpp-portal-launch" href="https://nyil-business-website.pages.dev/global-platform.html" target="_blank" rel="noopener noreferrer"><span>عامه پورټل پرانیزئ</span><span aria-hidden="true">↗</span></a>
            <span className="gpp-edition-status">PUBLIC · VISITOR ACCESS</span>
          </article>
        </div>
        <div className="gpp-editions-foot"><span aria-hidden="true">✦</span><p><strong>د عامه پورټل د محتوا مدیریت:</strong> لاندې تشریحات، ژباړې، د ماډیولونو لارښودونه، انځورونه او ویډیو چې دلته یې اداره کوئ، د عامه پورټل په پاڼه کې خپرېږي. د بدلونونو له خپرولو وروسته پورټل پرانیزئ او پایله وګورئ.</p></div>
      </section>

      <section className="gpp-content-editor">
        <div className="gpp-editor-heading"><div><strong>Platform explanations & user guides</strong><small>د پلاتفورم تشریحات او د استعمال لارښودونه</small></div><span>10 LANGUAGES</span></div>
        <div className="gpp-editor-toolbar">
          <div className="gpp-editor-tabs">
            {([['overview','Introduction'],['modules','10 modules'],['web','Web platform'],['desktop','Windows desktop']] as const).map(([key,label]) => <button type="button" key={key} className={contentArea===key?'active':''} onClick={() => setContentArea(key)}>{label}</button>)}
          </div>
          <label className="gpp-language-picker">Editing language<select value={contentLanguage} onChange={event => setContentLanguage(event.target.value)}>{editorLanguages.map(([code,label]) => <option key={code} value={code}>{label}</option>)}</select></label>
        </div>

        {contentArea === 'overview' && <div className="gpp-content-fields">
          <label>Complete platform introduction<textarea rows={5} value={contentForm.introduction?.[contentLanguage] ?? ''} onChange={event => updateLocalized('introduction',event.target.value)} placeholder="Explain what NYIL Global Platform is, who it serves and how its modules work together."/></label>
          <label>Importance, benefits and business value<textarea rows={5} value={contentForm.importance?.[contentLanguage] ?? ''} onChange={event => updateLocalized('importance',event.target.value)} placeholder="Describe the value: connected data, visibility, controls, traceability and reduced duplicate work."/></label>
          <label>Where it can be used<textarea rows={5} value={contentForm.useCases?.[contentLanguage] ?? ''} onChange={event => updateLocalized('useCases',event.target.value)} placeholder={'One use case per line. Separate the environment and benefit with |\nCompanies | Coordinate departments, finance and operations\nRetail | Connect sales, stock and procurement'}/><small>One row per line: Environment | How the platform helps.</small></label>
          <label>Getting started — practical usage guide<textarea rows={6} value={contentForm.gettingStarted?.[contentLanguage] ?? ''} onChange={event => updateLocalized('gettingStarted',event.target.value)} placeholder="Explain the steps from organization registration and workspace setup to choosing modules, adding records, assigning access and reviewing reports."/></label>
        </div>}

        {contentArea === 'modules' && <div className="gpp-content-fields">
          <label>Choose module<select value={selectedModule} onChange={event => setSelectedModule(Number(event.target.value))}>{moduleLabels.map((label,index)=><option key={moduleKeys[index]} value={index}>{String(index+1).padStart(2,'0')} · {label}</option>)}</select></label>
          <label>Module title<input value={contentForm.modules?.[selectedModule]?.title?.[contentLanguage] ?? ''} onChange={event => updateModuleLocalized('title',event.target.value)} placeholder={moduleLabels[selectedModule]}/></label>
          <label>Short card summary<textarea rows={2} value={contentForm.modules?.[selectedModule]?.summary?.[contentLanguage] ?? ''} onChange={event => updateModuleLocalized('summary',event.target.value)} placeholder="A concise summary displayed on the module card."/></label>
          <label>Complete explanation<textarea rows={7} value={contentForm.modules?.[selectedModule]?.description?.[contentLanguage] ?? ''} onChange={event => updateModuleLocalized('description',event.target.value)} placeholder="Explain the purpose, key functions, records, workflow, outputs and how this module connects to other modules."/></label>
          <label>How to use this module — step by step<textarea rows={7} value={contentForm.modules?.[selectedModule]?.usage?.[contentLanguage] ?? ''} onChange={event => updateModuleLocalized('usage',event.target.value)} placeholder={'1. Open the module and select your company.\n2. Set up the required records.\n3. Enter and review information.\n4. Submit approvals and monitor results.'}/></label>
        </div>}

        {(contentArea === 'web' || contentArea === 'desktop') && <div className="gpp-content-fields">
          <label>{contentArea === 'web' ? 'Web platform title' : 'Windows desktop title'}<input value={contentForm[contentArea]?.title?.[contentLanguage] ?? ''} onChange={event => updateEditionLocalized(contentArea,'title',event.target.value)} placeholder={contentArea === 'web' ? 'NYIL Global Platform Web' : 'NYIL Global Platform Desktop'}/></label>
          <label>Short description<textarea rows={3} value={contentForm[contentArea]?.summary?.[contentLanguage] ?? ''} onChange={event => updateEditionLocalized(contentArea,'summary',event.target.value)} placeholder="Describe this edition and the users it is designed for."/></label>
          <label>Complete edition explanation<textarea rows={6} value={contentForm[contentArea]?.description?.[contentLanguage] ?? ''} onChange={event => updateEditionLocalized(contentArea,'description',event.target.value)} placeholder="Explain access, setup, supported devices, connectivity, data handling and the main capabilities of this edition."/></label>
          <label>How to use this edition<textarea rows={7} value={contentForm[contentArea]?.usage?.[contentLanguage] ?? ''} onChange={event => updateEditionLocalized(contentArea,'usage',event.target.value)} placeholder={contentArea === 'web' ? '1. Open the platform website in a supported browser.\n2. Sign in with your authorized account.\n3. Choose your workspace and module.\n4. Work with records and sync changes.' : '1. Download the official Windows installer when released.\n2. Install and open the application.\n3. Sign in and connect the organization workspace.\n4. Configure local/offline settings and sync when online.'}/></label>
        </div>}
        <div className="gpp-editor-footer"><span>Language: {editorLanguages.find(([code])=>code===contentLanguage)?.[1]} · {contentArea==='modules' ? moduleLabels[selectedModule] : contentArea==='overview' ? 'Platform overview' : contentArea==='web' ? 'Web edition' : 'Windows desktop edition'}</span><span>Changes are saved together with media below.</span></div>
      </section>

      <div className="gpp-video-card">
        <div className="gpp-image-head"><div><strong>Complete system walkthrough video</strong><small>د ټول سیسټم د تشریح ویډیو</small></div><span>VIDEO</span></div>
        {video?.url ? <video className="gpp-video-preview" src={video.url} controls preload="metadata" /> : <div className="gpp-placeholder gpp-video-placeholder"><span aria-hidden="true">▶</span><span>No overview video selected</span></div>}
        <label className="gpp-upload"><span aria-hidden="true">↑</span>{uploading === 'video' ? 'Uploading video…' : video?.url ? 'Replace video' : 'Upload system video'}
          <input type="file" accept="video/mp4,video/webm,video/quicktime,video/x-m4v" hidden disabled={uploading !== null} onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void uploadVideo(file) }}/>
        </label>
        {video?.url && <button className="gpp-remove" type="button" onClick={() => setVideo(null)}><span aria-hidden="true">×</span> Remove video</button>}
        <p>Upload one MP4, WebM or MOV file (maximum 100 MB). It will appear in a dedicated video section on the public Global Platform Portal after publishing.</p>
      </div>
      <div className="gpp-image-grid">
        {slots.map(slot => {
          const asset = images[slot.key]
          return (
            <article className="gpp-image-card" key={slot.key}>
              <div className="gpp-image-head"><div><strong>{slot.title}</strong><small>{slot.ps}</small></div><span>{slot.key === 'hero' ? 'HERO' : slot.key === 'overview' ? 'OVERVIEW' : slot.key === 'portal' ? 'PORTAL' : 'MODULE'}</span></div>
              {slot.key === 'hero' ? (
                <>
                  <div className="gpp-hero-gallery">
                    {heroImages.length ? heroImages.map((item, index) => <div className="gpp-hero-thumb" key={item.url}>
                      <img src={item.url} alt={item.alt || 'Hero image ' + (index + 1)}/>
                      <span>Image {index + 1}</span>
                      <button type="button" aria-label={'Remove hero image ' + (index + 1)} onClick={() => setHeroImages(current => current.filter((_, itemIndex) => itemIndex !== index))}>×</button>
                    </div>) : <div className="gpp-placeholder"><span aria-hidden="true">▧</span><span>No hero images selected</span></div>}
                  </div>
                  <label className="gpp-upload"><span aria-hidden="true">↑</span>{uploading === 'hero' ? 'Uploading images…' : 'Add multiple hero images'}
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple hidden disabled={uploading !== null} onChange={event => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ''; void uploadHeroImages(files) }}/>
                  </label>
                  <label className="gpp-rotation-label">Automatic image change interval
                    <span><input type="number" min="1" max="3600" step="1" value={rotationSeconds} placeholder="5" onChange={event => { const value = event.target.value; setRotationSeconds(value === '' ? '' : Math.min(3600, Math.max(1, Number(value)))) }}/> seconds</span>
                  </label>
                  <p>Upload several images. The public portal rotates through them automatically. Set 1–3600 seconds per image.</p>
                </>
              ) : slot.key === 'overview' ? (
                <>
                  <div className="gpp-hero-gallery">{overviewImages.length ? overviewImages.map((item,index)=><div className="gpp-hero-thumb" key={item.url}><img src={item.url} alt={item.alt || 'Overview image '+(index+1)}/><span>Gallery image {index+1}</span><button type="button" aria-label={'Remove overview image '+(index+1)} onClick={()=>setOverviewImages(current=>current.filter((_,itemIndex)=>itemIndex!==index))}>×</button></div>) : <div className="gpp-placeholder"><span aria-hidden="true">▧</span><span>No overview gallery images selected</span></div>}</div>
                  <label className="gpp-upload"><span aria-hidden="true">↑</span>{uploading === 'overview' ? 'Uploading images…' : 'Add overview gallery images'}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple hidden disabled={uploading !== null} onChange={event=>{const files=Array.from(event.currentTarget.files??[]);event.currentTarget.value='';void uploadOverviewImages(files)}}/></label>
                  <p>Upload multiple images for the public introduction gallery. Remove individual images here, then save and publish.</p>
                </>
              ) : (
                <>
                  {asset?.url ? <img className="gpp-preview" src={asset.url} alt={asset.alt || slot.title}/> : <div className="gpp-placeholder"><span aria-hidden="true">▧</span><span>No image selected</span></div>}
                  <label className="gpp-upload"><span aria-hidden="true">↑</span>{uploading === slot.key ? 'Uploading…' : asset?.url ? 'Replace image' : 'Upload image'}
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden disabled={uploading !== null} onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void upload(slot.key, file) }}/>
                  </label>
                  {asset?.url && <><label className="gpp-alt-label">Image description<input value={asset.alt ?? ''} maxLength={180} onChange={event => setImages(current => ({ ...current, [slot.key]: { ...current[slot.key], alt: event.target.value } }))} placeholder="Describe this image for accessibility"/></label><button className="gpp-remove" type="button" onClick={() => setImages(current => { const next = { ...current }; delete next[slot.key]; return next })}><span aria-hidden="true">×</span> Remove image</button></>}
                </>
              )}
              <p>{slot.note}</p>
            </article>
          )
        })}
      </div>
      {message && <div className="gpp-message"><span aria-hidden="true">✓</span>{message}</div>}
      <div className="gpp-save-bottom"><span>{Object.values(images).filter(item => item?.url).length + heroImages.length + overviewImages.length} image assets configured{video?.url ? ' · Overview video ready' : ''}</span><button className="btn primary" onClick={() => void save()} disabled={saving || uploading !== null}><span aria-hidden="true">✓</span>{saving ? 'Saving…' : 'Save & publish portal images'}</button></div>
    </section>
  )
}
