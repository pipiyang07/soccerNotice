// SofaScore 远期赛程：官方赛历录入最全（亚洲杯这类正式赛事只有它有）
// 但它对非浏览器客户端返回 403，对云 IP 直接要求人机验证，因此只能在本机用真实 Chrome 抓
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
  try {
    const page = await browser.newPage({ locale: 'zh-CN' })
    await page.goto('https://www.sofascore.com/football/team/china/4755', {
      waitUntil: 'domcontentloaded',
      timeout: 60_000,
    })

    return await page.evaluate(async (teams) => {
      const out = {}
      for (const [team, id] of Object.entries(teams)) {
        const res = await fetch(`/api/v1/team/${id}/events/next/0`, {
          headers: { accept: 'application/json' },
        })
        // 没有未来赛事时返回 404
        if (res.status === 404) {
          out[team] = []
          continue
        }
        if (!res.ok) throw new Error(`${team} HTTP ${res.status}`)
        const json = await res.json()
        out[team] = json.events || []
        await new Promise((r) => setTimeout(r, 400))
      }
      return out
    }, TEAMS)
  } finally {
    await browser.close()
  }
}