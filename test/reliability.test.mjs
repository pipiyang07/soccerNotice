import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mergeByFingerprint, matchFingerprint } from '../src/normalize.mjs'
import { dueNotifications } from '../src/notify.mjs'
import { readJson, writeJson, withLock } from '../src/state.mjs'
import { withSentState, deliverNotification, pruneSentState } from '../src/notification-state.mjs'

const start = '2030-01-01T12:00:00Z'
const now = Date.parse(start) - 24 * 3600_000
const a = { key: 'dongqiudi:1', source: 'dongqiudi', team: 'U17', start,
  home: '中国U17', away: '斐济U17', state: 'scheduled', tournament: '测试赛事',
  fp: matchFingerprint(start, 'U17'), observedAt: '2029-12-01T00:00:00Z' }
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'soccer-state-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'sent.json')
}

test('同队同日不同对手或不同开球时刻，不合并', () => {
  const b = { ...a, key: 'dongqiudi:2', away: '日本U17' }
  const c = { ...a, key: 'dongqiudi:3', start: '2030-01-01T14:00:00Z' }
  assert.equal(mergeByFingerprint([a, b, c]).length, 3)
})

test('跨源同场可合并，新的延期状态优先于旧的待赛状态', () => {
  const b = { ...a, key: 'sofascore:2', source: 'sofascore', home: 'China U17', away: 'Fiji U17',
    state: 'postponed', observedAt: '2030-01-02T00:00:00Z' }
  const merged = mergeByFingerprint([b], [a])
  assert.equal(merged.length, 1)
  assert.equal(merged[0].state, 'postponed')
  assert.deepEqual(merged[0].aliases, ['dongqiudi:1', 'sofascore:2'])
  assert.equal(dueNotifications({ fixtures: merged, sentKeys: new Set(), groupOpenids: ['测试群'], now }).length, 0)
})

test('同源ID跨日改期保持同一比赛身份', () => {
  const updated = { ...a, start: '2030-01-02T12:00:00Z', observedAt: '2029-12-02T00:00:00Z' }
  const merged = mergeByFingerprint([a, updated])
  assert.equal(merged.length, 1)
  assert.equal(merged[0].start, updated.start)
  assert.equal(merged[0].notificationId, a.key)
})

test('兼容旧ID、旧指纹和另一数据源的发送记录', () => {
  const b = { ...a, key: 'sofascore:2', source: 'sofascore' }
  const fixtures = mergeByFingerprint([b], [a])
  for (const key of [a.key, a.fp, b.key]) {
    const pending = dueNotifications({ fixtures, sentKeys: new Set([`${key}:pre:测试群`]), groupOpenids: ['测试群'], now })
    assert.equal(pending.length, 0, `旧记录 ${key} 应阻止重发`)
  }
})

test('手动与自动共用去重记录，不给同日其他比赛写模糊发送标记', async (t) => {
  const file = setup(t)
  const item = { fixture: a, type: 'pre', group: '测试群' }
  let count = 0
  await withSentState(file, async (state) => {
    assert.equal(await deliverNotification(item, state, async () => { count += 1 }), true)
    assert.equal(readJson(file).sentKeys.includes(`${a.key}:pre:测试群`), true)
    assert.equal(readJson(file).sentKeys.includes(`${a.fp}:pre:测试群`), false)
  })
  await withSentState(file, (state) => deliverNotification(item, state, async () => { count += 1 }))
  assert.equal(count, 1)
  const b = { ...a, key: 'dongqiudi:2', away: '日本U17' }
  assert.equal(dueNotifications({ fixtures: [b], sentKeys: new Set(readJson(file).sentKeys), groupOpenids: ['测试群'], now }).length, 1)
})

test('发送成功写入时间戳，裁剪只删除有时间且过期的键', async (t) => {
  const file = setup(t)
  const item = { fixture: a, type: 'pre', group: '测试群' }
  await withSentState(file, async (state) => {
    await deliverNotification(item, state, async () => {})
    const key = `${a.key}:pre:测试群`
    assert.ok(Number.isFinite(Date.parse(state.sentAt[key])))
    state.sentAt['dongqiudi:old:pre:测试群'] = '2029-01-01T00:00:00.000Z'
    state.sentKeys.add('dongqiudi:old:pre:测试群')
    state.sentKeys.add('legacy:unknown:pre:测试群')
    assert.equal(pruneSentState(state, Date.parse('2029-12-01T00:00:00Z')), 2)
    assert.equal(state.sentKeys.has('dongqiudi:old:pre:测试群'), false)
    assert.equal(state.sentKeys.has(`${a.key}:pre:测试群`), false)
    assert.equal(state.sentKeys.has('legacy:unknown:pre:测试群'), true)
  })
})

test('第一条成功后第二条失败，第一条记录已保存', async (t) => {
  const file = setup(t)
  await assert.rejects(withSentState(file, async (state) => {
    await deliverNotification({ fixture: a, type: 'pre', group: '甲群' }, state, async () => {})
    await deliverNotification({ fixture: a, type: 'pre', group: '乙群' }, state, async () => { throw new Error('模拟发送失败') })
  }), /模拟发送失败/)
  const saved = readJson(file)
  assert.deepEqual(saved.sentKeys, [`${a.key}:pre:甲群`])
  assert.ok(Number.isFinite(Date.parse(saved.sentAt[`${a.key}:pre:甲群`])))
})

test('JSON损坏不能默默重置去重记录，保存失败不能继续发送', async (t) => {
  const file = setup(t)
  writeFileSync(file, '{坏数据')
  await assert.rejects(withSentState(file, async () => assert.fail('不应发送')), /状态文件读取失败/)
  await assert.rejects(deliverNotification({ fixture: a, type: 'pre', group: '测试群' },
    { sentKeys: new Set(), persist: () => { throw new Error('磁盘满') } }, async () => {}), /磁盘满/)
})

test('互斥锁阻止第二个发送任务，异常退出作用域会释放锁', async (t) => {
  const file = setup(t)
  await withLock(file + '.lock', async () => {
    await assert.rejects(withSentState(file, async () => {}), /任务已在运行/)
  })
  await withSentState(file, async () => {})
})

test('写入失败保留原有完整JSON，并清理临时文件', (t) => {
  const file = setup(t)
  writeJson(file, { original: true })
  const circular = {}; circular.self = circular
  assert.throws(() => writeJson(file, circular))
  assert.deepEqual(readJson(file), { original: true })
  assert.deepEqual(readdirSync(join(file, '..')), ['sent.json'])
})
