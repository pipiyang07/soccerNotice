// 常驻查询进程：连接及消息去重由可离线测试的网关模块负责。
import { getAccessToken, sendGroupMessage } from './qqbot.mjs'
import { replyFor } from './commands.mjs'
import { loadSchedule } from './snapshots.mjs'
import { createGateway, createMessageHandler } from './gateway.mjs'

const appId = process.env.QQ_APP_ID, secret = process.env.QQ_APP_SECRET
if (!appId || !secret) throw new Error('缺少 QQ_APP_ID / QQ_APP_SECRET')
const groups = new Set((process.env.QQ_GROUP_OPENIDS ?? '').split(',').map((s) => s.trim()).filter(Boolean))
const log = (text) => console.log(`[${new Date().toISOString()}] ${text}`)

const onMessage = createMessageHandler(async (data, token) => {
  if (!groups.has(data.group_openid)) return
  const schedule = loadSchedule()
  const text = replyFor(data.content, schedule.fixtures, { schedule })
  await sendGroupMessage(token, data.group_openid, text, { msgId: data.id, msgSeq: 1 })
  log(`已回复群内查询：${text.split('\n')[0]}`)
})

const gateway = createGateway({
  log, onMessage,
  credentials: async () => {
    const token = await getAccessToken(appId, secret)
    const response = await fetch('https://api.sgroup.qq.com/gateway', {
      headers: { authorization: `QQBot ${token}` }, signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) throw new Error(`网关请求失败：${response.status}`)
    const { url } = await response.json()
    if (typeof url !== 'string' || !url.startsWith('wss://')) throw new Error('网关地址无效')
    return { token, url }
  },
})

for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { gateway.stop(); process.exit(0) })
log('启动群命令机器人')
gateway.start()
