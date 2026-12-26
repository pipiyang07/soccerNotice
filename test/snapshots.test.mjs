import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadSchedule } from '../src/snapshots.mjs'
import { replyFor } from '../src/commands.mjs'
import { writeJson } from '../src/state.mjs'

const now = Date.parse('2030-01-01T12:00:00Z')
const fixture = { key: 'dongqiudi:1', source: 'dongqiudi', team: 'U17',
  start: '2030-01-03T12:00:00Z', home: '中国U17', away: '斐济U17',
  state: 'scheduled', tournament: '测试赛事', fp: '2030-01-03|U17' }
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'soccer-snap-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('缺失数据时查询不能断言“没有比赛”', (t) => {
  const schedule = loadSchedule({ directory: setup(t), now })
  assert.equal(schedule.available, false)
  const text = replyFor('/下一场', schedule.fixtures, { schedule, now })
  assert.match(text, /无法读取/)
  assert.doesNotMatch(text, /目前没有待赛/)
})

test('损坏文件被报告为读取失败而不是空赛程', (t) => {
  const dir = setup(t)
  writeFileSync(join(dir, 'fixtures.json'), '{坏数据')
  const schedule = loadSchedule({ directory: dir, now })
  assert.equal(schedule.available, false)
  assert.ok(schedule.warnings.some((w) => /读取失败/.test(w)))
})

test('过期快照仍可展示但必须标注风险', (t) => {
  const dir = setup(t)
  writeJson(join(dir, 'fixtures.json'), { updatedAt: '2029-01-01T00:00:00Z', fixtures: [fixture] })
  const schedule = loadSchedule({ directory: dir, now })
  assert.equal(schedule.available, true)
  assert.equal(schedule.fresh, false)
  const text = replyFor('/下一场', schedule.fixtures, { schedule, now })
  assert.match(text, /已过期/)
  assert.match(text, /仅供参考/)
})

test('新鲜数据正常展示且不带警告', (t) => {
  const dir = setup(t)
  writeJson(join(dir, 'fixtures.json'), { updatedAt: new Date(now - 3600_000).toISOString(), fixtures: [fixture] })
  const schedule = loadSchedule({ directory: dir, now })
  assert.equal(schedule.fresh, true)
  const text = replyFor('/下一场', schedule.fixtures, { schedule, now })
  assert.match(text, /中国U17 vs 斐济U17/)
  assert.doesNotMatch(text, /仅供参考/)
})

test('采集上报部分失败时查询提示结果可能不完整', (t) => {
  const dir = setup(t)
  writeJson(join(dir, 'fixtures.json'), {
    updatedAt: new Date(now - 3600_000).toISOString(), fixtures: [fixture],
    coverage: { fixture: { succeeded: 3, failed: 1 }, schedule: { succeeded: 2, failed: 0 } },
  })
  const schedule = loadSchedule({ directory: dir, now })
  const text = replyFor('/下一场', schedule.fixtures, { schedule, now })
  assert.match(text, /可能不完整/)
})
