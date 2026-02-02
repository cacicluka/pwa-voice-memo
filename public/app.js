const btnRec = document.getElementById('btnRec')
const btnStop = document.getElementById('btnStop')
const btnQueue = document.getElementById('btnQueue')
const player = document.getElementById('player')
const titleInput = document.getElementById('title')

const recSupported = document.getElementById('recSupported')
const recFallback = document.getElementById('recFallback')

const fileInput = document.getElementById('fileInput')
const titleFallback = document.getElementById('titleFallback')
const btnUploadFile = document.getElementById('btnUploadFile')

const btnRefresh = document.getElementById('btnRefresh')
const serverList = document.getElementById('serverList')

let stream = null
let recorder = null
let chunks = []
let lastBlob = null

if ('serviceWorker' in navigator) {
  await navigator.serviceWorker.register('/sw.js')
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

async function saveItem(item) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('queue', 'readwrite')
    tx.objectStore('queue').put(item)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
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

const hasMediaRecorder = 'mediaDevices' in navigator && 'MediaRecorder' in window

if (!hasMediaRecorder) {
  recSupported.classList.add('hidden')
  recFallback.classList.remove('hidden')
} else {
  recSupported.classList.remove('hidden')
  recFallback.classList.add('hidden')
}

btnRec.addEventListener('click', async () => {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    recorder = new MediaRecorder(stream)
    chunks = []
    recorder.ondataavailable = e => {
      if (e.data && e.data.size > 0) chunks.push(e.data)
    }
    recorder.onstop = () => {
      lastBlob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
      player.src = URL.createObjectURL(lastBlob)
      btnQueue.disabled = false
    }
    recorder.start()
    btnRec.disabled = true
    btnStop.disabled = false
    btnQueue.disabled = true
  } catch {
    recSupported.classList.add('hidden')
    recFallback.classList.remove('hidden')
  }
})

btnStop.addEventListener('click', () => {
  if (!recorder) return
  recorder.stop()
  if (stream) stream.getTracks().forEach(t => t.stop())
  btnRec.disabled = false
  btnStop.disabled = true
})

btnQueue.addEventListener('click', async () => {
  if (!lastBlob) return
  const ts = new Date().toISOString()
  const title = (titleInput.value || 'Voice memo').trim()
  const id = `${ts}_${title.replace(/\s+/g, '_')}`

  await saveItem({ id, ts, title, blob: lastBlob })

  const canSync = 'serviceWorker' in navigator && 'SyncManager' in window
  if (canSync) {
    const reg = await navigator.serviceWorker.ready
    await reg.sync.register('sync-audio')
  } else {
    await tryUploadOne({ id, ts, title, blob: lastBlob })
    await deleteItem(id)
  }

  titleInput.value = ''
  btnQueue.disabled = true
  await refreshServerList()
})

fileInput.addEventListener('change', () => {
  btnUploadFile.disabled = !(fileInput.files && fileInput.files[0])
})

btnUploadFile.addEventListener('click', async () => {
  const f = fileInput.files && fileInput.files[0]
  if (!f) return
  const ts = new Date().toISOString()
  const title = (titleFallback.value || f.name).trim()
  const id = `${ts}_${title.replace(/\s+/g, '_')}`
  await tryUploadOne({ id, ts, title, blob: f })
  fileInput.value = ''
  titleFallback.value = ''
  btnUploadFile.disabled = true
  await refreshServerList()
})

btnRefresh.addEventListener('click', refreshServerList)

async function tryUploadOne(item) {
  const form = new FormData()
  form.append('id', item.id)
  form.append('ts', item.ts)
  form.append('title', item.title)
  form.append('audio', item.blob, `${item.id}.webm`)

  const res = await fetch('/api/uploadAudio', { method: 'POST', body: form })
  if (!res.ok) throw new Error('upload failed')
}

async function refreshServerList() {
  const res = await fetch('/api/list')
  const data = await res.json()
  serverList.innerHTML = ''
  for (const f of data.files) {
    const li = document.createElement('li')
    li.textContent = f
    serverList.appendChild(li)
  }
}

await refreshServerList()
