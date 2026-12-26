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
      if (snapshot.failures?.length) warnings.push(`${label}部分采集失败，可能沿用旧数据`)
      if (snapshot.coverage && Object.values(snapshot.coverage).some((part) => part.failed > 0)) {
        warnings.push(`${label}部分采集失败，结果可能不完整`)
      }
    } catch { warnings.push(`${label}读取失败`) }
  }
  return { fixtures: mergeByFingerprint(...lists), warnings: [...new Set(warnings)],
    available: readable > 0, fresh: freshness.some(Boolean) }
}
