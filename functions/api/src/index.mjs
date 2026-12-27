import { neon } from '@neondatabase/serverless'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

const ADMIN_USER_ID = '128df7a2-7990-4ed2-91a0-2adb61621b65'
const ADMIN_EMAIL = 'nyilapps2026@gmail.com'
const ALLOWED_ORIGINS = new Set(['https://nyil-admin.pages.dev', 'https://nyil-business-website.pages.dev', 'https://nyil-global-public-portal.pages.dev', 'https://nyil-global-public-portal.onrender.com'])
const sql = neon(process.env.DATABASE_URL)
const jwks = createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL))
const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID
const R2_ENDPOINT = process.env.R2_ENDPOINT || (R2_ACCOUNT_ID ? 'https://' + R2_ACCOUNT_ID + '.r2.cloudflarestorage.com' : '')
const R2_PUBLIC_BASE_URL = (process.env.R2_PUBLIC_BASE_URL || '').replace(/\/+$/, '')
const MEDIA_BUCKET = process.env.R2_BUCKET || 'nyil-business-media'
const storage = new S3Client({
  region: 'auto',
  endpoint: R2_ENDPOINT,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || ''
  }
})
const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const MAX_VIDEO_BYTES = 100 * 1024 * 1024
const PRODUCT_SECTIONS = new Set(['products','about','app-development','website-development','global-platform','contact'])

function response(data, status = 200, origin = '') {
  return new Response(status === 204 ? null : JSON.stringify(data), { status, headers: {
    'Content-Type':'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin) ? origin : 'https://nyil-business-website.pages.dev',
    'Access-Control-Allow-Headers':'Authorization, Content-Type, X-Upload-Size, X-NYIL-Media-Scope, X-NYIL-Media-Page',
    'Access-Control-Allow-Methods':'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Vary':'Origin', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'
  }})
}
function safeText(value, max = 10000) { return typeof value === 'string' ? value.trim().slice(0, max) : '' }
function validSlug(value) { return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) }
async function admin(request) {
  const header = request.headers.get('authorization') || ''
  if (!header.startsWith('Bearer ')) return null
  try {
    const { payload } = await jwtVerify(header.slice(7), jwks, { issuer: new URL(process.env.NEON_AUTH_BASE_URL).origin })
    const subject = typeof payload.sub === 'string' ? payload.sub : ''
    return subject === ADMIN_USER_ID ? ADMIN_EMAIL : null
  } catch { return null }
}
function jsonObject(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {} }
function productEditions(value) {
  if (!Array.isArray(value)) return []
  return value.slice(0,12).map(item => {
    const edition = jsonObject(item), image = safeText(edition.image_url,2000)
    return { id:safeText(edition.id,80)||crypto.randomUUID(), name:jsonObject(edition.name), summary:jsonObject(edition.summary), price:safeText(edition.price,80), currency:['USD','AFN','EUR','GBP','INR'].includes(edition.currency)?edition.currency:'USD', image_url:image.startsWith('https://')?image:'' }
  }).filter(item => Object.values(item.name).some(value => typeof value === 'string' && value.trim()))
}

