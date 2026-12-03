// 记录“尝试日期”而非仅记录成功日期，避免无赛程或接口故障造成每刻钟重扫。
export function remoteScanDue(health, today) {
  return health.lastRemoteAttemptDate !== today && health.lastRemoteScanDate !== today
}

export function recordRemoteAttempt(health, today) {
  return { ...health, lastRemoteAttemptDate: today }
}
