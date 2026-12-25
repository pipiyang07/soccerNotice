// 自动与手动发送共用身份和历史记录兼容规则。
import { matchFingerprint } from './normalize.mjs'
import { readJson, writeJson, withLock } from './state.mjs'

export function notificationKey(fixture, type, group) {
  return `${fixture.notificationId ?? fixture.key}:${type}:${group}`
}

export function notificationAliases(fixture, type, group) {
  return [...new Set([fixture.notificationId, fixture.key, ...(fixture.aliases ?? []),
    fixture.fp, matchFingerprint(fixture.start, fixture.team), ...(fixture.legacyFingerprints ?? [])]
    .filter(Boolean).map((id) => `${id}:${type}:${group}`))]
}

export function alreadySent(fixture, type, group, sentKeys) {
  return notificationAliases(fixture, type, group).some((key) => sentKeys.has(key))
}

// 旧“日期＋队伍”记录无法还原对手：仅作历史兼容，不再生成此类模糊记录。
export function rememberSent(fixture, type, group, sentKeys) {
  for (const id of new Set([fixture.notificationId, fixture.key, ...(fixture.aliases ?? [])].filter(Boolean))) {
    sentKeys.add(`${id}:${type}:${group}`)
  }
}

function loadSentAt(value) {
  if (value === undefined) return {}
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.entries(value).some(([key, at]) => typeof key !== 'string' || typeof at !== 'string' || !Number.isFinite(Date.parse(at)))) {
    throw new Error('发送记录时间格式异常，停止发送以免错误裁剪记录')
  }
  return { ...value }
}

export async function withSentState(file, action) {
  return withLock(`${file}.lock`, async () => {
    const state = readJson(file, { sentKeys: [] })
    if (!Array.isArray(state.sentKeys) || state.sentKeys.some((key) => typeof key !== 'string')) {
      throw new Error('发送记录格式异常，停止发送以免重复通知')
    }
    const sentKeys = new Set(state.sentKeys)
    const sentAt = loadSentAt(state.sentAt)
    const persist = () => writeJson(file, { sentKeys: [...sentKeys], sentAt })
    return action({ sentKeys, sentAt, persist })
  })
}

export function pruneSentState({ sentKeys, sentAt }, cutoffMs) {
  let removed = 0
  for (const key of sentKeys) {
    const timestamp = sentAt?.[key] ? Date.parse(sentAt[key]) : NaN
    // 旧版本无时间戳，永久保留，避免误删去重保障。
    if (Number.isFinite(timestamp) && timestamp < cutoffMs) {
      sentKeys.delete(key)
      delete sentAt[key]
      removed += 1
    }
  }
  return removed
}

// 每条成功立即持久化；保存失败直接上抛，不继续发送后面的消息。
export async function deliverNotification(item, { sentKeys, sentAt, persist }, send, { force = false } = {}) {
  if (!force && alreadySent(item.fixture, item.type, item.group, sentKeys)) return false
  await send(item)
  const recordedAt = new Date().toISOString()
  const ids = new Set([item.fixture.notificationId, item.fixture.key, ...(item.fixture.aliases ?? [])].filter(Boolean))
  for (const id of ids) {
    const key = `${id}:${item.type}:${item.group}`
    sentKeys.add(key)
    if (sentAt) sentAt[key] = recordedAt
  }
  persist()
  return true
}
