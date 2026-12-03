import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGateway, createMessageHandler } from '../src/gateway.mjs'

class FakeSocket {
  constructor() { this.readyState = 1; this.sent = []; this.listeners = {} }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn) }
  emit(type, data) { for (const fn of this.listeners[type] ?? []) fn({ data }) }
  send(data) { this.sent.push(JSON.parse(data)) }
  close() { this.readyState = 3; this.emit('close') }
}
function clock() {
  let time = 0, id = 0
  const timers = new Map()
  return {
    now: () => time,
    setTimeout(fn, ms) { const key = ++id; timers.set(key, { fn, at: time + ms }); return key },
    clearTimeout(key) { timers.delete(key) },
    async advance(ms) {
      time += ms
      let ran
      do {
        ran = false
        for (const [key, timer] of [...timers]) if (timer.at <= time) {
          timers.delete(key); timer.fn(); ran = true
          await Promise.resolve()
        }
      } while (ran)
    },
  }
}

test('网关收到Hello后鉴权并发送心跳，无ACK会重连', async () => {
  const c = clock(), sockets = [], logs = []
  const gateway = createGateway({
    credentials: async () => ({ url: 'wss://test', token: 'token' }),
    socketFactory: () => { const s = new FakeSocket(); sockets.push(s); return s },
    timers: c, now: c.now, connectTimeout: 1000, log: (x) => logs.push(x),
  })
  gateway.start()
  await Promise.resolve()
  await Promise.resolve()
  await new Promise((resolve) => setImmediate(resolve))
  sockets[0].emit('message', JSON.stringify({ op: 10, d: { heartbeat_interval: 1000 } }))
  await Promise.resolve()
  await Promise.resolve()
  sockets[0].emit('message', JSON.stringify({ op: 0, t: 'READY', d: {} }))
  await c.advance(1000)
  await c.advance(1000)
  assert.ok(sockets[0].sent.some((packet) => packet.op === 1), JSON.stringify(sockets[0].sent))
  await c.advance(1000)
  assert.match(logs.at(-1), /连接恢复/)
  gateway.stop()
})

test('消息处理成功后才记为已处理，失败可以重试', async () => {
  let attempts = 0, accepted = 0
  const handler = createMessageHandler(async () => { attempts += 1; if (attempts === 1) throw new Error('fail'); accepted += 1 })
  await assert.rejects(handler({ id: 'm1', group_openid: 'g' }, 't'), /fail/)
  await handler({ id: 'm1', group_openid: 'g' }, 't')
  await handler({ id: 'm1', group_openid: 'g' }, 't')
  assert.equal(attempts, 2)
  assert.equal(accepted, 1)
})
