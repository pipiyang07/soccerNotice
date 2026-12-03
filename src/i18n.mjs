// 中英文对照：SofaScore 返回全英文（Iran vs China / AFC Asian Cup, Group C），
// 懂球帝本身就是中文。入库前统一翻译，保证群里看到的都是中文。
// 未收录的名称原样保留，避免丢信息。

const COUNTRIES = {
  // 亚洲
  China: '中国',
  'Hong Kong': '中国香港',
  Macao: '中国澳门',
  Macau: '中国澳门',
  'Chinese Taipei': '中国台北',
  Japan: '日本',
  'South Korea': '韩国',
  'Korea Republic': '韩国',
  'North Korea': '朝鲜',
  'Korea DPR': '朝鲜',
  Iran: '伊朗',
  Iraq: '伊拉克',
  Syria: '叙利亚',
  Lebanon: '黎巴嫩',
  Jordan: '约旦',
  'Saudi Arabia': '沙特阿拉伯',
  Qatar: '卡塔尔',
  'United Arab Emirates': '阿联酋',
  UAE: '阿联酋',
  Oman: '阿曼',
  Bahrain: '巴林',
  Kuwait: '科威特',
  Yemen: '也门',
  Palestine: '巴勒斯坦',
  Israel: '以色列',
  Uzbekistan: '乌兹别克斯坦',
  Kazakhstan: '哈萨克斯坦',
  Kyrgyzstan: '吉尔吉斯斯坦',
  Tajikistan: '塔吉克斯坦',
  Turkmenistan: '土库曼斯坦',
  Afghanistan: '阿富汗',
  Pakistan: '巴基斯坦',
  India: '印度',
  Nepal: '尼泊尔',
  Bhutan: '不丹',
  Bangladesh: '孟加拉国',
  'Sri Lanka': '斯里兰卡',
  Maldives: '马尔代夫',
  Myanmar: '缅甸',
  Thailand: '泰国',
  Laos: '老挝',
  Cambodia: '柬埔寨',
  Vietnam: '越南',
  Malaysia: '马来西亚',
  Singapore: '新加坡',
  Indonesia: '印度尼西亚',
  Philippines: '菲律宾',
  Brunei: '文莱',
  'Brunei Darussalam': '文莱',
  Mongolia: '蒙古',
  Guam: '关岛',
  Australia: '澳大利亚',
  'New Zealand': '新西兰',
  Fiji: '斐济',
  'Papua New Guinea': '巴布亚新几内亚',
  'Solomon Islands': '所罗门群岛',
  Vanuatu: '瓦努阿图',
  Tahiti: '塔希提',
  // 欧洲
  England: '英格兰',
  Scotland: '苏格兰',
  Wales: '威尔士',
  'Northern Ireland': '北爱尔兰',
  Ireland: '爱尔兰',
  'Republic of Ireland': '爱尔兰',
  France: '法国',
  Spain: '西班牙',
  Germany: '德国',
  Italy: '意大利',
  Portugal: '葡萄牙',
  Netherlands: '荷兰',
  Belgium: '比利时',
  Croatia: '克罗地亚',
  Serbia: '塞尔维亚',
  Slovenia: '斯洛文尼亚',
  Slovakia: '斯洛伐克',
  Poland: '波兰',
  'Czech Republic': '捷克',
  Czechia: '捷克',
  Hungary: '匈牙利',
  Romania: '罗马尼亚',
  Bulgaria: '保加利亚',
  Greece: '希腊',
  Turkey: '土耳其',
  Türkiye: '土耳其',
  Russia: '俄罗斯',
  Ukraine: '乌克兰',
  Belarus: '白俄罗斯',
  Moldova: '摩尔多瓦',
  Georgia: '格鲁吉亚',
  Armenia: '亚美尼亚',
  Azerbaijan: '阿塞拜疆',
  Norway: '挪威',
  Sweden: '瑞典',
  Denmark: '丹麦',
  Finland: '芬兰',
  Iceland: '冰岛',
  Austria: '奥地利',
  Switzerland: '瑞士',
  Albania: '阿尔巴尼亚',
  Montenegro: '黑山',
  'Bosnia and Herzegovina': '波黑',
  'Bosnia & Herzegovina': '波黑',
  'North Macedonia': '北马其顿',
  Kosovo: '科索沃',
  Estonia: '爱沙尼亚',
  Latvia: '拉脱维亚',
  Lithuania: '立陶宛',
  Luxembourg: '卢森堡',
  Malta: '马耳他',
  Cyprus: '塞浦路斯',
  Andorra: '安道尔',
  'Faroe Islands': '法罗群岛',
  Gibraltar: '直布罗陀',
  'San Marino': '圣马力诺',
  Liechtenstein: '列支敦士登',
  // 非洲
  Morocco: '摩洛哥',
  Egypt: '埃及',
  Algeria: '阿尔及利亚',
  Tunisia: '突尼斯',
  Libya: '利比亚',
  Senegal: '塞内加尔',
  Nigeria: '尼日利亚',
  Ghana: '加纳',
  Cameroon: '喀麦隆',
  'Ivory Coast': '科特迪瓦',
  'Cote d’Ivoire': "科特迪瓦",
  'South Africa': '南非',
  Kenya: '肯尼亚',
  Ethiopia: '埃塞俄比亚',
  Angola: '安哥拉',
  Zambia: '赞比亚',
  Zimbabwe: '津巴布韦',
  Mozambique: '莫桑比克',
  Tanzania: '坦桑尼亚',
  Uganda: '乌干达',
  Sudan: '苏丹',
  // 美洲与大洋洲
  Brazil: '巴西',
  Argentina: '阿根廷',
  Uruguay: '乌拉圭',
  Colombia: '哥伦比亚',
  Chile: '智利',
  Peru: '秘鲁',
  Ecuador: '厄瓜多尔',
  Paraguay: '巴拉圭',
  Venezuela: '委内瑞拉',
  Bolivia: '玻利维亚',
  Mexico: '墨西哥',
  USA: '美国',
  'United States': '美国',
  Canada: '加拿大',
  'Costa Rica': '哥斯达黎加',
  Panama: '巴拿马',
  Honduras: '洪都拉斯',
  Guatemala: '危地马拉',
  'El Salvador': '萨尔瓦多',
  Jamaica: '牙买加',
  Haiti: '海地',
  'Trinidad and Tobago': '特立尼达和多巴哥',
  Cuba: '古巴',
}

