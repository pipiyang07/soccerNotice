// 归一化与合并：纯函数，便于单测
// 懂球帝字段 → 项目内部统一结构
import { translateTeamName, translateTournament } from './i18n.mjs'

/**
 * @typedef {object} Fixture
 * @property {string} key        去重键：source:id
 * @property {string} source     数据源标识
 * @property {string} id         数据源内比赛 ID
 * @property {string} team       归属的国字号队伍（成年队 / U23 / …）
 * @property {string} start      ISO 时间（UTC）
 * @property {string} home
 * @property {string} away
 * @property {string} tournament
 * @property {'scheduled'|'live'|'finished'|'other'} state
 * @property {string|null} score "2-1"，仅已结束的比赛有
 */

// 只认「中国」「中国U23」这类写法；「中国台北」「中国香港」「中国澳门」不会被匹配
const NATIONAL_TEAM = /^中国(U\d{2})?$/

/**
 * 从队名解析国字号队伍标识
 * @returns {string|null} 成年队 / U23 / null（不是中国国字号）
 */
export function parseNationalTeam(name) {
  if (typeof name !== 'string') return null
  if (name.includes('女')) return null
  const matched = NATIONAL_TEAM.exec(name.trim())
  if (!matched) return null
  return matched[1] ?? '成年队'
}

const STATE_MAP = {
  Fixture: 'scheduled',
  Played: 'finished',
  Playing: 'live',
  Live: 'live',
}

/**
 * 跨源去重指纹：北京日期 + 中国队
 * 同一支国字号队伍同一天不会有两场比赛，因此这个组合足以合并不同数据源的同一场比赛，
 * 同时避开不同源对手译名不一致（「斐济U17」vs「Fiji U17」）的麻烦
 */
export function matchFingerprint(start, team) {
  const bjDate = new Date(start).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
  return `${bjDate}|${team}`
}

/**
 * 懂球帝比赛 → 内部结构；与中国国字号无关的比赛返回 null
 * @param {object} match 懂球帝接口返回的 match 对象
 */
export function normalizeMatch(match, source = 'dongqiudi') {
  const home = match.team_A?.name ?? ''
  const away = match.team_B?.name ?? ''
  const team = parseNationalTeam(home) ?? parseNationalTeam(away)
  if (!team) return null

  const state = STATE_MAP[match.status] ?? 'other'
  const start = new Date(match.match_timestamp * 1000).toISOString()
  return {
    key: `${source}:${match.match_id}`,
    source,
    id: String(match.match_id),
    team,
    fp: matchFingerprint(start, team),
    start,
    home,
    away,
    tournament: match.competition?.name ?? '',
    state,
    score:
      state === 'finished' ? `${match.team_A?.fs ?? ''}-${match.team_B?.fs ?? ''}` : null,
  }
}

/**
 * 合并新旧赛程。以 key 为唯一标识：
 * - 新数据覆盖旧数据（比分、状态会变化）
 * - 旧数据里仍然有效（未过期）的比赛保留
 * 返回按开赛时间升序排列的数组。
 */
export function mergeFixtures(existing, incoming, { keepFrom } = {}) {
  const map = new Map()
  for (const f of existing) {
    if (keepFrom && f.start < keepFrom) continue
    map.set(f.key, f)
  }
  for (const f of incoming) {
    const prev = map.get(f.key)
    map.set(f.key, { ...prev, ...f })
  }
  return [...map.values()].sort((a, b) => a.start.localeCompare(b.start))
}

const SOFA_STATE_MAP = {
  notstarted: 'scheduled',
  inprogress: 'live',
  finished: 'finished',
}

/**
 * SofaScore 事件 → 内部结构
 * 队名是英文（China U17），与懂球帝的「中国U17」不同源，
 * 因此跨源合并只依赖 matchFingerprint（北京日期 + 中国队），不比对对手译名
 */
export function normalizeSofaEvent(event, team) {
  const start = new Date(event.startTimestamp * 1000).toISOString()
  const state = SOFA_STATE_MAP[event.status?.type] ?? 'other'
  return {
    key: `sofascore:${event.id}`,
    source: 'sofascore',
    id: String(event.id),
    team,
    fp: matchFingerprint(start, team),
    start,
    home: translateTeamName(event.homeTeam?.name),
    away: translateTeamName(event.awayTeam?.name),
    tournament: translateTournament(event.tournament?.name),
    state,
    score: state === 'finished' ? `${event.homeScore?.current}-${event.awayScore?.current}` : null,
  }
}

/**
 * 按跨源指纹合并多份赛程，后面的列表优先（用于"近端覆盖远端"）
 * @param {...Array} lists
 */
export function mergeByFingerprint(...lists) {
  const map = new Map()
  for (const list of lists) {
    for (const fixture of list) {
      map.set(fixture.fp ?? fixture.key, fixture)
    }
  }
  return [...map.values()].sort((a, b) => a.start.localeCompare(b.start))
}
