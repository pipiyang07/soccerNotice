import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collectRemote } from '../src/collect-remote.mjs'
import { writeJson, readJson } from '../src/state.mjs'
import { remoteScanDue, recordRemoteAttempt } from '../src/remote-schedule.mjs'
import { loadSchedule } from '../src/snapshots.mjs'

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'soccer-remote-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'remote.json')
}
const now = Date.parse('2030-01-01T00:00:00Z')
const fixture = { key: 'sofascore:1', source: 'sofascore', team: 'U17', start: '2030-01-04T12:00:00Z', home: '中国U17', away: '斐济U17', state: 'scheduled' }
const fail = async () => { throw new Error('模拟断网') }
const base = { today: '2030-01-01', now, offsets: [3], pause: async () => {} }

test('失败分区重试一次后恢复，更新缓存与健康状态', async (t) => {
  const file = setup(t)
  let calls = 0
  const result = await collectRemote({ ...base, file, fetchDay: async () => [],
    fetchSofa: async () => { calls += 1; if (calls === 1) throw new Error('抖动'); return { U17: [] } } })
  assert.equal(result.ok, true)
  assert.equal(calls, 2)
  assert.deepEqual(readJson(file).fixtures, [])
  assert.equal(readJson(file).partitionHealth.sofascore.ok, true)
})

test('两个源成功但零场赛程仍为成功，并清除已成功分区的旧内容', async (t) => {
  const file = setup(t)
  writeJson(file, { updatedAt: new Date(now).toISOString(), fixtures: [fixture] })
  const result = await collectRemote({ ...base, file, fetchDay: async () => [], fetchSofa: async () => ({ U17: [] }) })
  assert.equal(result.ok, true)
  assert.deepEqual(readJson(file).fixtures, [])
})

test('所有请求失败时赛事数据和顶层更新时间保留，并记录失败健康状态', async (t) => {
  const file = setup(t)
  const oldUpdatedAt = '2029-12-31T00:00:00.000Z'
  writeJson(file, { updatedAt: oldUpdatedAt, fixtures: [fixture],
    partitions: { sofascore: { updatedAt: oldUpdatedAt, fixtures: [fixture] } } })
  const result = await collectRemote({ ...base, file, fetchDay: fail, fetchSofa: fail })
  assert.equal(result.ok, false)
  const snapshot = readJson(file)
  assert.equal(snapshot.updatedAt, oldUpdatedAt)
  assert.deepEqual(snapshot.fixtures, [fixture])
  assert.equal(snapshot.partitionHealth.sofascore.ok, false)
  assert.equal(snapshot.partitionHealth['dongqiudi:2030-01-04'].ok, false)
})

test('一个来源失败时保留它的旧快照并向查询暴露分区失败', async (t) => {
  const file = setup(t)
  const dir = file.slice(0, -'/remote.json'.length)
  const oldUpdatedAt = new Date(now - 48 * 3600_000).toISOString()
  writeJson(file, { updatedAt: oldUpdatedAt, fixtures: [fixture],
    partitions: { sofascore: { updatedAt: oldUpdatedAt, fixtures: [fixture] } } })
  const result = await collectRemote({ ...base, file, fetchDay: async () => [], fetchSofa: fail })
  assert.equal(result.ok, true)
  const snapshot = readJson(file)
  assert.equal(snapshot.fixtures[0].key, fixture.key)
  assert.equal(snapshot.partitionHealth.sofascore.ok, false)
  assert.equal(snapshot.partitionHealth.sofascore.updatedAt, oldUpdatedAt)
  const schedule = loadSchedule({ directory: dir, now })
  assert.ok(schedule.warnings.some((warning) => /远期赛程部分来源/.test(warning)))
})

test('日期分区失败保留旧数据，其他日期成功空结果可清空', async (t) => {
  const file = setup(t)
  const a = { ...fixture, source: 'dongqiudi', key: 'dongqiudi:1' }
  const b = { ...a, key: 'dongqiudi:2', start: '2030-01-05T12:00:00Z' }
  writeJson(file, { fixtures: [a, b] })
  await collectRemote({ ...base, offsets: [3, 4], file,
    fetchDay: async (date) => date === '2030-01-04' ? fail() : [], fetchSofa: fail })
  const result = readJson(file)
  assert.deepEqual(result.fixtures.map((f) => f.key), ['dongqiudi:1'])
})

test('每日尝试失败或零结果都不会在十五分钟后自动重扫', () => {
  const health = recordRemoteAttempt({}, '2030-01-01')
  assert.equal(remoteScanDue(health, '2030-01-01'), false)
  assert.equal(remoteScanDue(health, '2030-01-02'), true)
  assert.equal(remoteScanDue({ lastRemoteScanDate: '2030-01-01' }, '2030-01-01'), false)
})
