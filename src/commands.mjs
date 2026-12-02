// 群内命令处理：纯函数，便于单测

const HELP = [
  '🐯 中国国字号赛程机器人',
  '',
  '@我 + 以下任一关键词：',
  '  /下一场  查看最近 3 场未开赛比赛',
  '',
  '赛前 24 小时、开赛前 30 分钟、赛后比分会自动推送。',
].join('\n')

function formatBeijing(iso) {
  return new Date(iso).toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

const UPCOMING_WORDS = /^(|下一场|下场比赛|下一場|赛程|賽程|比赛|比賽|查询|查詢|upcoming)$/

/**
 * 解析群内命令
 * @returns {'upcoming'|'help'}
 */
export function parseCommand(content) {
  const text = (content ?? '').trim().replace(/^[/／]/, '')
  return UPCOMING_WORDS.test(text) ? 'upcoming' : 'help'
}

/**
 * 生成「最近 N 场未开赛」的回复文案
 * @param {Array} fixtures 赛程列表
 * @param {{ limit?: number, now?: number }} [options]
 */
export function upcomingReply(fixtures, { limit = 3, now = Date.now() } = {}) {
  const upcoming = fixtures
    .filter((f) => f.state === 'scheduled' && new Date(f.start).getTime() > now)
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, limit)

  if (upcoming.length === 0) {
    return '📅 目前没有待赛的中国国字号比赛。\n赛程采集到后会自动推送提醒。'
  }

  const header =
    upcoming.length < limit
      ? `📅 目前只有 ${upcoming.length} 场未开赛比赛`
      : `📅 最近 ${upcoming.length} 场未开赛比赛`

  const items = upcoming.map(
    (f, i) => `${i + 1}. ${f.home} vs ${f.away}\n   ${formatBeijing(f.start)} · ${f.tournament}`,
  )

  const tail =
    upcoming.length < limit ? '\n（库里暂无更多待赛比赛，采集到新赛程会自动补充）' : ''

  return [header, '', ...items].join('\n') + tail
}

export function helpReply() {
  return HELP
}

/** 按命令生成回复文案 */
export function replyFor(content, fixtures, options) {
  return parseCommand(content) === 'upcoming'
    ? upcomingReply(fixtures, options)
    : helpReply()
}