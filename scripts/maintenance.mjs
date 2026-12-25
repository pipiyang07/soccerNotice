// 本地维护：日志轮转、状态快照备份；只处理本地文件，不调用外部服务。
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, renameSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { pruneSentState, withSentState } from '../src/notification-state.mjs'

const root = process.cwd()
const logs = join(root, 'logs')
const data = join(root, 'data')
const backup = join(root, 'backups')
const day = new Date().toISOString().slice(0, 10)
const month30 = Date.now() - 30 * 86400_000
const archiveStamp = new Date().toISOString().replace(/[:.]/g, '-')
let rotatedBotLog = false
mkdirSync(logs, { recursive: true }); mkdirSync(backup, { recursive: true })
for (const file of ['run.log', 'bot.log', 'bot.err.log', 'launchd.err.log', 'maintenance.log', 'maintenance.err.log']) {
  const source = join(logs, file)
  if (!existsSync(source) || statSync(source).size < 5 * 1024 * 1024) continue
  renameSync(source, `${source}.${archiveStamp}`)
  if (file === 'bot.log' || file === 'bot.err.log') rotatedBotLog = true
}
if (rotatedBotLog) {
  try {
    execFileSync('/bin/launchctl', ['kickstart', '-k', `gui/${process.getuid()}/com.pipiyang.soccernotice.bot`])
  } catch (error) {
    console.error(`bot 日志已轮转，但重启常驻进程失败：${error.message}`)
  }
}
const snapshot = join(backup, `data-${day}`)
mkdirSync(snapshot, { recursive: true })
for (const file of ['fixtures.json', 'remote.json', 'sent.json', 'health.json', 'collection-health.json']) {
  const source = join(data, file)
  if (existsSync(source)) copyFileSync(source, join(snapshot, file))
}
const cutoff = Date.now() - 14 * 86400_000
for (const name of readdirSync(backup)) {
  const path = join(backup, name)
  if (statSync(path).mtimeMs < cutoff) rmSync(path, { recursive: true, force: true })
}

// 发送记录用独立锁与原子写入维护；只有带发送时间的记录才可安全裁剪。
const sentFile = join(data, 'sent.json')
if (existsSync(sentFile)) {
  try {
    await withSentState(sentFile, ({ sentKeys, sentAt, persist }) => {
      const removed = pruneSentState({ sentKeys, sentAt }, month30)
      if (removed > 0) {
        persist()
        console.log(`裁剪 sent.json：删除 ${removed} 条过期记录，剩余 ${sentKeys.size} 条`)
      }
    })
  } catch (e) { console.error('裁剪 sent.json 失败：', e.message) }
}

// 删除 30 天前的归档日志；对活跃 launchd 输出文件，仅改名不释放进程持有的句柄，
// 因此轮转后再重启常驻 bot，让它重新打开当前日志路径。
for (const name of readdirSync(logs)) {
  if (!/\.(?:log|err\.log)\.\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/.test(name)) continue
  const path = join(logs, name)
  if (statSync(path).mtimeMs < month30) rmSync(path, { force: true })
}

console.log(`维护完成：日志轮转、数据备份 ${snapshot}`)
