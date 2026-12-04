// 提醒判定与文案生成：纯函数，便于单测
import { formatBeijing } from './time.mjs'
import { notificationKey, alreadySent } from './notification-state.mjs'

const HOUR = 3600_000

/**
 * 赛前提醒的触发窗口：[提前 24h 前 6 小时, 提前 24h 后 6 小时]
 * 用宽窗口而非精确时间点，是为了容忍定时任务延迟（平台 cron 抖动）
 * 与机器休眠（唤醒后补跑），宁可早/晚几小时，不能漏
 */
const DEFAULT_LEAD_HOURS = 24
const DEFAULT_WINDOW_MINUTES = 360
// 每 15 分钟检查一次，使用 30 分钟窗口，通常会在开赛前约 15–30 分钟命中
const DEFAULT_SOON_WINDOW_MINUTES = 30
// 只推 24 小时内结束的比赛，避免首次上线时把历史比分一次性刷到群里
const DEFAULT_POST_WINDOW_HOURS = 24

function teamLabel(fixture) {
  return `中国${fixture.team === '成年队' ? '' : ' ' + fixture.team}`
}

export function soonMatchText(fixture, minutesLeft) {
  return [
    `⏰ ${teamLabel(fixture)} 即将开赛（还有 ${minutesLeft} 分钟）`,
    `${fixture.home} vs ${fixture.away}`,
    `赛事：${fixture.tournament}`,
    `开球：${formatBeijing(fixture.start)}（北京时间）`,
  ].join('\n')
}

/**
 * 数据源故障告警文案
 * 带上最近一次失败原因，让人能分清是网络抖动还是被平台拦截
 */
export function alertText({ failures, lastSuccessAt, lastError, backoffHours, nextRetryAt }) {
  const lastOk = lastSuccessAt
    ? new Date(lastSuccessAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })
    : '未知'
  const nextRetry = nextRetryAt
    ? new Date(nextRetryAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })
    : `约 ${backoffHours} 小时后`
  return [
    '⚠️ 赛程数据源连续采集失败',
    `数据源：懂球帝`,
    `连续失败：${failures} 次`,
    `最后一次成功：${lastOk}`,
    lastError ? `最近原因：${lastError}` : null,
    `下次重试：${nextRetry}，期间提醒可能延迟。`,
  ]
    .filter(Boolean)
    .join('\n')
}

export function preMatchText(fixture) {
  return [
    `⚽ ${teamLabel(fixture)} 赛前提醒`,
    `${fixture.home} vs ${fixture.away}`,
    `赛事：${fixture.tournament}`,
    `开球：${formatBeijing(fixture.start)}（北京时间）`,
  ].join('\n')
}

export function postMatchText(fixture) {
  return [
    `🏁 ${teamLabel(fixture)} 比赛结束`,
    `${fixture.home} ${fixture.score} ${fixture.away}`,
    `赛事：${fixture.tournament}`,
  ].join('\n')
}

/**
 * 计算当前需要发送的提醒
 * @param {object} params
 * @param {Array} params.fixtures 赛程列表
 * @param {Set<string>} params.sentKeys 已发送过的 sentKey 集合
 * @param {string[]} params.groupOpenids 目标群
 * @param {number} params.now 当前时间戳（毫秒），便于测试注入
 * @returns {Array<{group:string, type:string, sentKey:string, text:string}>}
 */
export function dueNotifications({
  fixtures,
  sentKeys,
  groupOpenids,
  now = Date.now(),
  leadHours = DEFAULT_LEAD_HOURS,
  windowMinutes = DEFAULT_WINDOW_MINUTES,
  postWindowHours = DEFAULT_POST_WINDOW_HOURS,
  soonWindowMinutes = DEFAULT_SOON_WINDOW_MINUTES,
}) {
  const windowMs = windowMinutes * 60_000
  const soonMs = soonWindowMinutes * 60_000
  const out = []

  for (const fixture of fixtures) {
    const startMs = new Date(fixture.start).getTime()
    let type = null
    let text = ''
    if (fixture.state === 'scheduled') {
      const lead = startMs - now
      if (lead > 0 && lead <= soonMs) {
        // 开赛前 30 分钟提醒：只要剩余时间落在窗口内就发，宁可早一点
        type = 'soon'
        text = soonMatchText(fixture, Math.round(lead / 60_000))
      } else {
        const target = leadHours * HOUR
        if (lead <= target + windowMs && lead >= target - windowMs) {
          type = 'pre'
          text = preMatchText(fixture)
        }
      }
    } else if (fixture.state === 'finished' && fixture.score) {
      const sinceStart = now - startMs
      if (sinceStart >= 0 && sinceStart <= postWindowHours * HOUR) {
        type = 'post'
        text = postMatchText(fixture)
      }
    }
    if (!type) continue

    for (const group of groupOpenids) {
      const sentKey = notificationKey(fixture, type, group)
      if (alreadySent(fixture, type, group, sentKeys)) continue
      out.push({ group, type, sentKey, text, fixture })
    }
  }
  return out
}