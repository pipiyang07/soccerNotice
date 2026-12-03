// 手动补推与定时推送共享发送锁和去重记录；再次发送必须显式加 --force。
// 用法：npm run replay -- <比赛ID> [pre|soon|post] [--force]
import { readJson } from '../src/state.mjs'
import { mergeByFingerprint } from '../src/normalize.mjs'
import { withSentState, deliverNotification } from '../src/notification-state.mjs'
import { getAccessToken, sendGroupMessage } from '../src/qqbot.mjs'
import { preMatchText, soonMatchText, postMatchText } from '../src/notify.mjs'

async function main() {
  const args = process.argv.slice(2)
  const force = args.includes('--force')
  const [target, typeArg] = args.filter((arg) => arg !== '--force')
  if (!target) throw new Error('用法：npm run replay -- <比赛ID> [pre|soon|post] [--force]')
  const groups = [...new Set((process.env.QQ_GROUP_OPENIDS ?? '').split(',').map((s) => s.trim()).filter(Boolean))]
  if (!process.env.QQ_APP_ID || !process.env.QQ_APP_SECRET || !groups.length) throw new Error('缺少 QQ 凭据或群标识')
  await withSentState('data/sent.json', async (state) => {
    const local = readJson('data/fixtures.json', { fixtures: [] }).fixtures
    const remote = readJson('data/remote.json', { fixtures: [] }).fixtures
    const fixture = mergeByFingerprint(remote, local).find((f) =>
      f.id === target || f.key === target || f.aliases?.includes(target))
    if (!fixture) throw new Error(`未找到比赛 ${target}`)
    const type = typeArg ?? (fixture.state === 'finished' ? 'post' : 'pre')
    if (!['pre', 'soon', 'post'].includes(type)) throw new Error('提醒类型必须是 pre、soon 或 post')
    if (type === 'post' && (fixture.state !== 'finished' || !/^\d+-\d+$/.test(fixture.score ?? ''))) {
      throw new Error('比赛尚未结束或比分不完整，不能补推赛后消息')
    }
    if (type !== 'post' && (fixture.state !== 'scheduled' || Date.parse(fixture.start) <= Date.now())) {
      throw new Error('比赛不是有效的待赛状态，不能补推赛前消息')
    }
    const text = type === 'post' ? postMatchText(fixture) : type === 'soon'
      ? soonMatchText(fixture, Math.ceil((Date.parse(fixture.start) - Date.now()) / 60000)) : preMatchText(fixture)
    let token
    for (const group of groups) {
      const sent = await deliverNotification({ fixture, type, group, text }, state, async (item) => {
        token ??= await getAccessToken(process.env.QQ_APP_ID, process.env.QQ_APP_SECRET)
        return sendGroupMessage(token, item.group, item.text)
      }, { force })
      console.log(sent ? `已补推 ${type}` : '已有发送记录，跳过；确需重发请加 --force')
      if (sent) await new Promise((resolve) => setTimeout(resolve, 3000))
    }
  })
}

main().catch((error) => { console.error(error.message); process.exitCode = 1 })
