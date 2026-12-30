// public/sw.js
// Service worker mínimo: entrega push notifications e trata o clique nelas.
// Notificação de corrida nova ("rideAlert") ganha botões de valor — Tarifa
// iUser, Minha tarifa e "Outro valor" (campo de texto) — que mandam a
// candidatura direto, sem abrir o app. Tocar no corpo abre o mapa da corrida.

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

const formatBRL = (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ',')

// Monta os botões conforme o que o aparelho suporta: Notification.maxActions
// é 2 em alguns Androids/desktops e 3 em outros. Com só 2, fica um botão só
// com o valor do plano que o motorista prefere (sem rótulo) + Outro valor.
function rideActions(alert) {
  if (alert.offeredPrice != null) {
    return [{ action: 'apply-offered', title: 'Aceitar frete ' + formatBRL(alert.offeredPrice) }]
  }
  const platform = { action: 'apply-platform', title: 'iUser ' + formatBRL(alert.platformPrice) }
  // "Minha" só aparece se o motorista está no plano de tarifa própria — valores
  // próprios salvos de antes não contam se ele voltou pra tarifa iUser.
  const usesCustom = alert.customPrice != null && alert.preferredPrice === alert.customPrice
  const custom = usesCustom ? { action: 'apply-custom', title: 'Minha ' + formatBRL(alert.customPrice) } : null
  const edit = { action: 'apply-edit', type: 'text', title: 'Outro valor', placeholder: 'Valor em R$ (ex: 25,50)' }
  const max = (self.Notification && self.Notification.maxActions) || 2
  if (max >= 3) return custom ? [platform, custom, edit] : [platform, edit]
  const preferred = alert.preferredPrice != null ? alert.preferredPrice : alert.platformPrice
  return [{ action: 'apply-preferred', title: formatBRL(preferred) }, edit]
}

function showPushNotification(data) {
  const alert = data.rideAlert
  const options = {
    body: alert ? data.body + '\nToque para ver no mapa' : data.body,
    // Mensagem de chat: a foto de quem mandou aparece no cartão da notificação
    icon: data.icon || '/android-chrome-192x192.png',
    badge: '/favicon-128x128.png',
    tag: data.tag || `iuser-${Date.now()}`,
    // Som e vibração do sistema: renotify faz tocar de novo mesmo com a mesma tag;
    // urgent (corrida nova, motorista chegando) fica na tela até a pessoa tocar.
    renotify: true,
    silent: false,
    vibrate: data.urgent ? [300, 120, 300, 120, 500] : [200, 100, 200],
    requireInteraction: !!data.urgent,
    data: { url: data.url || '/', rideAlert: alert || null, replyAction: data.replyAction || null },
  }
  if (alert) options.actions = rideActions(alert)
  // Aviso da ilha com resposta pronta (ex.: o entregador chegou → "Já estou descendo"): um botão que responde sem abrir o app
  else if (data.replyAction) options.actions = [{ action: 'live-reply', title: data.replyAction.label }]
  return self.registration.showNotification(data.title, options)
}

self.addEventListener('push', (event) => {
  let data = { title: 'iUser', body: 'Você tem uma nova notificação!', url: '/' }
  try {
    if (event.data) data = { ...data, ...event.data.json() }
  } catch (e) {
    if (event.data) data.body = event.data.text()
  }
  // Mensagem de chat com a pessoa olhando justamente essa conversa agora: não precisa avisar (ela já vê na tela)
  if (data.chat && data.url) {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        const target = new URL(data.url, self.location.origin)
        const watching = clientList.some((c) => {
          try {
            const u = new URL(c.url)
            return c.visibilityState === 'visible' && u.pathname === target.pathname && u.searchParams.get('c') === target.searchParams.get('c')
          } catch (e) { return false }
        })
        return watching ? undefined : showPushNotification(data)
      })
    )
    return
  }
  // Aviso da ilha com o app aberto e visível: a ilha já mostrou, o aparelho não repete
  if (data.live) {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        const watching = clientList.some((c) => c.visibilityState === 'visible')
        return watching ? undefined : showPushNotification(data)
      })
    )
    return
  }
  // Corrida nova com o app aberto e visível numa página que JÁ MOSTRA as corridas/entregas: a lista está na tela, o aparelho não repete.
  // (mesmos prefixos de src/lib/alertSuppression.ts, ALERT_SEEN_ON.new_ride — `npm run test:alert-suppression` confere)
  if (data.rideAlert) {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        const watching = clientList.some((c) => {
          try {
            const p = new URL(c.url).pathname.replace(/^\/homepage(?=\/)/, '')
            return c.visibilityState === 'visible' && ['/aceitar-corridas', '/entregas', '/canal-do-motorista'].some((x) => p === x || p.startsWith(x + '/'))
          } catch (e) { return false }
        })
        return watching ? undefined : showPushNotification(data)
      })
    )
    return
  }
  event.waitUntil(showPushNotification(data))
})

