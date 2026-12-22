import { useEffect, useState } from 'react'
import './GlobalPlatformPortalControl.css'

type PortalImage = { url: string; alt?: string }
type PortalVideo = { url: string; name: string }
type SitePage = { page_key: string; content: Record<string, any>; published: boolean; updated_at: string }
type Request = (path: string, init?: RequestInit) => Promise<any>

const slots = [
  { key: 'hero', title: 'Portal hero image', ps: 'د Portal د سر اصلي انځور', note: 'Main visual at the top of the public Global Platform Portal.' },
  { key: 'overview', title: 'Platform overview', ps: 'د پلاتفورم د پېژندنې انځور', note: 'Image gallery in the platform introduction section.' },
  { key: 'administration', title: 'Administration & governance', ps: 'اداره او حاکمیت', note: 'Image for the Administration module card.' },
  { key: 'commerce', title: 'Commerce & sales', ps: 'سوداګري او پلور', note: 'Image for the Commerce and Sales module card.' },
  { key: 'finance', title: 'Finance & accounting', ps: 'مالي چارې او محاسبه', note: 'Image for the Finance module card.' },
  { key: 'banking', title: 'Banking & payments', ps: 'بانکي چارې او تادیات', note: 'Image for the Banking and Payments module card.' },
  { key: 'hr', title: 'Human resources', ps: 'بشري سرچینې', note: 'Image for the Human Resources module card.' },
  { key: 'inventory', title: 'Inventory & procurement', ps: 'زېرمتون او تدارکات', note: 'Image for the Inventory and Procurement module card.' },
  { key: 'projects', title: 'Projects & operations', ps: 'پروژې او عملیات', note: 'Image for the Projects and Operations module card.' },
  { key: 'documents', title: 'Documents & records', ps: 'اسناد او ریکارډونه', note: 'Image for the Documents module card.' },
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
  const [rotationSeconds, setRotationSeconds] = useState<number | ''>(5)
  const [video, setVideo] = useState<PortalVideo | null>(null)
  const [uploading, setUploading] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    setImages(readPortalImages(page))
    const savedHero = page?.content?.nyil_media?.hero
    const savedHeroImages = Array.isArray(savedHero?.images) ? savedHero.images.filter((item: any) => item && typeof item.url === 'string' && item.url.startsWith('https://')).map((item: any) => ({ url: item.url, alt: item.name || 'NYIL Global Platform' })) : []
    setHeroImages(savedHeroImages)
    const savedRotation = Number(savedHero?.rotation_seconds)
    setRotationSeconds(Number.isFinite(savedRotation) && savedRotation >= 1 && savedRotation <= 3600 ? Math.round(savedRotation) : 5)
    const savedVideo = page?.content?.nyil_media?.video
    setVideo(savedVideo && typeof savedVideo.url === 'string' && savedVideo.url.startsWith('https://') ? { url: savedVideo.url, name: savedVideo.name || 'NYIL Global Platform overview' } : null)
  }, [page?.updated_at])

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
      setVideo({ url: result.url, name: file.name.replace(/\\.[^.]+$/, '') || 'NYIL Global Platform overview' })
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
          images: slot.key === 'hero' ? heroImages.map(item => ({ url: item.url, name: item.alt?.trim() || slot.title })) : asset?.url ? [{ url: asset.url, name: asset.alt?.trim() || slot.title }] : [],
          ...(slot.key === 'hero' ? { rotation_seconds: Math.min(3600, Math.max(1, Math.round(Number(rotationSeconds) || 5))) } : {}),
        }
      }
      nyil_media.video = video?.url ? { url: video.url, name: video.name.trim() || 'NYIL Global Platform overview' } : null
      const content = { ...existingContent, nyil_media }
      const result = await request('/admin/content/global-platform', {
        method: 'PUT',
        body: JSON.stringify({ content, published: true }),
      })
      const saved = result.page ?? { page_key: 'global-platform', content, published: true, updated_at: new Date().toISOString() }
      onSaved(saved)
      setMessage('Portal images saved and published successfully.')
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
          <h2>Global Platform Portal Image Manager</h2>
          <p>Manage the hero, overview and module images displayed on the public Global Platform Portal. Changes appear after you save and publish.</p>
        </div>
        <button className="btn primary" onClick={() => void save()} disabled={saving || uploading !== null}>
          <span aria-hidden="true">✓</span> {saving ? 'Saving…' : 'Save & publish'}
        </button>
      </div>
      <div className="gpp-control-note"><span aria-hidden="true">↑</span><span>Portal images use the existing NYIL media storage. Uploading an image does not publish it until you save the settings.</span></div>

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
              <div className="gpp-image-head"><div><strong>{slot.title}</strong><small>{slot.ps}</small></div><span>{slot.key === 'hero' ? 'HERO' : slot.key === 'overview' ? 'OVERVIEW' : 'MODULE'}</span></div>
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
      <div className="gpp-save-bottom"><span>{Object.values(images).filter(item => item?.url).length} image slots configured{video?.url ? ' · Overview video ready' : ''}</span><button className="btn primary" onClick={() => void save()} disabled={saving || uploading !== null}><span aria-hidden="true">✓</span>{saving ? 'Saving…' : 'Save & publish portal images'}</button></div>
    </section>
  )
}
