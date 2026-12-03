// 可注入时钟和连接工厂，离线验证断线、半开连接及睡眠唤醒后的恢复。
export function createGateway({ credentials, socketFactory = (url) => new WebSocket(url), onMessage,
  timers = globalThis, log = console.log, now = Date.now, connectTimeout = 20_000,
  refreshAfter = 100 * 60_000 }) {
  let stopped = true, socket, reconnectTimer, deadline, heartbeat, refreshTimer
  let sequence = null, awaitingAck = false, lastTick = 0, delay = 1000, generation = 0
  let sessionToken
  const clear = () => {
    for (const timer of [deadline, heartbeat, refreshTimer]) timers.clearTimeout(timer)
    deadline = heartbeat = refreshTimer = undefined
  }
  function reconnect(reason) {
    if (stopped || reconnectTimer !== undefined) return
    generation += 1
    clear()
    const old = socket
    socket = undefined
    try { old?.close() } catch {}
    log(`连接恢复：${reason}，${delay / 1000} 秒后重试`)
    reconnectTimer = timers.setTimeout(() => { reconnectTimer = undefined; connect() }, delay)
    delay = Math.min(delay * 2, 60_000)
  }
  async function connect() {
    if (stopped) return
    const current = ++generation
    sequence = null
    awaitingAck = false
    deadline = timers.setTimeout(() => reconnect('连接或鉴权超时'), connectTimeout)
    try {
      const { url, token } = await credentials()
      if (stopped || current !== generation) return
      sessionToken = token
      const ws = socketFactory(url)
      socket = ws
      const active = () => !stopped && current === generation && socket === ws
      const send = (body) => {
        if (!active() || ws.readyState !== 1) throw new Error('连接未就绪')
        ws.send(JSON.stringify(body))
      }
      ws.addEventListener('error', () => { if (active()) reconnect('连接错误') })
      ws.addEventListener('close', () => { if (active()) reconnect('连接关闭') })
      ws.addEventListener('message', (event) => {
        if (!active()) return
        try {
          const packet = JSON.parse(event.data)
          if (Number.isInteger(packet.s)) sequence = packet.s
          if (packet.op === 10) {
            const interval = packet.d?.heartbeat_interval
            if (!Number.isFinite(interval) || interval < 1000 || interval > 120000) throw new Error('心跳间隔异常')
            timers.clearTimeout(heartbeat)
            lastTick = now()
            const tick = () => {
              if (!active()) return
              if (awaitingAck || now() - lastTick > interval * 2) return reconnect('心跳应答超时或系统刚唤醒')
              try {
                send({ op: 1, d: sequence })
                awaitingAck = true
                lastTick = now()
                heartbeat = timers.setTimeout(tick, interval)
              } catch { reconnect('心跳发送失败') }
            }
            heartbeat = timers.setTimeout(tick, interval)
            send({ op: 2, d: { token: `QQBot ${token}`, intents: 1 << 25, shard: [0, 1], properties: {} } })
          } else if (packet.op === 11) awaitingAck = false
          else if (packet.op === 7 || packet.op === 9) reconnect('服务端要求重新连接或鉴权')
          else if (packet.op === 0 && packet.t === 'READY') {
            timers.clearTimeout(deadline)
            timers.clearTimeout(refreshTimer)
            delay = 1000
            log('鉴权成功，等待群内 @')
            refreshTimer = timers.setTimeout(() => reconnect('刷新令牌并重新鉴权'), refreshAfter)
          } else if (packet.op === 0 && packet.t === 'GROUP_AT_MESSAGE_CREATE') {
            Promise.resolve(onMessage(packet.d, sessionToken)).catch((error) => log(`回复失败：${error.message}`))
          }
        } catch (error) { reconnect(`事件处理异常：${error.message}`) }
      })
    } catch (error) { if (!stopped && current === generation) reconnect(error.message) }
  }
  return {
    start() { if (!stopped) return; stopped = false; connect() },
    stop() {
      stopped = true
      generation += 1
      clear()
      timers.clearTimeout(reconnectTimer)
      reconnectTimer = undefined
      const old = socket; socket = undefined
      try { old?.close() } catch {}
    },
  }
}

// 只在回复成功后记为已处理；并发重复事件不重复发起请求。
export function createMessageHandler(reply, maxHandled = 200) {
  const handled = new Set(), pending = new Set()
  return async (data, token) => {
    if (!data?.id || !data.group_openid || handled.has(data.id) || pending.has(data.id)) return
    pending.add(data.id)
    try {
      await reply(data, token)
      handled.add(data.id)
      if (handled.size > maxHandled) handled.delete(handled.values().next().value)
    } finally { pending.delete(data.id) }
  }
}
