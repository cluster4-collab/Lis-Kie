// Only job: receive screenshots, PDFs or text from Android's Share menu and hand it to the import page.
// Everything else goes to the network as normal, so the app never shows an old version.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'POST' || url.origin !== self.location.origin || url.pathname !== '/import/shared') return
  e.respondWith((async () => {
    const form = await e.request.formData()
    await caches.delete('shared-confirmation')
    const cache = await caches.open('shared-confirmation')
    const text = ['title', 'text', 'url'].map((k) => form.get(k)).filter((v) => typeof v === 'string' && v).join('\n')
    if (text) await cache.put('/shared/text', new Response(text))
    const files = form.getAll('files').filter((f) => typeof f !== 'string' && f.size).slice(0, 8)
    await Promise.all(files.map((f, i) => cache.put(`/shared/file/${i}`, new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name) } }))))
    return Response.redirect('/import?shared=1', 303)
  })())
})
