const CACHE_NAME = 'campusswap-static-v1'
const OFFLINE_URL = '/offline.html'

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.add(OFFLINE_URL))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Only immutable build assets and shipped logo icons are eligible for caching.
  // API, auth, storage, worker/proxy, document, and user-data requests are excluded.
  const isBuildAsset =
    url.pathname.startsWith('/assets/') && /\.(?:js|css)$/i.test(url.pathname)
  const isLogoAsset =
    url.pathname.startsWith('/logo/') && /\.(?:png|svg|webp|ico)$/i.test(url.pathname)

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cachedOffline = await caches.match(OFFLINE_URL)
        return cachedOffline || Response.error()
      }),
    )
    return
  }

  if (!isBuildAsset && !isLogoAsset) return

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request)
      if (cached) return cached
      const response = await fetch(request)
      if (response.ok && response.type === 'basic') {
        await cache.put(request, response.clone())
      }
      return response
    }),
  )
})
