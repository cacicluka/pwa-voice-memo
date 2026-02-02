const express = require('express')
const fs = require('fs')
const path = require('path')
const multer = require('multer')
const webpush = require('web-push')

const app = express()
const PORT = process.env.PORT || 3000

app.use(express.json({ limit: '1mb' }))
app.use(express.static('public'))

if (!fs.existsSync('uploads')) fs.mkdirSync('uploads')

const upload = multer({ dest: 'uploads/' })

const SUBS_FILENAME = 'subscriptions.json'
let subscriptions = []
try {
  subscriptions = JSON.parse(fs.readFileSync(SUBS_FILENAME, 'utf-8'))
} catch {
  subscriptions = []
}

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || ''
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || ''
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:test@example.com'

function canPush() {
  return Boolean(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT)
}

async function sendPushToAll(payloadObj) {
  if (!canPush()) return
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
  const payload = JSON.stringify(payloadObj)

  const stillValid = []
  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(sub, payload)
      stillValid.push(sub)
    } catch {}
  }
  subscriptions = stillValid
  fs.writeFileSync(SUBS_FILENAME, JSON.stringify(subscriptions, null, 2))
}

app.get('/api/config', (req, res) => {
  res.json({
    vapidPublicKey: VAPID_PUBLIC_KEY,
    pushEnabled: canPush(),
  })
})

app.post('/api/saveSubscription', (req, res) => {
  const sub = req.body && req.body.sub
  if (!sub) return res.status(400).json({ ok: false })
  subscriptions.push(sub)
  fs.writeFileSync(SUBS_FILENAME, JSON.stringify(subscriptions, null, 2))
  res.json({ ok: true })
})

app.post('/api/uploadAudio', upload.single('audio'), async (req, res) => {
  const id = req.body && req.body.id
  const title = (req.body && req.body.title) || 'Voice memo'

  if (!id || !req.file) return res.status(400).json({ ok: false })

  const ext = path.extname(req.file.originalname || '') || '.webm'
  const finalName = `${id}${ext}`
  fs.renameSync(req.file.path, path.join('uploads', finalName))

  await sendPushToAll({
    title: 'Upload gotov',
    body: `Spremljena je bilješka: ${title}`,
    redirectUrl: '/',
  })

  res.json({ ok: true, id })
})

app.get('/api/list', (req, res) => {
  const files = fs.readdirSync('uploads').filter(f => !f.startsWith('.'))
  res.json({ files })
})

app.use((req, res) => {
  res.status(404).sendFile(path.resolve('public/404.html'))
})

app.listen(PORT, () => {
  console.log(`Listening on ${PORT}`)
})
