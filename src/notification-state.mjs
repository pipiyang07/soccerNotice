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

export async function withSentState(file, action) {
  return withLock(`${file}.lock`, async () => {
    const state = readJson(file, { sentKeys: [] })
    if (!Array.isArray(state.sentKeys) || state.sentKeys.some((key) => typeof key !== 'string')) {
      throw new Error('发送记录格式异常，停止发送以免重复通知')
    }
    const sentKeys = new Set(state.sentKeys)
    const persist = () => writeJson(file, { sentKeys: [...sentKeys] })
    return action({ sentKeys, persist })
  })
}

// 每条成功立即持久化；保存失败直接上抛，不继续发送后面的消息。
export async function deliverNotification(item, { sentKeys, persist }, send, { force = false } = {}) {
  if (!force && alreadySent(item.fixture, item.type, item.group, sentKeys)) return false
  await send(item)
  rememberSent(item.fixture, item.type, item.group, sentKeys)
  persist()
  return true
}
