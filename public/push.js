const btnPush = document.getElementById('btnPush')
const pushState = document.getElementById('pushState')

const cfgRes = await fetch('/api/config')
const cfg = await cfgRes.json()

const canPush = 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window

function setEnabledState(text) {
  pushState.textContent = text
  btnPush.disabled = true
}

function setDisabledState(text) {
  pushState.textContent = text
  btnPush.disabled = true
}

function setReadyState(text) {
  pushState.textContent = text
  btnPush.disabled = false
}

if (!canPush) {
  setDisabledState('Push nije podržan u ovom pregledniku.')
}

if (!cfg.pushEnabled) {
  setDisabledState('Push nije konfiguriran na serveru.')
}

if (!cfg.vapidPublicKey || typeof cfg.vapidPublicKey !== 'string') {
  setDisabledState('Nedostaje VAPID public key.')
}

if (canPush && cfg.pushEnabled && cfg.vapidPublicKey) {
  const reg = await navigator.serviceWorker.ready
  const existing = await reg.pushManager.getSubscription()

  if (existing) {
    setEnabledState('Push aktivan.')
  } else {
    setReadyState('Push nije aktivan.')
  }
}

btnPush?.addEventListener('click', async () => {
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') {
    pushState.textContent = 'Notifikacije nisu dopuštene.'
    return
  }

  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()

  if (!sub) {
    let appServerKey
    try {
      appServerKey = urlBase64ToUint8Array(cfg.vapidPublicKey)
    } catch {
      pushState.textContent = 'Greška kod dekodiranja VAPID ključa.'
      return
    }

    if (appServerKey.length !== 65) {
      pushState.textContent = `Neispravan VAPID ključ. Duljina je ${appServerKey.length}, treba biti 65.`
      return
    }

    if (appServerKey[0] !== 4) {
      pushState.textContent = `Neispravan VAPID ključ. Prvi bajt je ${appServerKey[0]}, treba biti 4.`
      return
    }

    try {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey,
      })
    } catch (e) {
      pushState.textContent = `Subscribe nije uspio: ${e && e.name ? e.name : 'greska'}`
      return
    }

    const res = await fetch('/api/saveSubscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sub }),
    })

    if (!res.ok) {
      pushState.textContent = 'Greška kod spremanja pretplate.'
      return
    }
  }

  setEnabledState('Push aktivan.')
})

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')

  const rawData = atob(base64)
  const outputArray = new Uint8Array(rawData.length)

  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i)
  }

  return outputArray
}
