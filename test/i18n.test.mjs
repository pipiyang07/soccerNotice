import { test } from 'node:test'
import assert from 'node:assert/strict'
import { translateTeamName, translateTournament } from '../src/i18n.mjs'
import { normalizeSofaEvent } from '../src/normalize.mjs'

test('translateTeamName 翻译国家名与年龄组', () => {
  assert.equal(translateTeamName('China'), '中国')
  assert.equal(translateTeamName('China U17'), '中国U17')
  assert.equal(translateTeamName('Iran'), '伊朗')
  assert.equal(translateTeamName('Kyrgyzstan'), '吉尔吉斯斯坦')
  assert.equal(translateTeamName('Fiji U17'), '斐济U17')
  assert.equal(translateTeamName('Serbia U17'), '塞尔维亚U17')
  assert.equal(translateTeamName('Chinese Taipei U17'), '中国台北U17')
})

test('translateTeamName 未收录时使用中文兜底', () => {
  assert.equal(translateTeamName('Atlantis'), '未知对手（Atlantis）')
  assert.equal(translateTeamName('斐济U17'), '斐济U17')
  assert.equal(translateTeamName(''), '')
})

test('translateTournament 翻译赛事名并补年份与分组', () => {
  assert.equal(translateTournament('AFC Asian Cup, Group C'), '亚洲杯 · C 组')
  assert.equal(translateTournament('U17 FIFA World Cup, Group H'), 'U17世界杯 · H 组')
  assert.equal(translateTournament('International Friendly Games'), '国际友谊赛')
})

test('translateTournament 处理淘汰赛阶段与预选赛', () => {
  assert.equal(
    translateTournament('Asian Games, Knockout stage'),
    '亚运会 · 淘汰赛',
  )
  assert.equal(translateTournament('World Cup - Qualification Asia'), '世界杯亚洲区预选赛')
})

test('normalizeSofaEvent 输出的队名与赛事名都是中文', () => {
  const fixture = normalizeSofaEvent(
    {
      id: 16173619,
      startTimestamp: Date.parse('2027-12-25T10:00:00Z') / 1000,
      homeTeam: { name: 'Iran' },
      awayTeam: { name: 'China' },
      tournament: { name: 'AFC Asian Cup, Group C' },
      status: { type: 'notstarted' },
    },
    '成年队',
  )
  assert.equal(fixture.home, '伊朗')
  assert.equal(fixture.away, '中国')
  assert.equal(fixture.tournament, '亚洲杯 · C 组')
  assert.equal(fixture.state, 'scheduled')
})