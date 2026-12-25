// 分区保存远期赛程：成功空结果可清空对应分区，失败只保留该分区旧缓存。
import { pathToFileURL } from 'node:url'
import { fetchMatches, bjToday, addDays } from './dongqiudi.mjs'
import { fetchUpcoming } from './sofascore.mjs'
import { normalizeMatch, normalizeSofaEvent, mergeByFingerprint } from './normalize.mjs'
import { readJson, writeJson, withLock } from './state.mjs'

export const REMOTE_TIMEOUT_MS = 4 * 60_000

export async function collectRemote({
  file = 'data/remote.json', today = bjToday(), now = Date.now(),
  fetchDay = fetchMatches, fetchSofa = fetchUpcoming,
  offsets = Array.from({ length: 43 }, (_, i) => i + 3),
  pause = () => new Promise((resolve) => setTimeout(resolve, 1500)),
} = {}) {
  const previous = readJson(file, { fixtures: [] })
  // 兼容旧快照：保留来源，不把跨源合并结果当成所有来源都成功。
  const partitions = structuredClone(previous.partitions ?? {})
  if (!previous.partitions) {
    for (const fixture of previous.fixtures) {
      const key = fixture.source === 'sofascore' ? 'sofascore' : `dongqiudi:${new Date(fixture.start).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })}`
      partitions[key] ??= { updatedAt: previous.updatedAt, fixtures: [] }
      partitions[key].fixtures.push(fixture)
    }
  }
  const checkedAt = new Date(now).toISOString()
  const failures = []
  const partitionHealth = structuredClone(previous.partitionHealth ?? {})
  let succeeded = 0
  const fetchRemoteWithRetry = async (fetcher) => {
    try {
      return await fetcher()
    } catch (firstError) {
      await pause()
      try {
        return await fetcher()
      } catch (secondError) {
        secondError.cause = firstError
        throw secondError
      }
    }
  }
  for (const offset of offsets) {
    const date = addDays(today, offset)
    const key = `dongqiudi:${date}`
    try {
      const matches = await fetchRemoteWithRetry(() => fetchDay(date, 'fixture'))
      if (!Array.isArray(matches)) throw new Error('赛程响应不是数组')
      const fixtures = matches.map((match) => normalizeMatch(match)).filter(Boolean)
        .map((fixture) => ({ ...fixture, observedAt: checkedAt }))
      partitions[key] = { updatedAt: checkedAt, fixtures }
      partitionHealth[key] = { checkedAt, ok: true, updatedAt: checkedAt }
      succeeded += 1
    } catch (error) {
      const reason = `${date}：${error.message}`
      failures.push(reason)
      partitionHealth[key] = {
        checkedAt, ok: false, updatedAt: partitions[key]?.updatedAt ?? null, error: reason,
      }
    }
    await pause()
  }
  try {
    const raw = await fetchRemoteWithRetry(() => fetchSofa())
    const fixtures = Object.entries(raw).flatMap(([team, events]) => {
      if (!Array.isArray(events)) throw new Error('SofaScore 赛程响应不是数组')
      return events.map((event) => ({ ...normalizeSofaEvent(event, team), observedAt: checkedAt }))
    })
    partitions.sofascore = { updatedAt: checkedAt, fixtures }
    partitionHealth.sofascore = { checkedAt, ok: true, updatedAt: checkedAt }
    succeeded += 1
  } catch (error) {
    const reason = `SofaScore：${error.message}`
    failures.push(reason)
    partitionHealth.sofascore = {
      checkedAt, ok: false, updatedAt: partitions.sofascore?.updatedAt ?? null, error: reason,
    }
  }

  // 全部失败时不改写赛事数据和顶层更新时间，但仍持久化失败健康状态供查询告警。
  if (succeeded === 0) {
    writeJson(file, { ...previous, partitionHealth, failures })
    console.error('远期请求全部失败，保留原赛程并记录分区失败状态')
    return { ok: false, failures }
  }
  const retainFrom = now - 7 * 86400_000
  for (const [key, partition] of Object.entries(partitions)) {
    partition.fixtures = partition.fixtures.filter((fixture) => Date.parse(fixture.start) >= retainFrom)
    if (!partition.fixtures.length && key !== 'sofascore' && key.slice(10) < today) delete partitions[key]
  }
  const fixtures = mergeByFingerprint(...Object.values(partitions).map((part) => part.fixtures))
  writeJson(file, { updatedAt: checkedAt, fixtures, partitions, partitionHealth, failures })
  console.log(`远期扫描：成功 ${succeeded} 个分区，失败 ${failures.length} 个分区，保留 ${fixtures.length} 场`)
  return { ok: true, failures }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // 硬上限也覆盖浏览器或网络库挂起；原子写入保证超时不会破坏旧快照。
  const deadline = setTimeout(() => { console.error('远期扫描超过四分钟，终止本次运行'); process.exit(1) }, REMOTE_TIMEOUT_MS)
  try {
    const result = await withLock('data/remote.lock', () => collectRemote())
    if (!result.ok) process.exitCode = 1
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  } finally {
    clearTimeout(deadline)
  }
}
