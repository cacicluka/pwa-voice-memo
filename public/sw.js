const STATIC_CACHE = 'static-v1'
const API_CACHE = 'api-v1'

const APP_SHELL = [
  '/',
  '/index.html',
  '/styles.css',
  '/app.js',
  '/push.js',
  '/manifest.json',
  '/offline.html',
  '/404.html',
]

self.addEventListener('install', event => {
  event.waitUntil(caches.open(STATIC_CACHE).then(cache => cache.addAll(APP_SHELL)))
  self.skipWaiting()
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k !== STATIC_CACHE && k !== API_CACHE).map(k => caches.delete(k))))
  )
  self.clients.claim()
})

self.addEventListener('fetch', event => {
  const req = event.request
  const url = new URL(req.url)

  if (url.origin === location.origin && url.pathname.startsWith('/api/list')) {
    event.respondWith(networkFirst(req))
    return
  }

  if (req.method !== 'GET') return

  if (url.origin === location.origin) {
    event.respondWith(cacheFirst(req))
  }
})

async function cacheFirst(req) {
  const cached = await caches.match(req)
  if (cached) return cached
  try {
    const res = await fetch(req)
    const cache = await caches.open(STATIC_CACHE)
    cache.put(req, res.clone())
    return res
  } catch {
    if (req.mode === 'navigate') return caches.match('/offline.html')
    return caches.match('/offline.html')
  }
}

async function networkFirst(req) {
  try {
    const res = await fetch(req)
    const cache = await caches.open(API_CACHE)
    cache.put(req, res.clone())
    return res
  } catch {
    const cached = await caches.match(req)
    if (cached) return cached
    return new Response(JSON.stringify({ files: [] }), {
      headers: { 'Content-Type': 'application/json' },
    })
  }
}

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('voice-db', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('queue', { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function getAllItems() {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('queue', 'readonly')
    const store = tx.objectStore('queue')
    const req = store.getAll()
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function deleteItem(id) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('queue', 'readwrite')
    tx.objectStore('queue').delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

self.addEventListener('sync', event => {
  if (event.tag === 'sync-audio') {
    event.waitUntil(syncAudio())
  }
})

async function syncAudio() {
  const items = await getAllItems()
  for (const item of items) {
    if (!item || !item.blob || !item.id) continue
    const form = new FormData()
    form.append('id', item.id)
    form.append('ts', item.ts)
    form.append('title', item.title)
    form.append('audio', item.blob, `${item.id}.webm`)

    const res = await fetch('/api/uploadAudio', { method: 'POST', body: form })
    if (res.ok) await deleteItem(item.id)
  }
}

self.addEventListener('push', event => {
  let data = { title: 'Notifikacija', body: 'Poruka', redirectUrl: '/' }

  try {
    if (event.data) {
      const txt = event.data.text()
      data = JSON.parse(txt)
    }
  } catch {}

  const options = {
    body: data.body || 'Poruka',
    icon: '/assets/icons/icon-192.png',
    badge: '/assets/icons/icon-192.png',
    data: { redirectUrl: data.redirectUrl || '/' },
  }

  event.waitUntil(self.registration.showNotification(data.title || 'Notifikacija', options))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const redirectUrl = (event.notification && event.notification.data && event.notification.data.redirectUrl) || '/'

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clis => {
      for (const client of clis) {
        if ('focus' in client) {
          client.navigate(redirectUrl)
          return client.focus()
        }
      }
      return self.clients.openWindow(redirectUrl)
    })
  )
})
