// 本地维护：日志轮转、状态快照备份；只处理本地文件，不调用外部服务。
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const logs = join(root, 'logs')
const data = join(root, 'data')
const backup = join(root, 'backups')
const day = new Date().toISOString().slice(0, 10)
const month30 = Date.now() - 30 * 86400_000
mkdirSync(logs, { recursive: true }); mkdirSync(backup, { recursive: true })
for (const file of ['run.log', 'bot.log', 'bot.err.log', 'launchd.err.log']) {
  const source = join(logs, file)
  if (!existsSync(source) || statSync(source).size < 5 * 1024 * 1024) continue
  renameSync(source, `${source}.${day}`)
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

// sent.json 按照 key 头部的 ISO 日期剪切 30 天以前的记录，避免文件无限增长
const sentFile = join(data, 'sent.json')
if (existsSync(sentFile)) {
  try {
    const { readFileSync, writeFileSync } = await import('node:fs')
    const sent = JSON.parse(readFileSync(sentFile, 'utf8'))
    if (Array.isArray(sent.sentKeys)) {
      const before = sent.sentKeys.length
      sent.sentKeys = sent.sentKeys.filter((key) => {
        // key 格式有两种： "source:id:type:group" 或 "YYYY-MM-DD|team:type:group"
        // 取开头日期部分判断：包含 ISO 日期的才裁剪，没有日期的保留
        const match = /^(\d{4}-\d{2}-\d{2})/.exec(key)
        if (!match) return true
        return Date.parse(match[1]) >= month30
      })
      if (sent.sentKeys.length < before) {
        writeFileSync(sentFile, JSON.stringify(sent, null, 2) + '\n')
        console.log(`裁剪 sent.json：${before} → ${sent.sentKeys.length} 条记录`)
      }
    }
  } catch (e) { console.error('裁剪 sent.json 失败：', e.message) }
}

console.log(`维护完成：日志轮转、数据备份 ${snapshot}`)
