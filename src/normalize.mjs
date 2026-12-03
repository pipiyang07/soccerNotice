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
const ALLOWED_AGES = new Set(['U15', 'U16', 'U17', 'U19', 'U20', 'U23'])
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
  if (matched[1] && !ALLOWED_AGES.has(matched[1])) return null
  return matched[1] ?? '成年队'
}

const STATE_MAP = {
  Fixture: 'scheduled',
  Played: 'finished',
  Playing: 'live',
  Live: 'live',
  Postponed: 'postponed',
  Cancelled: 'cancelled',
  Canceled: 'cancelled',
}

/**
 * 旧版日期指纹，仅用于兼容历史发送记录。
 * 同队同日可能有不同比赛，不能用它合并新赛程或生成新发送记录。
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
    observedAt: new Date().toISOString(),
    score: state === 'finished' && /^\d+$/.test(String(match.team_A?.fs ?? '')) && /^\d+$/.test(String(match.team_B?.fs ?? ''))
      ? `${match.team_A.fs}-${match.team_B.fs}` : null,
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
  postponed: 'postponed',
  canceled: 'cancelled',
  cancelled: 'cancelled',
}

/**
 * SofaScore 事件 → 内部结构
 * 队名是英文（China U17），与懂球帝的「中国U17」不同源，
 * 入库前翻译队名，跨源合并比对双方名称及开球时刻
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
    rawHome: event.homeTeam?.name ?? '',
    rawAway: event.awayTeam?.name ?? '',
    rawTournament: event.tournament?.name ?? '',
    state,
    observedAt: new Date().toISOString(),
    score: state === 'finished' && Number.isInteger(event.homeScore?.current) && Number.isInteger(event.awayScore?.current)
      ? `${event.homeScore.current}-${event.awayScore.current}` : null,
  }
}

/**
 * 仅合并同源 ID，或中国队、双方名称、开球时刻完全一致的跨源记录。
 * 不再凭“同队同日”猜测；有歧义的赛程保留，不静默丢场次。
 */
export function mergeByFingerprint(...lists) {
  const groups = []
  const names = (f) => [f.home, f.away].map((name) => translateTeamName(name).replace(/\s+/g, '')).sort().join('|')
  const related = (a, b) => a.key === b.key ||
    (a.source !== b.source && a.team === b.team && names(a) === names(b) &&
      Boolean(a.home && a.away && b.home && b.away) && Date.parse(a.start) === Date.parse(b.start))
  for (const fixture of lists.flat()) {
    const matches = groups.filter((group) => group.some((item) => related(item, fixture)))
    if (!matches.length) groups.push([fixture])
    else {
      matches[0].push(fixture)
      for (const group of matches.slice(1)) {
        matches[0].push(...group)
        groups.splice(groups.indexOf(group), 1)
      }
    }
  }
  const blocked = new Set(['postponed', 'cancelled', 'other'])
  return groups.map((group) => {
    group.sort((a, b) => {
      const delta = (Date.parse(b.observedAt) || 0) - (Date.parse(a.observedAt) || 0)
      if (delta) return delta
      // 无法判定新旧时，延期/取消不能被“未开赛”覆盖。
      if (blocked.has(a.state) !== blocked.has(b.state)) return blocked.has(a.state) ? -1 : 1
      if (a.source !== b.source) return a.source === 'dongqiudi' ? -1 : 1
      return 0
    })
    const aliases = [...new Set(group.flatMap((f) => [f.key, ...(f.aliases ?? [])]))].sort()
    return { ...group[0], notificationId: aliases[0], aliases,
      legacyFingerprints: [...new Set(group.map((f) => matchFingerprint(f.start, f.team)))] }
  }).sort((a, b) => a.start.localeCompare(b.start))
}
