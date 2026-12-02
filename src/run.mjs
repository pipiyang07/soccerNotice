// 本地运行编排：按需采集 → 每次都推送，带失败退避与连续失败告警
// 用法：node --env-file=.env src/run.mjs（由 scripts/run-once.sh 调用）
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { getAccessToken, sendGroupMessage } from './qqbot.mjs'
import { alertText } from './notify.mjs'

const HEALTH_FILE = 'data/health.json'
const BACKOFF_HOURS = [1, 3, 6] // 连续失败后的重试间隔，超出则一直用最后一个
const ALERT_THRESHOLD = 3 // 连续失败多少次开始告警
const ALERT_COOLDOWN_HOURS = 12 // 同一次故障最多每 12 小时提醒一次
// 采集较重（6 个请求），不必每次推送都抓；推送很轻（只读本地快照），可以高频跑
const COLLECT_INTERVAL_MS = 55 * 60_000
const HOUR = 3600_000

function loadHealth() {
  try {
    return JSON.parse(readFileSync(HEALTH_FILE, 'utf8'))
  } catch {
    return { consecutiveFailures: 0, nextAllowedAt: null, lastCollectAt: null }
  }
}

function loadLastError() {
  try {
    const { reasons } = JSON.parse(readFileSync('data/last-error.json', 'utf8'))
    return Array.isArray(reasons) && reasons.length > 0 ? reasons[0] : null
  } catch {
    return null
  }
}

function saveHealth(health) {
  mkdirSync('data', { recursive: true })
  writeFileSync(HEALTH_FILE, JSON.stringify(health, null, 2) + '\n')
}

async function alert(failures, health, backoffHours) {
  const appId = process.env.QQ_APP_ID
  const appSecret = process.env.QQ_APP_SECRET
  const groups = (process.env.QQ_GROUP_OPENIDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (!appId || !appSecret || groups.length === 0) {
    console.error('缺少凭据，跳过群告警')
    return
  }

  const text = alertText({
    failures,
    lastSuccessAt: health.lastSuccessAt,
    lastError: loadLastError(),
    backoffHours,
  })

  try {
    const token = await getAccessToken(appId, appSecret)
    for (const group of groups) {
      await sendGroupMessage(token, group, text)
    }
    console.log('已发送群告警')
  } catch (error) {
    console.error(`群告警发送失败：${error.message}`)
  }
}

const health = loadHealth()
const now = Date.now()

const inBackoff = health.nextAllowedAt && now < Date.parse(health.nextAllowedAt)
const collectDue = !health.lastCollectAt || now - Date.parse(health.lastCollectAt) >= COLLECT_INTERVAL_MS

if (inBackoff) {
  console.log(
    `采集退避中：${new Date(health.nextAllowedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })} 后重试` +
      `（连续失败 ${health.consecutiveFailures} 次），本轮只推送`,
  )
} else if (!collectDue) {
  console.log('未到采集间隔，本轮只推送')
} else {
  const collect = spawnSync(process.execPath, ['src/collect.mjs'], { stdio: 'inherit' })

  if (collect.status !== 0) {
    const failures = (health.consecutiveFailures ?? 0) + 1
    const backoff = BACKOFF_HOURS[Math.min(failures - 1, BACKOFF_HOURS.length - 1)]
    health.consecutiveFailures = failures
    health.lastFailureAt = new Date(now).toISOString()
    health.nextAllowedAt = new Date(now + backoff * HOUR).toISOString()
    // 失败后让出采集窗口，退避结束后立即重试
    health.lastCollectAt = null

    if (failures >= ALERT_THRESHOLD) {
      const lastAlert = health.alertedAt ? Date.parse(health.alertedAt) : 0
      if (now - lastAlert > ALERT_COOLDOWN_HOURS * HOUR) {
        await alert(failures, health, backoff)
        health.alertedAt = new Date(now).toISOString()
      }
    }

    saveHealth(health)
    console.error(`采集失败（连续 ${failures} 次），${backoff} 小时后重试`)
  } else {
    health.consecutiveFailures = 0
    health.nextAllowedAt = null
    health.alertedAt = null
    health.lastSuccessAt = new Date(now).toISOString()
    health.lastCollectAt = new Date(now).toISOString()
    saveHealth(health)
  }
}

// 每天一次远期赛程扫描（懂球帝 3–45 天 + SofaScore 七队），失败不影响主链路
const bjToday = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
if (health.lastRemoteScanDate !== bjToday) {
  console.log('执行每日远期赛程扫描')
  const remote = spawnSync(process.execPath, ['src/collect-remote.mjs'], { stdio: 'inherit' })
  if (remote.status === 0) {
    health.lastRemoteScanDate = bjToday
    saveHealth(health)
  } else {
    console.error('远期扫描失败，下次运行再试')
  }
}

// 推送始终执行：即使采集失败，也要用本地已有快照把该发的提醒发出去
const push = spawnSync(process.execPath, ['src/push.mjs'], { stdio: 'inherit' })
process.exit(push.status ?? 0)