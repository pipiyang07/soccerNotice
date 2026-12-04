import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collectRemote } from '../src/collect-remote.mjs'
import { writeJson, readJson } from '../src/state.mjs'
import { remoteScanDue, recordRemoteAttempt } from '../src/remote-schedule.mjs'

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'soccer-remote-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'remote.json')
}
const now = Date.parse('2030-01-01T00:00:00Z')
const fixture = { key: 'sofascore:1', source: 'sofascore', team: 'U17', start: '2030-01-04T12:00:00Z', home: '中国U17', away: '斐济U17', state: 'scheduled' }
const fail = async () => { throw new Error('模拟断网') }
const base = { today: '2030-01-01', now, offsets: [3], pause: async () => {} }

test('两个源成功但零场赛程仍为成功，并清除已成功分区的旧内容', async (t) => {
  const file = setup(t)
  writeJson(file, { updatedAt: new Date(now).toISOString(), fixtures: [fixture] })
  const result = await collectRemote({ ...base, file, fetchDay: async () => [], fetchSofa: async () => ({ U17: [] }) })
  assert.equal(result.ok, true)
  assert.deepEqual(readJson(file).fixtures, [])
})

test('所有请求失败时快照字节不变', async (t) => {
  const file = setup(t)
  writeJson(file, { fixtures: [fixture] })
  const before = readFileSync(file, 'utf8')
  const result = await collectRemote({ ...base, file, fetchDay: fail, fetchSofa: fail })
  assert.equal(result.ok, false)
  assert.equal(readFileSync(file, 'utf8'), before)
})

test('一个来源失败时保留它的旧快照', async (t) => {
  const file = setup(t)
  writeJson(file, { updatedAt: new Date(now).toISOString(), fixtures: [fixture] })
  const result = await collectRemote({ ...base, file, fetchDay: async () => [], fetchSofa: fail })
  assert.equal(result.ok, true)
  const snapshot = readJson(file)
  assert.equal(snapshot.fixtures[0].key, fixture.key)
  assert.equal(result.failures.length, 1)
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
