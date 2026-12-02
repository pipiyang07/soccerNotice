// 远期赛程采集：懂球帝未来 3–45 天 + SofaScore 七队未赛赛程
// 两者按 matchFingerprint 合并，懂球帝优先（中文队名/赛事名更可读）
// 每天只跑一次，由 src/run.mjs 控制
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fetchMatches, bjToday, addDays } from './dongqiudi.mjs'
import { fetchUpcoming } from './sofascore.mjs'
import { normalizeMatch, normalizeSofaEvent } from './normalize.mjs'

const REMOTE_FILE = 'data/remote.json'
const FROM_DAYS = 3 // 近端 4 天由每小时采集负责，这里从第 3 天开始即可
const TO_DAYS = 45
const THROTTLE_MS = 1500

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const today = bjToday()
const now = Date.now()

const dongqiudi = []
const failures = []
let requests = 0

for (let offset = FROM_DAYS; offset <= TO_DAYS; offset += 1) {
  const date = addDays(today, offset)
  requests += 1
  try {
    const matches = await fetchMatches(date, 'fixture')
    for (const match of matches) {
      const fixture = normalizeMatch(match)
      if (fixture) dongqiudi.push(fixture)
    }
  } catch (error) {
    failures.push(`${date}: ${error.message}`)
  }
  await sleep(THROTTLE_MS)
}
console.log(`懂球帝远端：扫描 ${requests} 天，国字号 ${dongqiudi.length} 场，失败 ${failures.length} 天`)

let sofa = []
try {
  const raw = await fetchUpcoming()
  for (const [team, events] of Object.entries(raw)) {
    for (const event of events) sofa.push(normalizeSofaEvent(event, team))
  }
  console.log(`SofaScore：国字号 ${sofa.length} 场`)
} catch (error) {
  failures.push(`sofascore: ${error.message}`)
  console.error(`SofaScore 抓取失败：${error.message}`)
}

// 合并：先放 SofaScore，再用懂球帝覆盖同一指纹的记录
const merged = new Map()
for (const fixture of sofa) merged.set(fixture.fp, fixture)
for (const fixture of dongqiudi) merged.set(fixture.fp, fixture)

const fixtures = [...merged.values()]
  .filter((f) => new Date(f.start).getTime() > now)
  .sort((a, b) => a.start.localeCompare(b.start))

mkdirSync('data', { recursive: true })
writeFileSync(
  REMOTE_FILE,
  JSON.stringify({ updatedAt: new Date().toISOString(), fixtures }, null, 2) + '\n',
)

console.log(`远期赛程共 ${fixtures.length} 场，已写入 ${REMOTE_FILE}`)
for (const f of fixtures.slice(0, 10)) {
  console.log(`  ${f.start.slice(0, 10)} ${f.team.padEnd(4)} ${f.home} vs ${f.away} [${f.tournament}] (${f.source})`)
}

// 只有两个源都失败才算整体失败，否则远端扫描的部分失败不影响主链路
if (dongqiudi.length === 0 && sofa.length === 0) {
  console.error('两个远期数据源都没有结果')
  process.exitCode = 1
}