// 赛事名主体映射（不含分组/阶段后缀）
const TOURNAMENTS = {
  'AFC Asian Cup': '亚洲杯',
  'Asian Cup': '亚洲杯',
  'AFC Asian Cup, Qualification': '亚洲杯预选赛',
  'AFC U23 Asian Cup': 'U23亚洲杯',
  'AFC U20 Asian Cup': 'U20亚洲杯',
  'AFC U17 Asian Cup': 'U17亚洲杯',
  'AFC U19 Championship': 'U19亚青赛',
  'AFC U16 Championship': 'U16亚少赛',
  'U23 AFC Asian Cup': 'U23亚洲杯',
  'FIFA World Cup': '世界杯',
  'World Cup': '世界杯',
  'World Cup - U17': 'U17世界杯',
  'U17 FIFA World Cup': 'U17世界杯',
  'World Cup - U20': 'U20世界杯',
  'U20 FIFA World Cup': 'U20世界杯',
  'FIFA World Cup Qualification': '世界杯预选赛',
  'World Cup - Qualification': '世界杯预选赛',
  'World Cup - Qualification Asia': '世界杯亚洲区预选赛',
  'International Friendly Games': '国际友谊赛',
  'Friendlies': '友谊赛',
  'U19 Friendly Games': 'U19友谊赛',
  'U20 Friendly Games': 'U20友谊赛',
  'U21 Friendly Games': 'U21友谊赛',
  'U23 Friendly Games': 'U23友谊赛',
  'U16 Friendly Games': 'U16友谊赛',
  'U17 Friendly Games': 'U17友谊赛',
  'Asian Games': '亚运会',
  'EAFF Championship': '东亚杯',
  'EAFF E-1 Football Championship': '东亚杯',
  'Kirin Cup': '麒麟杯',
  'China Cup': '中国杯',
  'Panda Cup': '熊猫杯',
}

const STAGE_WORDS = [
  [/^Group\s+([A-Z])$/, (g) => `${g} 组`],
  [/^Knockout stage$/, () => '淘汰赛'],
  [/^Round of (\d+)$/, (n) => `${n} 强`],
  [/^Quarter-?finals?$/, () => '1/4 决赛'],
  [/^Semi-?finals?$/, () => '半决赛'],
  [/^Final$/, () => '决赛'],
  [/^Playoffs?$/, () => '附加赛'],
  [/^Qualification$/, () => '预选赛'],
  [/^Finals$/, () => '决赛阶段'],
]

/** 队名翻译："China U17" → "中国U17"，"Iran" → "伊朗"；未收录的保持原样 */
export function translateTeamName(name) {
  const raw = String(name ?? '').trim()
  if (!raw) return ''
  const matched = /^(.*?)\s*U(\d{2})$/.exec(raw)
  const base = matched ? matched[1].trim() : raw
  const age = matched ? `U${matched[2]}` : ''
  const translated = COUNTRIES[base]
  // 中文名已经是可展示的中文，不再包成“未知对手”。
  if (/^[\u4e00-\u9fff]/.test(base)) return base + age
  return (translated ?? `未知对手（${base}）`) + age
}

/**
 * 赛事翻译："AFC Asian Cup, Group C" → "亚洲杯 · C 组"
 * 不自动加年份：同一届赛事常跨年（亚洲杯 2027-12 到 2028-01），
 * 用比赛日期推年份会出现「2028年亚洲杯」这种错误，而 SofaScore 又不提供赛季字段
 * @param {string} name 英文赛事名
 */
export function translateTournament(name) {
  const raw = String(name ?? '').trim()
  if (!raw) return ''

  const parts = raw.split(',').map((s) => s.trim())
  let main = parts[0]
  const stages = parts.slice(1).map((part) => {
    for (const [pattern, render] of STAGE_WORDS) {
      const m = pattern.exec(part)
      if (m) return render(...m.slice(1))
    }
    return `赛事阶段（${part}）`
  })

  // 主名优先精确匹配，其次去掉 "AFC/FIFA" 前缀再试
  let zh = TOURNAMENTS[main]
  if (!zh) {
    const stripped = main.replace(/^(AFC|FIFA|UEFA|CONMEBOL)\s+/, '')
    zh = TOURNAMENTS[stripped] ?? `赛事（${stripped}）`
  }
  // 处理 "Asian Cup Qualification" 这类以空格分隔的写法
  if (!TOURNAMENTS[main] && /Qualification$/i.test(main)) {
    const head = main.replace(/\s*Qualification$/i, '')
    zh = `${TOURNAMENTS[head] ?? `赛事（${head}）`}预选赛`
  }

  return [zh, ...stages].filter(Boolean).join(' · ')
}