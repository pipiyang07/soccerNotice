// 时间格式化：统一用北京时间；非当前年份时带上年份，避免「12/25」看不出是哪一年
export function formatBeijing(iso) {
  const date = new Date(iso)
  const bjDate = date.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }) // YYYY-MM-DD
  const [year, month, day] = bjDate.split('-')
  const currentYear = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }).slice(0, 4)
  const time = date.toLocaleTimeString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const datePart = year === currentYear ? `${month}/${day}` : `${year}/${month}/${day}`
  return `${datePart} ${time}`
}