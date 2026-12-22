import { useEffect, useState } from 'react'
import './GlobalPlatformPortalControl.css'

type PortalImage = { url: string; alt?: string }
type SitePage = { page_key: string; content: Record<string, any>; published: boolean; updated_at: string }
type Request = (path: string, init?: RequestInit) => Promise<any>

const slots = [
  { key: 'hero', title: 'Hero image', ps: 'د مخکینۍ برخې اصلي انځور', note: 'Main visual at the top of the public portal.' },
  { key: 'businessSuite', title: 'NYIL Business Suite', ps: 'د Business Suite انځور', note: 'Product card image for Business Suite.' },
  { key: 'marketSales', title: 'NYIL Market & Sales', ps: 'د Market & Sales انځور', note: 'Product card image for Market & Sales.' },
  { key: 'finance', title: 'NYIL Finance', ps: 'د Finance انځور', note: 'Product card image for NYIL Finance.' },
  { key: 'platform', title: 'Platform overview', ps: 'د پلاتفورم د پېژندنې انځور', note: 'Main image in the platform introduction section.' },
  { key: 'editionDesktop', title: 'Windows Desktop package', ps: 'د Windows Desktop پکیج انځور', note: 'Image for package 01.' },
  { key: 'editionShared', title: 'Web + Desktop package', ps: 'د Web + Desktop پکیج انځور', note: 'Image for package 02.' },
  { key: 'editionPrivate', title: 'Private Infrastructure package', ps: 'د خصوصي زېربنا پکیج انځور', note: 'Image for package 03.' },
  { key: 'editionHosted', title: 'NYIL Hosted package', ps: 'د NYIL Hosted پکیج انځور', note: 'Image for package 04.' },
  { key: 'downloads', title: 'Downloads section', ps: 'د ډاونلوډ برخې انځور', note: 'Supporting visual beside official releases and downloads.' },
]

export default function GlobalPlatformPortalControl({ request, sitePages, onSaved }: {
  request: Request
  sitePages: SitePage[]
  onSaved: (page: SitePage) => void
}) {
  const page = sitePages.find(item => item.page_key === 'global-platform-portal')
  const [images, setImages] = useState<Record<string, PortalImage>>({})
  const [uploading, setUploading] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    setImages((page?.content?.images ?? {}) as Record<string, PortalImage>)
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
        headers: { 'Content-Type': file.type, 'X-NYIL-MEDIA-SCOPE': 'global-platform' },
      })
      setImages(current => ({ ...current, [key]: { url: result.url, alt: current[key]?.alt || file.name.replace(/\.[^.]+$/, '') } }))
      setMessage('Image uploaded. Save the portal settings to publish it.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Image upload failed.')
    } finally {
      setUploading(null)
    }
  }

  const save = async () => {
    setSaving(true)
    setMessage('')
    try {
      const result = await request('/admin/content/global-platform-portal', {
        method: 'PUT',
        body: JSON.stringify({ content: { images }, published: true }),
      })
      const saved = result.page ?? { page_key: 'global-platform-portal', content: { images }, published: true, updated_at: new Date().toISOString() }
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
          <h2>Global Platform Portal Control</h2>
          <p>Manage the hero, product, package and download images shown on the public Global Platform Portal. Changes appear after you save and publish.</p>
        </div>
        <button className="btn primary" onClick={() => void save()} disabled={saving || uploading !== null}>
          <span aria-hidden="true">✓</span> {saving ? 'Saving…' : 'Save & publish'}
        </button>
      </div>
      <div className="gpp-control-note"><span aria-hidden="true">↑</span><span>All portal visuals are stored in NYIL media storage. Uploading an image does not publish it until you save the settings.</span></div>
      <div className="gpp-image-grid">
        {slots.map(slot => {
          const asset = images[slot.key]
          return (
            <article className="gpp-image-card" key={slot.key}>
              <div className="gpp-image-head"><div><strong>{slot.title}</strong><small>{slot.ps}</small></div><span>{slot.key === 'hero' ? 'HERO' : slot.key.startsWith('edition') ? 'PACKAGE' : slot.key === 'downloads' ? 'DOWNLOADS' : 'SECTION'}</span></div>
              {asset?.url ? <img className="gpp-preview" src={asset.url} alt={asset.alt || slot.title}/> : <div className="gpp-placeholder"><span aria-hidden="true">▧</span><span>No image selected</span></div>}
              <label className="gpp-upload">
                <span aria-hidden="true">↑</span>{uploading === slot.key ? 'Uploading…' : asset?.url ? 'Replace image' : 'Upload image'}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden disabled={uploading !== null} onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void upload(slot.key, file) }}/>
              </label>
              {asset?.url && <><label className="gpp-alt-label">Image description<input value={asset.alt ?? ''} maxLength={180} onChange={event => setImages(current => ({ ...current, [slot.key]: { ...current[slot.key], alt: event.target.value } }))} placeholder="Describe this image for accessibility"/></label><button className="gpp-remove" type="button" onClick={() => setImages(current => { const next = { ...current }; delete next[slot.key]; return next })}><span aria-hidden="true">×</span> Remove image</button></>}
              <p>{slot.note}</p>
            </article>
          )
        })}
      </div>
      {message && <div className="gpp-message"><span aria-hidden="true">✓</span>{message}</div>}
      <div className="gpp-save-bottom"><span>{Object.values(images).filter(item => item?.url).length} image slots configured</span><button className="btn primary" onClick={() => void save()} disabled={saving || uploading !== null}><span aria-hidden="true">✓</span>{saving ? 'Saving…' : 'Save & publish portal images'}</button></div>
    </section>
  )
}
