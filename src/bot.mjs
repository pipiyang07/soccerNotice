// 常驻进程：保持 WebSocket 长连接，响应群内 @ 消息
// 由 launchd 以 KeepAlive 方式托管（scripts/install-bot.sh）
import { readFileSync } from 'node:fs'
import { getAccessToken, sendGroupMessage } from './qqbot.mjs'
import { replyFor } from './commands.mjs'
import { mergeByFingerprint } from './normalize.mjs'

const INTENTS_GROUP_AT = 1 << 25 // GROUP_AT_MESSAGE_CREATE
const FIXTURES_FILE = 'data/fixtures.json'
const TOKEN_REFRESH_MS = 6000 * 1000 // token 有效期 7200 秒，提前刷新
const MAX_HANDLED = 200 // 已处理消息的 msg_id 缓存，防止重连后重复回复

const appId = process.env.QQ_APP_ID
const appSecret = process.env.QQ_APP_SECRET
if (!appId || !appSecret) {
  console.error('缺少 QQ_APP_ID / QQ_APP_SECRET')
  process.exit(1)
}

let token = ''
let ws = null
let heartbeatTimer = null
let lastSeq = null
let reconnectDelay = 1000
let closing = false
const handled = new Set()

function readFixtures(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8')).fixtures ?? []
  } catch {
    return []
  }
}

/** 近端快照 + 远期扫描合并，近端优先（有中文队名与比分） */
function loadFixtures() {
  const local = readFixtures(FIXTURES_FILE)
  const remote = readFixtures('data/remote.json')
  if (local.length === 0 && remote.length === 0) console.error('赛程数据为空')
  return mergeByFingerprint(remote, local)
}

async function refreshToken() {
  token = await getAccessToken(appId, appSecret)
}

async function gatewayUrl() {
  const res = await fetch('https://api.sgroup.qq.com/gateway', {
    headers: { authorization: `QQBot ${token}` },
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`gateway HTTP ${res.status}`)
  return (await res.json()).url
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }
}

async function onGroupMessage(data) {
  if (handled.has(data.id)) return
  handled.add(data.id)
  if (handled.size > MAX_HANDLED) handled.delete(handled.values().next().value)

  const text = replyFor(data.content, loadFixtures())
  try {
    await sendGroupMessage(token, data.group_openid, text, { msgId: data.id, msgSeq: 1 })
    console.log(`[${new Date().toISOString()}] 回复 ${data.group_openid}：${text.split('\n')[0]}`)
  } catch (error) {
    console.error(`[${new Date().toISOString()}] 回复失败：${error.message}`)
  }
}

async function handlePayload(payload) {
  switch (payload.op) {
    case 10: {
      // Hello：开始心跳并鉴权
      reconnectDelay = 1000
      stopHeartbeat()
      heartbeatTimer = setInterval(() => {
        ws?.send(JSON.stringify({ op: 1, d: lastSeq }))
      }, payload.d.heartbeat_interval)
      ws.send(
        JSON.stringify({
          op: 2,
          d: { token: `QQBot ${token}`, intents: INTENTS_GROUP_AT, shard: [0, 1], properties: {} },
        }),
      )
      break
    }
    case 0:
      if (payload.t === 'READY') console.log(`[${new Date().toISOString()}] 鉴权成功，等待群内 @`)
      else if (payload.t === 'GROUP_AT_MESSAGE_CREATE') await onGroupMessage(payload.d)
      break
    case 7:
      console.log('服务端要求重连')
      ws?.close()
      break
    case 9:
      console.error('session 无效，重连后重新鉴权')
      ws?.close()
      break
    default:
      break
  }
}

function scheduleReconnect() {
  if (closing) return
  const delay = reconnectDelay
  console.log(`[${new Date().toISOString()}] ${delay / 1000}s 后重连`)
  setTimeout(connect, delay)
  reconnectDelay = Math.min(reconnectDelay * 2, 60_000)
}

async function connect() {
  if (closing) return
  try {
    const url = await gatewayUrl()
    ws = new WebSocket(url)
    ws.addEventListener('open', () => console.log(`[${new Date().toISOString()}] 网关已连接`))
    ws.addEventListener('message', (event) => {
      let payload
      try {
        payload = JSON.parse(event.data)
      } catch {
        return
      }
      if (typeof payload.s === 'number') lastSeq = payload.s
      handlePayload(payload).catch((error) => console.error(`处理事件出错：${error.message}`))
    })
    ws.addEventListener('close', () => {
      stopHeartbeat()
      if (!closing) scheduleReconnect()
    })
  } catch (error) {
    console.error(`连接失败：${error.message}`)
    scheduleReconnect()
  }
}

process.on('SIGTERM', () => {
  closing = true
  stopHeartbeat()
  ws?.close()
})

await refreshToken()
setInterval(() => {
  refreshToken().catch((error) => console.error(`刷新 token 失败：${error.message}`))
}, TOKEN_REFRESH_MS)

console.log(`[${new Date().toISOString()}] 启动群命令机器人`)
connect()