export default {
  async fetch(request) {
    const origin = request.headers.get('origin') || ''
    const url = new URL(request.url)
    if (request.method === 'OPTIONS') return response({}, 204, origin)
    if (origin && !ALLOWED_ORIGINS.has(origin)) return response({error:'Origin not allowed'}, 403, origin)
    try {
      const contentMatch = url.pathname.match(/^\/content\/([a-z0-9-]{1,60})$/)
      if (request.method === 'GET' && contentMatch) {
        const [row] = await sql`SELECT page_key, content, updated_at FROM public.site_content WHERE page_key=${contentMatch[1]} AND published=true`
        return response({content:row || null}, 200, origin)
      }
      if (request.method === 'GET' && url.pathname === '/products') {
        const rows = await sql`SELECT id, slug, name, category, summary, description, image_url, image_urls, video_urls, editions, external_url, related_section, status, COALESCE((to_jsonb(p)->>'is_featured')::boolean,false) AS is_featured, sort_order, updated_at FROM public.products p WHERE status = 'published' ORDER BY sort_order ASC, updated_at DESC`
        return response({products:rows}, 200, origin)
      }
      if (request.method === 'POST' && url.pathname === '/website-orders') {
        const body = await request.json()
        if (safeText(body.website, 200)) return response({received:true,reference:'NYIL-RECEIVED'},202,origin)
        const project = jsonObject(body.project)
        const scope = jsonObject(body.scope)
        const customer = jsonObject(body.customer)
        const name = safeText(customer.name,120)
        const email = safeText(customer.email,254).toLowerCase()
        const phone = safeText(customer.phone,40)
        const country = safeText(customer.country,100)
        const description = safeText(customer.business_description,5000)
        const allowedTypes = new Set(['Business website','E-commerce','Portfolio','News & magazine','Education','Booking & services','Blog','Custom platform'])
        const allowedTiers = new Set(['Starter','Professional','Premium','Enterprise'])
        const allowedTemplates = new Set(["End Speciesism","AirscreAM UK","Drool Design Studio","Times Event","11 Tanjung","Qure XR","AntarA Spa Wellness","Szymon Dziukiewicz","TV-Turm Berlin","Nomads Egypt Ice Hockey","Serenity Hair Blaxland","All Saints Bali"])
        const allowedPages = new Set(['Home','About','Services','Products','Contact','Blog','FAQ','Gallery','Team','Testimonials','Privacy policy','Terms'])
        const allowedFeatures = new Set(['Multilingual','Admin dashboard','Customer accounts','Online payments','E-commerce','Booking system','SEO & analytics','Security & backup','Hosting & domain','API integrations','Live chat','Accessibility'])
        const pages = Array.isArray(scope.pages) ? scope.pages.filter(x => allowedPages.has(x)).slice(0,20) : []
        const features = Array.isArray(scope.features) ? scope.features.filter(x => allowedFeatures.has(x)).slice(0,20) : []
        if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !phone || !country || description.length < 20 || body.consent !== true || !allowedTypes.has(project.type) || !allowedTiers.has(scope.tier) || !allowedTemplates.has(project.template) || pages.length < 1) {
          return response({error:'Please complete all required details and choose a valid project type, design, pages and quality level.'},400,origin)
        }
        const referenceUrl = safeText(project.reference_url,500)
        const safeProject = {name:safeText(project.name,140),type:project.type,template:project.template,reference_url:referenceUrl.startsWith('https://') ? referenceUrl : ''}
        const safeScope = {pages,custom_pages:safeText(scope.custom_pages,1000),content_status:safeText(scope.content_status,40),languages:safeText(scope.languages,160),tier:scope.tier,deadline:safeText(scope.deadline,20),budget:safeText(scope.budget,40),features,other_features:safeText(scope.other_features,3000)}
        const safeCustomer = {name,company:safeText(customer.company,160),email,phone,country,contact_method:safeText(customer.contact_method,30),domain:safeText(customer.domain,253),business_description:description,brand_preferences:safeText(customer.brand_preferences,1500)}
        const central = await fetch('https://nyil-central-payment-backend.onrender.com/website-orders', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project:safeProject,scope:safeScope,customer:safeCustomer}),signal:AbortSignal.timeout(15000)})
        const centralResult = await central.json().catch(()=>null)
        if (!central.ok || !centralResult?.referenceCode) return response({error:centralResult?.message || 'Central order service is temporarily unavailable. Please try again.'},502,origin)
        return response({received:true,reference:centralResult.referenceCode,status:centralResult.status},201,origin)
      }
      if (request.method === 'POST' && url.pathname === '/app-orders') {
        const body = await request.json()
        if (safeText(body.website, 200)) return response({received:true,reference:'NYIL-RECEIVED'},202,origin)
        const app = jsonObject(body.app)
        const design = jsonObject(body.design)
        const scope = jsonObject(body.scope)
        const customer = jsonObject(body.customer)
        const name = safeText(customer.name,120)
        const email = safeText(customer.email,254).toLowerCase()
        const phone = safeText(customer.phone,40)
        const country = safeText(customer.country,100)
        const description = safeText(customer.description,5000)
        const allowedTypes = new Set(['Business / Enterprise','E-commerce / Marketplace','Education / E-learning','Finance / Banking / Fintech','Healthcare / Wellness','Social / Community','Delivery / Logistics','Booking / Services','News / Media','Productivity / Utility','AI-powered application','Custom / Other'])
        const allowedPlatforms = new Set(['Android','iOS','Web application','Tablet','Desktop','Cross-platform'])
        const allowedDesigns = new Set(['Modern / Minimal','Corporate / Professional','Premium / Luxury','Creative / Colorful','Material Design','iOS / Native style','Dark / Futuristic','Custom design','Need NYIL recommendation'])
        const allowedFeatures = new Set(['User registration and login','User profiles and roles','Admin dashboard','Online payments and subscriptions','Shopping cart and orders','Push notifications','Chat and messaging','Maps and GPS','Camera and file uploads','Reports and analytics','AI and automation','Multilingual support','Offline mode','API and third-party integrations','Security and data encryption','Cloud backup and synchronization'])
        const allowedPublishTargets = new Set(['Google Play Store','Apple App Store','Web deployment','Desktop release','Private / internal distribution'])
        const allowedTests = new Set(['Functional testing','Usability testing','Security testing','Performance and load testing','Accessibility testing'])
        const platforms = Array.isArray(app.platforms) ? [...new Set(app.platforms.filter(x=>allowedPlatforms.has(x)))].slice(0,6) : []
        const features = Array.isArray(scope.features) ? [...new Set(scope.features.filter(x=>allowedFeatures.has(x)))].slice(0,16) : []
        const publishTo = Array.isArray(scope.publish_to) ? [...new Set(scope.publish_to.filter(x=>allowedPublishTargets.has(x)))].slice(0,5) : []
        const testTypes = Array.isArray(scope.test_types) ? [...new Set(scope.test_types.filter(x=>allowedTests.has(x)))].slice(0,5) : []
        const referenceUrl = safeText(design.reference_url,500)
        const existingUrl = safeText(customer.existing_url,500)
        if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !phone || !country || description.length < 20 || body.consent !== true || !allowedTypes.has(app.type) || !allowedDesigns.has(design.style) || platforms.length < 1) {
          return response({error:'Please complete your contact details, application type, target platform, design style and project description (at least 20 characters).'},400,origin)
        }
        const safeApp = {service:'app-development',name:safeText(app.name,140),type:app.type,platforms,target_audience:safeText(app.target_audience,500),business_model:safeText(app.business_model,80)}
        const safeDesign = {style:design.style,theme:safeText(design.theme,80),brand_name:safeText(design.brand_name,140),brand_colors:safeText(design.brand_colors,300),reference_url:referenceUrl.startsWith('https://') ? referenceUrl : '',notes:safeText(design.notes,3000)}
        const safeScope = {features,languages:safeText(scope.languages,300),backend:safeText(scope.backend,100),integrations:safeText(scope.integrations,1000),security_requirements:safeText(scope.security_requirements,1000),other_features:safeText(scope.other_features,4000),quality_level:safeText(scope.quality_level,80),deadline:safeText(scope.deadline,20),budget:safeText(scope.budget,60),screen_count:safeText(scope.screen_count,40),user_roles:safeText(scope.user_roles,700),expected_users:safeText(scope.expected_users,40),data_migration:safeText(scope.data_migration,100),hosting:safeText(scope.hosting,100),publish_to:publishTo,test_types:testTypes,source_code_handover:safeText(scope.source_code_handover,40),maintenance_plan:safeText(scope.maintenance_plan,80),training:safeText(scope.training,80),language:safeText(body.language,8)}
        const safeCustomer = {name,company:safeText(customer.company,160),email,phone,country,contact_method:safeText(customer.contact_method,30),existing_url:existingUrl.startsWith('https://') ? existingUrl : '',description,notes:safeText(customer.notes,3000)}
        const central = await fetch('https://nyil-central-payment-backend.onrender.com/app-orders', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({project:{...safeApp,design:safeDesign},scope:safeScope,customer:safeCustomer}),signal:AbortSignal.timeout(15000)})
        const centralResult = await central.json().catch(()=>null)
        if (!central.ok || !centralResult?.referenceCode) return response({error:centralResult?.message || 'Central order service is temporarily unavailable. Please try again.'},502,origin)
        return response({received:true,reference:centralResult.referenceCode,status:centralResult.status},201,origin)
      }
      if (request.method === 'POST' && url.pathname === '/inquiries') {
        const body = await request.json()
        if (safeText(body.website, 200)) return response({received:true}, 202, origin)
        const name = safeText(body.name, 120)
        const email = safeText(body.email, 254).toLowerCase()
        const subject = safeText(body.subject, 180)
        const message = safeText(body.message, 10000)
        if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !subject || message.length < 10) {
          return response({error:'Please provide a valid name, email, subject, and message.'}, 400, origin)
        }
        await sql`INSERT INTO public.contact_inquiries (name, email, subject, message, status) VALUES (${name}, ${email}, ${subject}, ${message}, 'new')`
        return response({received:true}, 202, origin)
      }
      const publicContentMatch = url.pathname.match(/^\/content\/([a-z0-9-]{1,60})$/)
      if (request.method === 'GET' && publicContentMatch) {
        const pageKey = publicContentMatch[1]
        const [page] = await sql`SELECT page_key, content, published, updated_at FROM public.site_content WHERE page_key = ${pageKey} AND published = true LIMIT 1`
        return response({content:page || null}, 200, origin)
      }
      if (request.method === 'GET' && url.pathname.startsWith('/knowledge-center/feedback/')) {
        const slug = safeText(url.pathname.split('/').pop(),100)
        if (!validSlug(slug)) return response({error:'Invalid article slug'},400,origin)
        const [rating] = await sql`SELECT COALESCE(ROUND(AVG(rating)::numeric,1),0)::float AS average, COUNT(*)::int AS count FROM public.knowledge_article_ratings WHERE article_slug=${slug}`
        const comments = await sql`SELECT id, author_name, comment, created_at FROM public.knowledge_article_comments WHERE article_slug=${slug} AND status='approved' ORDER BY created_at DESC LIMIT 50`
        return response({rating:rating || {average:0,count:0},comments},200,origin)
      }
      if (request.method === 'POST' && url.pathname === '/knowledge-center/comments') {
        const body = await request.json().catch(() => ({})), slug = safeText(body.slug,100), visitorHash = safeText(body.visitor_hash,64).toLowerCase()
        const author = safeText(body.author_name,80), comment = safeText(body.comment,2000)
        if (!validSlug(slug) || !/^[a-f0-9]{64}$/.test(visitorHash) || author.length<2 || comment.length<5) return response({error:'Please enter a name and a comment of at least 5 characters.'},400,origin)
        const [published] = await sql`SELECT 1 FROM public.site_content page, jsonb_array_elements(COALESCE(page.content->'articles','[]'::jsonb)) article WHERE page.page_key='knowledge-center' AND page.published=true AND article->>'slug'=${slug} AND article->>'status'='published' LIMIT 1`
        if (!published) return response({error:'Published article not found'},404,origin)
        const [row] = await sql`INSERT INTO public.knowledge_article_comments (article_slug,visitor_hash,author_name,comment) VALUES (${slug},${visitorHash},${author},${comment}) ON CONFLICT (article_slug,visitor_hash,created_on) DO NOTHING RETURNING id`
        if (!row) return response({error:'You have already submitted feedback for this article today.'},409,origin)
        return response({submitted:true,moderation:'pending'},202,origin)
      }
      if (request.method === 'POST' && url.pathname === '/knowledge-center/ratings') {
        const body = await request.json().catch(() => ({})), slug = safeText(body.slug,100), visitorHash = safeText(body.visitor_hash,64).toLowerCase(), rating = Number(body.rating)
        if (!validSlug(slug) || !/^[a-f0-9]{64}$/.test(visitorHash) || !Number.isInteger(rating) || rating<1 || rating>5) return response({error:'Choose a rating from 1 to 5.'},400,origin)
        const [published] = await sql`SELECT 1 FROM public.site_content page, jsonb_array_elements(COALESCE(page.content->'articles','[]'::jsonb)) article WHERE page.page_key='knowledge-center' AND page.published=true AND article->>'slug'=${slug} AND article->>'status'='published' LIMIT 1`
        if (!published) return response({error:'Published article not found'},404,origin)
        await sql`INSERT INTO public.knowledge_article_ratings (article_slug,visitor_hash,rating) VALUES (${slug},${visitorHash},${rating}) ON CONFLICT (article_slug,visitor_hash) DO UPDATE SET rating=EXCLUDED.rating,updated_at=now()`
        return response({saved:true},200,origin)
      }
      if (request.method === 'POST' && url.pathname === '/knowledge-center/views') {
        const body = await request.json().catch(() => ({}))
        const slug = safeText(body.slug, 100)
        const visitorHash = safeText(body.visitor_hash, 64).toLowerCase()
        if (!validSlug(slug) || !/^[a-f0-9]{64}$/.test(visitorHash)) return response({error:'Invalid article view data'},400,origin)
        const [published] = await sql`SELECT 1 FROM public.site_content page, jsonb_array_elements(COALESCE(page.content->'articles','[]'::jsonb)) article WHERE page.page_key='knowledge-center' AND page.published=true AND article->>'slug'=${slug} AND article->>'status'='published' LIMIT 1`
        if (!published) return response({error:'Published article not found'},404,origin)
        const [inserted] = await sql`INSERT INTO public.knowledge_article_views (article_slug, visitor_hash) VALUES (${slug},${visitorHash}) ON CONFLICT (article_slug,visitor_hash,viewed_on) DO NOTHING RETURNING id`
        return response({counted:Boolean(inserted)},202,origin)
      }
      if (url.pathname.startsWith('/admin/')) {
        const email = await admin(request)
        if (!email) return response({error:'Unauthorized'}, 401, origin)
        if (request.method === 'GET' && url.pathname === '/admin/knowledge-comments') {
          const rows = await sql`SELECT id, article_slug, author_name, comment, status, created_at FROM public.knowledge_article_comments ORDER BY CASE WHEN status='pending' THEN 0 ELSE 1 END, created_at DESC LIMIT 300`
          return response({comments:rows},200,origin)
        }
        const commentModeration = url.pathname.match(/^\/admin\/knowledge-comments\/(\d+)$/)
        if (commentModeration && request.method === 'PATCH') {
          const body = await request.json().catch(() => ({}))
          if (!['approved','rejected'].includes(body.status)) return response({error:'Invalid moderation status'},400,origin)
          const [row] = await sql`UPDATE public.knowledge_article_comments SET status=${body.status}, moderated_at=now() WHERE id=${Number(commentModeration[1])} RETURNING id, status`
          if (!row) return response({error:'Comment not found'},404,origin)
          await sql`INSERT INTO public.admin_audit_log (admin_email,action,details) VALUES (${email},'knowledge.comment.moderate',${JSON.stringify({comment_id:row.id,status:row.status})}::jsonb)`
          return response({comment:row},200,origin)
        }
        if (request.method === 'GET' && url.pathname === '/admin/knowledge-analytics') {
          const rows = await sql`SELECT article_slug, COUNT(*)::int AS total_views, COUNT(*) FILTER (WHERE viewed_on=CURRENT_DATE)::int AS today_views, COUNT(*) FILTER (WHERE viewed_on>=CURRENT_DATE-6)::int AS last_7_days, COUNT(*) FILTER (WHERE viewed_on>=date_trunc('month',CURRENT_DATE)::date)::int AS this_month, MAX(created_at) AS last_viewed_at FROM public.knowledge_article_views GROUP BY article_slug ORDER BY total_views DESC, last_viewed_at DESC LIMIT 500`
          return response({articles:rows},200,origin)
        }
        if (request.method === 'GET' && url.pathname === '/admin/content') {
          const rows = await sql`SELECT page_key, content, published, updated_at FROM public.site_content ORDER BY page_key ASC`
          return response({pages:rows}, 200, origin)
        }
        const contentAdminMatch = url.pathname.match(/^\/admin\/content\/([a-z0-9-]{1,60})$/)
        if (contentAdminMatch && request.method === 'PUT') {
          const pageKey = contentAdminMatch[1]
          const allowedPages = new Set(['home','about','solutions','technology','payment','footer','privacy','terms','global-platform','global-platform-portal','knowledge-center','ads'])
          if (!allowedPages.has(pageKey)) return response({error:'Unsupported page key'},400,origin)
          const body = await request.json()
          const content = jsonObject(body.content)
          const contentLimit = ['global-platform','global-platform-portal','knowledge-center'].includes(pageKey) ? 1500000 : 100000
          if (JSON.stringify(content).length > contentLimit) return response({error:'Page content is too large.'},413,origin)
          const published = body.published !== false
          const [row] = await sql`INSERT INTO public.site_content (page_key, content, published, updated_at) VALUES (${pageKey}, ${JSON.stringify(content)}::jsonb, ${published}, now()) ON CONFLICT (page_key) DO UPDATE SET content=EXCLUDED.content, published=EXCLUDED.published, updated_at=now() RETURNING page_key, content, published, updated_at`
          await sql`INSERT INTO public.admin_audit_log (admin_email, action, details) VALUES (${email}, 'site_content.update', ${JSON.stringify({page_key:pageKey,published})}::jsonb)`
          return response({page:row},200,origin)
        }
        if (request.method === 'POST' && url.pathname === '/admin/uploads/presign') {
          const body = await request.json()
          const contentType = safeText(body.contentType, 100).toLowerCase().split(';')[0].trim()
          const size = Number(body.size)
          const videoTypes = new Set(['video/mp4','video/webm','video/quicktime','video/x-m4v'])
          if (!videoTypes.has(contentType)) return response({error:'Upload a supported MP4, WebM or MOV video.'},415,origin)
          if (!Number.isSafeInteger(size) || size < 1 || size > MAX_VIDEO_BYTES) return response({error:'Video must be 100 MB or smaller.'},413,origin)
          if (!R2_ENDPOINT || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY || !R2_PUBLIC_BASE_URL) {
            return response({error:'Media storage is not fully configured. Please contact the site administrator.'},503,origin)
          }
          const extension = contentType === 'video/webm' ? 'webm' : contentType === 'video/quicktime' ? 'mov' : 'mp4'
          const key = `products/${new Date().toISOString().slice(0,10)}/${crypto.randomUUID()}.${extension}`
          const command = new PutObjectCommand({Bucket:MEDIA_BUCKET,Key:key,ContentType:contentType})
          const uploadUrl = await getSignedUrl(storage, command, {expiresIn:900})
          const publicUrl = `${R2_PUBLIC_BASE_URL}/${key.split('/').map(encodeURIComponent).join('/')}`
          return response({key,url:publicUrl,uploadUrl,expiresIn:900,contentType},200,origin)
        }
        if (request.method === 'POST' && url.pathname === '/admin/uploads') {
          const contentType = (request.headers.get('content-type') || '').toLowerCase().split(';')[0].trim()
          const imageTypes = new Set(['image/jpeg','image/png','image/webp','image/avif','image/gif'])
          const videoTypes = new Set(['video/mp4','video/webm','video/quicktime','video/x-m4v'])
          const isVideo = videoTypes.has(contentType)
          const isPdf = contentType === 'application/pdf'
          if (!imageTypes.has(contentType) && !isVideo && !isPdf) return response({error:'Upload a supported image, video or PDF file.'},415,origin)
          const maxBytes = isVideo ? MAX_VIDEO_BYTES : isPdf ? 25 * 1024 * 1024 : MAX_IMAGE_BYTES
          const label = isVideo ? 'Video' : isPdf ? 'PDF' : 'Image'
          const declaredLength = Number(request.headers.get('x-upload-size') || request.headers.get('content-length') || 0)
          if (declaredLength > maxBytes) return response({error:`${label} must be ${isVideo?'100 MB':'8 MB'} or smaller.`},413,origin)
          let extension
          let body
          if (isVideo) {
            // Neon Functions run on Node.js; buffer video bytes before passing them
            // to the AWS SDK because its Node handler cannot consume a web ReadableStream.
            const bytes = new Uint8Array(await request.arrayBuffer())
            if (!bytes.length || bytes.length !== declaredLength || bytes.length > maxBytes) {
              return response({error:'Video file size is invalid or exceeds the 100 MB limit.'},413,origin)
            }
            const isMp4 = (contentType === 'video/mp4' || contentType === 'video/x-m4v') && bytes.length > 12 && String.fromCharCode(...bytes.slice(4,8)) === 'ftyp'
            const isWebm = contentType === 'video/webm' && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3
            const isMov = contentType === 'video/quicktime' && bytes.length > 12 && String.fromCharCode(...bytes.slice(4,8)) === 'ftyp'
            if (!isMp4 && !isWebm && !isMov) {
              return response({error:'The uploaded file content does not match its video type.'},415,origin)
            }
            extension = (contentType === 'video/webm' ? 'webm' : contentType === 'video/quicktime' ? 'mov' : 'mp4')
            body = bytes
          } else {
            const bytes = new Uint8Array(await request.arrayBuffer())
            if (!bytes.length || bytes.length > maxBytes) return response({error:(isPdf?'PDF':'Image')+' file size is invalid or exceeds the limit.'},413,origin)
            if (isPdf) {
              if (String.fromCharCode(...bytes.slice(0,5)) !== '%PDF-') return response({error:'The uploaded file content is not a valid PDF.'},415,origin)
              extension = 'pdf'
              body = bytes
            }
            const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
            const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
            const isWebp = String.fromCharCode(...bytes.slice(0,4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8,12)) === 'WEBP'
            const isAvif = String.fromCharCode(...bytes.slice(4,12)).includes('ftypavif') || String.fromCharCode(...bytes.slice(4,16)).includes('ftypavis')
            const gifHeader = String.fromCharCode(...bytes.slice(0,6))
            const isGif = gifHeader === 'GIF87a' || gifHeader === 'GIF89a'
            if (!isPdf && !(contentType === 'image/jpeg' && isJpeg) && !(contentType === 'image/png' && isPng) && !(contentType === 'image/webp' && isWebp) && !(contentType === 'image/avif' && isAvif) && !(contentType === 'image/gif' && isGif)) return response({error:'The uploaded file content does not match its image type.'},415,origin)
            if (!isPdf) extension = ({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif','image/gif':'gif'})[contentType]
            body = bytes
          }
          if (!R2_ENDPOINT || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY || !R2_PUBLIC_BASE_URL) {
            return response({error:'Media storage is not fully configured. Please contact the site administrator.'},503,origin)
          }
          const requestedScope = request.headers.get('x-nyil-media-scope')
          const scope = requestedScope === 'global-platform' ? 'global-platform' : requestedScope === 'website-sections' ? 'website-sections' : 'products'
          const requestedPage = scope === 'website-sections' ? safeText(request.headers.get('x-nyil-media-page'), 60).replace(/[^a-z0-9-]/g, '') : ''
          const key = `${scope}${requestedPage ? '/' + requestedPage : ''}/${new Date().toISOString().slice(0,10)}/${crypto.randomUUID()}.${extension}`
          await storage.send(new PutObjectCommand({Bucket:MEDIA_BUCKET,Key:key,Body:body,ContentType:contentType,...(isVideo ? {ContentLength:declaredLength} : {}),...(isPdf ? {ContentDisposition:'attachment; filename="NYIL-Global-Platform-Guide.pdf"'} : {}),CacheControl:'public, max-age=31536000, immutable'}))
          const publicUrl = `${R2_PUBLIC_BASE_URL}/${key.split('/').map(encodeURIComponent).join('/')}`
          return response({key,url:publicUrl},201,origin)
        }
        if (request.method === 'GET' && url.pathname === '/admin/products') {
          const rows = await sql`SELECT * FROM public.products ORDER BY sort_order ASC, updated_at DESC`
          return response({products:rows}, 200, origin)
        }
        if (request.method === 'GET' && url.pathname === '/admin/app-orders') {
          const rows = await sql`SELECT id, reference_code, project, scope, customer, status, admin_notes, quoted_amount, quoted_currency, created_at, updated_at FROM public.website_orders WHERE project->>'service'='app-development' ORDER BY created_at DESC LIMIT 500`
          return response({orders:rows},200,origin)
        }
        const appOrderMatch = url.pathname.match(/^\/admin\/app-orders\/([a-f0-9-]{36})$/i)
        if (appOrderMatch && request.method === 'PATCH') {
          const body = await request.json()
          const allowedStatuses = ['new','under_review','quoted','approved','in_progress','completed','cancelled']
          if (!allowedStatuses.includes(body.status)) return response({error:'Invalid app request status'},400,origin)
          const notes = safeText(body.admin_notes,5000)
          const amount = body.quoted_amount === null || body.quoted_amount === '' || body.quoted_amount === undefined ? null : Number(body.quoted_amount)
          if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > 100000000)) return response({error:'Invalid quoted amount'},400,origin)
          const currency = safeText(body.quoted_currency,8).toUpperCase() || null
          const [row] = await sql`UPDATE public.website_orders SET status=${body.status}, admin_notes=${notes}, quoted_amount=${amount}, quoted_currency=${currency}, updated_at=now() WHERE id=${appOrderMatch[1]} AND project->>'service'='app-development' RETURNING id, reference_code, status, admin_notes, quoted_amount, quoted_currency, updated_at`
          if (!row) return response({error:'App development request not found'},404,origin)
          await sql`INSERT INTO public.admin_audit_log (admin_email, action, details) VALUES (${email}, 'app_order.update', ${JSON.stringify({order_id:row.id,status:row.status})}::jsonb)`
          return response({order:row},200,origin)
        }
        if (request.method === 'GET' && url.pathname === '/admin/website-orders') {
          const rows = await sql`SELECT id, reference_code, project, scope, customer, status, admin_notes, quoted_amount, quoted_currency, created_at, updated_at FROM public.website_orders WHERE COALESCE(project->>'service','') <> 'app-development' ORDER BY created_at DESC LIMIT 500`
          return response({orders:rows},200,origin)
        }
        const websiteOrderMatch = url.pathname.match(/^\/admin\/website-orders\/([a-f0-9-]{36})$/i)
        if (websiteOrderMatch && request.method === 'PATCH') {
          const body = await request.json()
          const allowedStatuses = ['new','under_review','quoted','approved','in_progress','completed','cancelled']
          if (!allowedStatuses.includes(body.status)) return response({error:'Invalid order status'},400,origin)
          const notes = safeText(body.admin_notes,5000)
          const amount = body.quoted_amount === null || body.quoted_amount === '' || body.quoted_amount === undefined ? null : Number(body.quoted_amount)
          if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > 100000000)) return response({error:'Invalid quoted amount'},400,origin)
          const currency = safeText(body.quoted_currency,8).toUpperCase() || null
          const [row] = await sql`UPDATE public.website_orders SET status=${body.status}, admin_notes=${notes}, quoted_amount=${amount}, quoted_currency=${currency}, updated_at=now() WHERE id=${websiteOrderMatch[1]} AND COALESCE(project->>'service','') <> 'app-development' RETURNING id, reference_code, status, admin_notes, quoted_amount, quoted_currency, updated_at`
          if (!row) return response({error:'Website order not found'},404,origin)
          await sql`INSERT INTO public.admin_audit_log (admin_email, action, details) VALUES (${email}, 'website_order.update', ${JSON.stringify({order_id:row.id,status:row.status})}::jsonb)`
          return response({order:row},200,origin)
        }
        if (request.method === 'GET' && url.pathname === '/admin/inquiries') {
          const rows = await sql`SELECT id, name, email, subject, message, status, created_at FROM public.contact_inquiries ORDER BY created_at DESC LIMIT 500`
          return response({inquiries:rows}, 200, origin)
        }
        const inquiryMatch = url.pathname.match(/^\/admin\/inquiries\/(\d+)$/)
        if (inquiryMatch && request.method === 'PATCH') {
          const body = await request.json()
          if (!['new','read','closed'].includes(body.status)) return response({error:'Invalid inquiry status'},400,origin)
          const [row] = await sql`UPDATE public.contact_inquiries SET status=${body.status} WHERE id=${inquiryMatch[1]} RETURNING id, status`
          if (!row) return response({error:'Inquiry not found'},404,origin)
          await sql`INSERT INTO public.admin_audit_log (admin_email, action, details) VALUES (${email}, 'inquiry.status', ${JSON.stringify({inquiry_id:row.id,status:row.status})}::jsonb)`
          return response({inquiry:row},200,origin)
        }
        if (request.method === 'POST' && url.pathname === '/admin/products') {
          const body = await request.json()
          const slug = safeText(body.slug, 90)
          if (!validSlug(slug)) return response({error:'Invalid product slug'}, 400, origin)
          const status = ['draft','published'].includes(body.status) ? body.status : 'draft'
          const relatedSection = safeText(body.related_section,60) || 'products'
          if (!PRODUCT_SECTIONS.has(relatedSection)) return response({error:'Invalid related website section'},400,origin)
          const videoUrls = Array.isArray(body.video_urls) ? body.video_urls.filter(value => typeof value === 'string' && (value.startsWith('https://') || value.startsWith('http://'))).slice(0,8) : []
          const imageUrls = Array.isArray(body.image_urls) ? body.image_urls.filter(value => typeof value === 'string' && (value.startsWith('https://') || value.startsWith('http://'))).slice(0,12) : []
          const editions = productEditions(body.editions)
          let row
          if (body.is_featured === true) {
            await sql`UPDATE public.products SET is_featured=false WHERE is_featured=true`
            ;[row] = await sql`INSERT INTO public.products (id, slug, name, category, summary, description, image_url, image_urls, video_urls, editions, external_url, related_section, status, is_featured, published_at) VALUES (${crypto.randomUUID()}, ${slug}, ${JSON.stringify(jsonObject(body.name))}::jsonb, ${safeText(body.category,100) || 'General'}, ${JSON.stringify(jsonObject(body.summary))}::jsonb, ${JSON.stringify(jsonObject(body.description))}::jsonb, ${safeText(body.image_url,2000) || null}, ${JSON.stringify(imageUrls)}::jsonb, ${JSON.stringify(videoUrls)}::jsonb, ${JSON.stringify(editions)}::jsonb, ${safeText(body.external_url,2000) || null}, ${relatedSection}, ${status}, true, CASE WHEN ${status}='published' THEN now() ELSE NULL END) RETURNING *`
          } else {
            ;[row] = await sql`INSERT INTO public.products (id, slug, name, category, summary, description, image_url, image_urls, video_urls, editions, external_url, related_section, status, published_at) VALUES (${crypto.randomUUID()}, ${slug}, ${JSON.stringify(jsonObject(body.name))}::jsonb, ${safeText(body.category,100) || 'General'}, ${JSON.stringify(jsonObject(body.summary))}::jsonb, ${JSON.stringify(jsonObject(body.description))}::jsonb, ${safeText(body.image_url,2000) || null}, ${JSON.stringify(imageUrls)}::jsonb, ${JSON.stringify(videoUrls)}::jsonb, ${JSON.stringify(editions)}::jsonb, ${safeText(body.external_url,2000) || null}, ${relatedSection}, ${status}, CASE WHEN ${status}='published' THEN now() ELSE NULL END) RETURNING *`
          }
          await sql`INSERT INTO public.admin_audit_log (admin_email, action, product_id) VALUES (${email}, 'product.create', ${row.id})`
          return response({product:row}, 201, origin)
        }
        const match = url.pathname.match(/^\/admin\/products\/([a-f0-9-]{36})$/i)
        if (match) {
          const id = match[1]
          if (request.method === 'PUT') {
            const body = await request.json()
            const slug = safeText(body.slug, 90)
            if (!validSlug(slug)) return response({error:'Invalid product slug'}, 400, origin)
            const status = ['draft','published'].includes(body.status) ? body.status : 'draft'
            const relatedSection = safeText(body.related_section,60) || 'products'
            if (!PRODUCT_SECTIONS.has(relatedSection)) return response({error:'Invalid related website section'},400,origin)
            const videoUrls = Array.isArray(body.video_urls) ? body.video_urls.filter(value => typeof value === 'string' && (value.startsWith('https://') || value.startsWith('http://'))).slice(0,8) : []
          const imageUrls = Array.isArray(body.image_urls) ? body.image_urls.filter(value => typeof value === 'string' && (value.startsWith('https://') || value.startsWith('http://'))).slice(0,12) : []
            const editions = productEditions(body.editions)
            let row
            if (body.is_featured === true) {
              await sql`UPDATE public.products SET is_featured=false WHERE is_featured=true AND id<>${id}`
              ;[row] = await sql`UPDATE public.products SET slug=${slug}, name=${JSON.stringify(jsonObject(body.name))}::jsonb, category=${safeText(body.category,100)||'General'}, summary=${JSON.stringify(jsonObject(body.summary))}::jsonb, description=${JSON.stringify(jsonObject(body.description))}::jsonb, image_url=${safeText(body.image_url,2000)||null}, image_urls=${JSON.stringify(imageUrls)}::jsonb, video_urls=${JSON.stringify(videoUrls)}::jsonb, editions=${JSON.stringify(editions)}::jsonb, external_url=${safeText(body.external_url,2000)||null}, related_section=${relatedSection}, status=${status}, is_featured=true, published_at=CASE WHEN ${status}='published' THEN COALESCE(published_at,now()) ELSE NULL END, updated_at=now() WHERE id=${id} RETURNING *`
            } else {
              try {
                ;[row] = await sql`UPDATE public.products SET slug=${slug}, name=${JSON.stringify(jsonObject(body.name))}::jsonb, category=${safeText(body.category,100)||'General'}, summary=${JSON.stringify(jsonObject(body.summary))}::jsonb, description=${JSON.stringify(jsonObject(body.description))}::jsonb, image_url=${safeText(body.image_url,2000)||null}, image_urls=${JSON.stringify(imageUrls)}::jsonb, video_urls=${JSON.stringify(videoUrls)}::jsonb, editions=${JSON.stringify(editions)}::jsonb, external_url=${safeText(body.external_url,2000)||null}, related_section=${relatedSection}, status=${status}, is_featured=false, published_at=CASE WHEN ${status}='published' THEN COALESCE(published_at,now()) ELSE NULL END, updated_at=now() WHERE id=${id} RETURNING *`
              } catch (error) {
                if (error?.code !== '42703') throw error
                ;[row] = await sql`UPDATE public.products SET slug=${slug}, name=${JSON.stringify(jsonObject(body.name))}::jsonb, category=${safeText(body.category,100)||'General'}, summary=${JSON.stringify(jsonObject(body.summary))}::jsonb, description=${JSON.stringify(jsonObject(body.description))}::jsonb, image_url=${safeText(body.image_url,2000)||null}, image_urls=${JSON.stringify(imageUrls)}::jsonb, video_urls=${JSON.stringify(videoUrls)}::jsonb, editions=${JSON.stringify(editions)}::jsonb, external_url=${safeText(body.external_url,2000)||null}, related_section=${relatedSection}, status=${status}, published_at=CASE WHEN ${status}='published' THEN COALESCE(published_at,now()) ELSE NULL END, updated_at=now() WHERE id=${id} RETURNING *`
              }
            }
            if (!row) return response({error:'Product not found'},404,origin)
            await sql`INSERT INTO public.admin_audit_log (admin_email, action, product_id) VALUES (${email}, 'product.update', ${id})`
            return response({product:row},200,origin)
          }
          if (request.method === 'PATCH') {
            const body = await request.json()
            if (!['draft','published','archived'].includes(body.status)) return response({error:'Invalid status'},400,origin)
            const [row] = await sql`UPDATE public.products SET status=${body.status}, published_at=CASE WHEN ${body.status}='published' THEN COALESCE(published_at,now()) ELSE NULL END, updated_at=now() WHERE id=${id} RETURNING *`
            if (!row) return response({error:'Product not found'},404,origin)
            await sql`INSERT INTO public.admin_audit_log (admin_email, action, product_id, details) VALUES (${email}, 'product.status', ${id}, ${JSON.stringify({status:body.status})}::jsonb)`
            return response({product:row},200,origin)
          }
          if (request.method === 'DELETE') {
            const [row] = await sql`DELETE FROM public.products WHERE id=${id} RETURNING id`
            if (!row) return response({error:'Product not found'},404,origin)
            await sql`INSERT INTO public.admin_audit_log (admin_email, action, product_id) VALUES (${email}, 'product.delete', ${id})`
            return response({deleted:true},200,origin)
          }
        }
        return response({error:'Not found'},404,origin)
      }
      return response({error:'Not found'},404,origin)
    } catch (error) {
      console.error('NYIL CMS API error', {
        method: request.method,
        path: url.pathname,
        name: error?.name || 'UnknownError',
        code: error?.code || error?.Code || null,
        message: typeof error?.message === 'string' ? error.message.slice(0, 500) : 'No error message',
        httpStatusCode: error?.$metadata?.httpStatusCode || error?.statusCode || null,
        requestId: error?.$metadata?.requestId || error?.RequestId || null,
        stack: typeof error?.stack === 'string' ? error.stack.slice(0, 2500) : null
      })
      if (error?.code === '23505') return response({error:'A product with this URL slug already exists.'},409,origin)
      return response({error:'The server could not complete this request.'},500,origin)
    }
  }
}
