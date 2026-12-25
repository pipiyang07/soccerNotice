// SofaScore 远期赛程补充源；第三方数据并非官方确认赛历。
import { chromium } from 'playwright'

export const TEAMS = {
  成年队: 4755,
  U23: 49032,
  U20: 22677,
  U19: 22496,
  U17: 468402,
  U16: 1086688,
  U15: 1160196,
}

/**
 * 抓取七支队伍的未来赛程（原始事件对象，由 normalizeSofaEvent 归一化）
 * @returns {Promise<Record<string, object[]>>}
 */
export async function fetchUpcoming() {
  const browser = await chromium.launch({
    headless: true,
    // 本机没有 playwright 自带的 headless shell 时用系统 Chrome
    channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chrome',
  })
  // evaluate 中的请求也必须有时限；用 race 保证即使 browser.close() 不唤醒 evaluate，
  // 调用也能超时拒绝并让 collectRemote 保留旧快照。
  let deadline
  const timeout = new Promise((_, reject) => {
    deadline = setTimeout(() => {
      const error = new Error('SofaScore 抓取超过 150 秒')
      browser.close().catch(() => {})
      reject(error)
    }, 150_000)
  })
  try {
    const page = await browser.newPage({ locale: 'zh-CN' })
    await page.goto('https://www.sofascore.com/football/team/china/4755', {
      waitUntil: 'domcontentloaded',
      timeout: 60_000,
    })

    return await Promise.race([page.evaluate(async (teams) => {
      const out = {}
      for (const [team, id] of Object.entries(teams)) {
        const res = await fetch(`/api/v1/team/${id}/events/next/0`, {
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(15_000),
        })
        // 没有未来赛事时返回 404
        if (res.status === 404) {
          out[team] = []
          continue
        }
        if (!res.ok) throw new Error(`${team} HTTP ${res.status}`)
        const json = await res.json()
        if (!Array.isArray(json.events)) throw new Error(`${team} 响应缺少赛事数组`)
        out[team] = json.events
        await new Promise((r) => setTimeout(r, 400))
      }
      return out
    }, TEAMS), timeout])
  } finally {
    clearTimeout(deadline)
    await Promise.race([
      browser.close().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ])
  }
}