// O app aberto (DriverRideAlertListener) pede a mesma notificação pelo
// service worker, assim o formato dos botões fica num lugar só.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'show-ride-alert') {
    event.waitUntil(showPushNotification(event.data.payload))
  }
})

function openApp(targetUrl) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
    for (const client of clientList) {
      if (client.url.includes(self.registration.scope) && 'focus' in client) {
        client.focus()
        if ('navigate' in client) client.navigate(targetUrl)
        return
      }
    }
    return self.clients.openWindow(targetUrl)
  })
}

async function applyFromNotification(event, data) {
  const alert = data.rideAlert
  const targetUrl = data.url || '/aceitar-corridas'
  let price = null
  if (event.action === 'apply-platform') price = alert.platformPrice
  else if (event.action === 'apply-preferred') price = alert.preferredPrice != null ? alert.preferredPrice : alert.platformPrice
  else if (event.action === 'apply-custom') price = alert.customPrice
  else if (event.action === 'apply-offered') price = alert.offeredPrice
  else if (event.action === 'apply-edit') {
    // Sem campo de texto (navegador sem suporte): abre o mapa pra digitar lá.
    if (!event.reply) return openApp(targetUrl)
    price = parseFloat(String(event.reply).replace(/[^0-9,.]/g, '').replace(',', '.'))
  }

  const notify = (title, body, url) =>
    self.registration.showNotification(title, {
      body,
      icon: '/android-chrome-192x192.png',
      badge: '/favicon-128x128.png',
      tag: `ride-apply-${alert.rideId}`,
      data: { url },
    })

  if (!(price > 0)) return notify('Valor inválido', 'Toque para abrir a corrida e digitar o valor.', targetUrl)

  try {
    const res = await fetch('/api/rides/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ rideId: alert.rideId, price }),
    })
    const json = await res.json().catch(() => ({}))
    if (res.ok) {
      return notify('Candidatura enviada!', 'Você se candidatou por ' + formatBRL(price) + '. Aguarde o passageiro decidir.', '/aceitar-corridas')
    }
    const body = res.status === 401 ? 'Abra o iUser e entre na sua conta pra se candidatar.' : (json.error || 'Toque para abrir a corrida.')
    return notify('Não deu pra se candidatar', body, targetUrl)
  } catch (e) {
    return notify('Sem conexão', 'Não deu pra enviar sua candidatura. Toque para abrir a corrida.', targetUrl)
  }
}

async function replyFromNotification(data) {
  const r = data.replyAction
  const notify = (title, body) =>
    self.registration.showNotification(title, { body, icon: '/android-chrome-192x192.png', badge: '/favicon-128x128.png', tag: 'live-reply-' + r.rideId, data: { url: data.url || '/' } })
  try {
    const res = await fetch('/api/deliveries/reply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ rideId: r.rideId, code: r.code }),
    })
    const json = await res.json().catch(() => ({}))
    if (res.ok) return notify('Resposta enviada', '“' + r.label + '”')
    return notify('Não deu para responder', res.status === 401 ? 'Abra o iUser e entre na sua conta.' : (json.error || 'Toque para abrir.'))
  } catch (e) {
    return notify('Sem conexão', 'Não deu para enviar a resposta. Toque para abrir.')
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = event.notification.data || {}

  if (event.action === 'live-reply' && data.replyAction) {
    event.waitUntil(replyFromNotification(data))
    return
  }

  if (event.action && event.action.startsWith('apply-') && data.rideAlert) {
    event.waitUntil(applyFromNotification(event, data))
    return
  }

  event.waitUntil(openApp(data.url || '/'))
})
