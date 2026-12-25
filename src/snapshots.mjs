// 查询不能把损坏、缺失、过期的数据误报成“没有比赛”。
import { readJson } from './state.mjs'
import { mergeByFingerprint } from './normalize.mjs'

export function loadSchedule({ directory = 'data', now = Date.now() } = {}) {
  const warnings = [], lists = [], freshness = []
  let readable = 0
  // 远期快照是可选的补充数据：缺失不告警，避免首次运行就满屏提示；存在但异常才提示。
  for (const [file, label, maxAge, required] of [
    ['fixtures.json', '近期待赛及赛果', 3 * 3600_000, true],
    ['remote.json', '远期赛程', 36 * 3600_000, false],
  ]) {
    try {
      const snapshot = readJson(`${directory}/${file}`, null)
      if (!snapshot) { if (required) warnings.push(`${label}尚未采集`); continue }
      if (!Array.isArray(snapshot.fixtures)) throw new Error('赛程格式异常')
      readable += 1
      lists.push(snapshot.fixtures)
      const time = Date.parse(snapshot.updatedAt)
      const stale = !Number.isFinite(time) || now - time > maxAge || time > now + 60000
      freshness.push(!stale)
      if (stale) warnings.push(`${label}已过期`)
      if (snapshot.coverage && Object.values(snapshot.coverage).some((part) => part.failed > 0)) {
        warnings.push(`${label}部分采集失败，结果可能不完整`)
      }
      if (file === 'remote.json' && snapshot.partitionHealth &&
          Object.values(snapshot.partitionHealth).some((part) => part.ok === false)) {
        warnings.push('远期赛程部分来源或日期分区采集失败，缓存可能过期或不完整')
      }
      if (file === 'remote.json' && snapshot.partitions) {
        const failedKeys = new Set(Object.entries(snapshot.partitionHealth ?? {})
          .filter(([, part]) => part.ok === false).map(([key]) => key))
        const today = new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
        const stalePartition = Object.entries(snapshot.partitions).some(([key, part]) => {
          const dateKey = key.startsWith('dongqiudi:') ? key.slice(10) : null
          if (dateKey && dateKey < today) return false
          const time = Date.parse(part.updatedAt)
          return failedKeys.has(key) || !Number.isFinite(time) || now - time > maxAge || time > now + 60000
        })
        if (stalePartition && !warnings.some((warning) => warning.startsWith('远期赛程部分来源'))) {
          warnings.push('远期赛程存在过期分区，结果可能不完整')
        }
      }
    } catch { warnings.push(`${label}读取失败`) }
  }
  return { fixtures: mergeByFingerprint(...lists), warnings: [...new Set(warnings)],
    available: readable > 0, fresh: freshness.some(Boolean) }
}
