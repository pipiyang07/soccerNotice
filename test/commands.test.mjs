import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCommand, upcomingReply, replyFor } from '../src/commands.mjs'

const NOW = Date.parse('2026-11-26T08:00:00.000Z')

function fixture(id, hoursFromNow, overrides = {}) {
  return {
    key: `dongqiudi:${id}`,
    id: String(id),
    team: 'U17',
    start: new Date(NOW + hoursFromNow * 3600_000).toISOString(),
    home: '中国U17',
    away: '斐济U17',
    tournament: 'U17世界杯',
    state: 'scheduled',
    score: null,
    ...overrides,
  }
}

test('parseCommand 识别查询与其它输入', () => {
  for (const input of ['', ' ', '/下一场', '下一场', '赛程', ' /比赛 ', 'upcoming']) {
    assert.equal(parseCommand(input), 'upcoming', `「${input}」应识别为查询`)
  }
  for (const input of ['你好', '比分', '/help']) {
    assert.equal(parseCommand(input), 'help', `「${input}」应识别为帮助`)
  }
})

test('upcomingReply 只列出未开赛的比赛且按时间排序', () => {
  const fixtures = [
    fixture(3, 100),
    fixture(1, 5),
    fixture(2, 20),
    fixture(4, -10), // 已开赛，应被排除
    fixture(5, 30, { state: 'finished', score: '1-0' }), // 已结束，应被排除
  ]
  const text = upcomingReply(fixtures, { now: NOW })
  assert.match(text, /最近 3 场未开赛比赛/)
  const order = text.match(/中国U17 vs 斐济U17/g)
  assert.equal(order.length, 3)
  // 第一场应是 5 小时后的那场（id:1）
  assert.ok(text.indexOf('11/26') >= 0)
})

test('upcomingReply 不足 3 场时说明场次不够', () => {
  const text = upcomingReply([fixture(1, 5), fixture(2, -1, { start: new Date(NOW - 3600_000).toISOString() })], {
    now: NOW,
  })
  assert.match(text, /目前只有 1 场未开赛比赛/)
  assert.match(text, /暂无更多待赛比赛/)
})

test('upcomingReply 没有待赛时给出空态文案', () => {
  const text = upcomingReply([fixture(1, -5)], { now: NOW })
  assert.match(text, /目前没有待赛/)
})

test('replyFor 按命令返回不同内容', () => {
  assert.match(replyFor('/下一场', [fixture(1, 5)], { now: NOW }), /未开赛比赛/)
  assert.match(replyFor('随便说点什么', []), /中国国字号赛程机器人/)
})

test('回复文案带北京时间与赛事名', () => {
  const text = upcomingReply([fixture(1, 7)], { now: NOW }) // NOW 是 08:00Z，+7h = 15:00Z = 北京 23:00
  assert.match(text, /11\/26 23:00/)
  assert.match(text, /U17世界杯/)
})