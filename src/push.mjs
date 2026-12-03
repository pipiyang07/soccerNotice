// 自动推送：与手动补推共用互斥锁、去重规则和逐条原子落盘。
import { getAccessToken, sendGroupMessage } from './qqbot.mjs'
import { dueNotifications } from './notify.mjs'
import { mergeByFingerprint } from './normalize.mjs'
import { readJson } from './state.mjs'
import { withSentState, deliverNotification } from './notification-state.mjs'

const appId = process.env.QQ_APP_ID
const appSecret = process.env.QQ_APP_SECRET
const groupOpenids = [...new Set((process.env.QQ_GROUP_OPENIDS ?? '').split(',').map((s) => s.trim()).filter(Boolean))]

async function main() {
  if (!appId || !appSecret || !groupOpenids.length) throw new Error('缺少 QQ_APP_ID / QQ_APP_SECRET / QQ_GROUP_OPENIDS')
  await withSentState('data/sent.json', async (state) => {
    const local = readJson('data/fixtures.json', { fixtures: [] }).fixtures
    const remote = readJson('data/remote.json', { fixtures: [] }).fixtures
    const fixtures = mergeByFingerprint(remote, local)
    const pending = dueNotifications({ fixtures, sentKeys: state.sentKeys, groupOpenids })
    console.log(`待发送 ${pending.length} 条（赛程 ${fixtures.length} 场）`)
    if (!pending.length) return
    const token = await getAccessToken(appId, appSecret)
    for (const item of pending) {
      await deliverNotification(item, state, (message) => sendGroupMessage(token, message.group, message.text))
      console.log(`已发送 ${item.type}：${item.text.split('\n')[0]}`)
      await new Promise((resolve) => setTimeout(resolve, 3000))
    }
  })
}

main().catch((error) => { console.error(error.message); process.exitCode = 1 })
