// 各目标群分别记录告警确认，失败的群下一轮重试，成功的群不重复刷屏。
export async function sendFailureAlerts({ health, groups, text, send, now = Date.now(), persist = () => {},
  pause = () => new Promise((resolve) => setTimeout(resolve, 3000)), log = console.error }) {
  health.alertedGroups ??= {}
  let allConfirmed = true
  let eligible = 0
  for (const group of new Set(groups)) {
    const confirmed = Date.parse(health.alertedGroups[group] ?? '')
    if (Number.isFinite(confirmed) && now - confirmed < 12 * 3600_000) continue
    eligible += 1
    try {
      await send(group, text)
      health.alertedGroups[group] = new Date(now).toISOString()
      persist(health)
    } catch (error) {
      allConfirmed = false
      log(`群告警未确认：${error.message}`)
    }
    await pause()
  }
  if (allConfirmed && eligible > 0 && groups.length) health.alertedAt = new Date(now).toISOString()
  persist(health)
  return allConfirmed && eligible > 0
}
