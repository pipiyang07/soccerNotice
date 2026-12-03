# 部署手册

从零到"群里收到比赛提醒"的完整步骤，含实际踩过的坑。

## 架构现状

```
本机 Mac（住宅 IP）
  └─ launchd 每小时第 5、20、35、50 分
       └─ src/run.mjs
            ├─ src/collect.mjs  抓懂球帝赛程 → data/fixtures.json
            └─ src/push.mjs     判定并推送 → QQ 群，记录 data/sent.json

GitHub Actions（仅探测，不影响主链路）
  └─ probe-collect 每小时跑一次采集，失败即红，用来判断云端是否恢复可达
```

为什么不用云端跑，见 `docs/adr/0004-run-locally-on-mac.md`。

## 0. 前置条件

| 项 | 说明 |
|---|---|
| 一台常开的 Mac | 住宅网络，这是能访问懂球帝的关键 |
| QQ 开放平台账号 | 个人主体即可，实名认证 |
| QQ 群 | 你必须是**群主**（个人主体只能把机器人加进自己管理的群） |
| Node.js | 本项目用 `/opt/homebrew/bin/node`，装 Homebrew 版即可 |

## 1. 创建 QQ 机器人

1. 打开 [q.qq.com](https://q.qq.com)，用 QQ 登录
2. 「机器人」→「创建机器人」，选择个人主体并完成实名
3. 创建后进入机器人详情页，记下 **AppID** 与 **AppSecret**
4. 把机器人**添加进目标群**（移动端扫码添加更稳）

## 2. 配置凭据

`.env` 已在 `.gitignore` 中，不会提交：

```zsh
cd ~/projects/soccerNotice
cat > .env <<'EOF'
QQ_APP_ID=你的AppID
QQ_APP_SECRET=你的AppSecret
QQ_GROUP_OPENIDS=你的group_openid
EOF
```

## 提醒类型

| 类型 | 触发时机 | 窗口 |
|---|---|---|
| `pre` 赛前提醒 | 开赛前约 24 小时 | 提前 18–30 小时 |
| `soon` 即将开赛 | 开赛前约 30 分钟 | 剩余 30–0 分钟 |
| `post` 赛后比分 | 比赛结束后 | 开赛 24 小时内 |

`soon` 使用 30 分钟窗口；每 15 分钟检查一次，正常情况下会在开赛前约 15–30 分钟命中。

## 3. 拿到群的 group_openid

`group_openid` 无法手动查询，只能从机器人收到的事件里取。用 WebSocket 短连接获取，**不需要公网服务器**：

```zsh
node --env-file=.env scripts/get-group-openid.mjs
```

脚本启动后到群里 @ 机器人发一条消息，终端会打印：

```
  group_openid: 687BA91DB3F1AE385F8B1AFC4308E911
```

把值填进 `.env` 的 `QQ_GROUP_OPENIDS`（多个群用英文逗号分隔）。

## 4. 授予群权限（最容易漏的一步）

在**手机 QQ** 里：群设置 → 群成员 → 点机器人头像 → 打开

- **「主动推送消息能力」**：允许机器人主动发言（定时推送必需）
- **「接收全量消息能力」**：允许机器人接收群内全部消息（群内命令查询需要）

> 未开启时调用发消息接口会返回 `code 40034105 主动消息失败, 无权限`。
> 这个开关不在开放平台后台，而在手机 QQ 的群机器人资料页里。

## 5. 安装定时任务

```zsh
./scripts/install-launchd.sh          # 安装（每 15 分钟执行）
./scripts/install-launchd.sh uninstall # 卸载
```

装完即生效，重启、重新登录都自动加载，不需要手动启动任何进程。

确认状态：

```zsh
launchctl list | grep soccernotice    # 第一列是 PID，"-" 表示当前没在跑（正常）
tail -f logs/run.log                  # 实时看每次执行结果
launchctl kickstart -k gui/$(id -u)/com.pipiyang.soccernotice  # 立刻跑一次
```

## 6. 群内命令（可选）

常驻进程负责响应群内 @ 消息：

```zsh
./scripts/install-bot.sh            # 安装（KeepAlive，崩溃自动重启）
./scripts/install-bot.sh uninstall  # 卸载
tail -f logs/bot.log                # 查看连接与回复日志
```

支持的命令：

| 群内输入 | 回复内容 |
|---|---|
| `@机器人 /下一场` | 最近 3 场未开赛比赛；不足 3 场时说明实际场次 |
| `@机器人` 直接发 | 同 `/下一场` |
| `@机器人` 其它内容 | 使用说明 |

技术要点：走 WebSocket 长连接订阅 `GROUP_AT_MESSAGE_CREATE`，用**被动消息**（带 msg_id）回复，
不受主动消息频控与权限限制。断线按 1s→2s→4s… 指数退避重连，token 每 100 分钟刷新一次。

注意：Mac 合盖/关机时进程被冻结，这期间的 @ 不会补发。

## 7. 验证

```zsh
# 本地完整跑一次（采集 + 推送）
./scripts/run-once.sh

# 发一条测试消息，验证凭据与群权限
node --env-file=.env scripts/send-test.mjs

# 补推某场比赛（auto 判断赛前/赛后）
npm run replay -- 54463381
```

## 8. 运行行为

| 情况 | 表现 |
|---|---|
| 正常 | 每 15 分钟判定一次推送，约每小时采集一次近端赛程 |
| 每日最多尝试一次 | 先推送，再扫描懂球帝未来 3–45 天 + SofaScore 七队赛程；请求成功但没有比赛属于正常结果，失败次日再自动尝试 |
| 采集失败 | 自动退避 1h → 3h → 6h 后重试 |
| 连续失败 3 次 | 往群里发一条告警（同一次故障 12 小时内不重复打扰） |
| Mac 睡眠/关机 | 唤醒后补跑一次；赛前提醒窗口是 ±6 小时，避免漏发 |
| WebSocket 半开/心跳超时 | 关闭旧连接，指数退避重连并重新鉴权；消息处理成功后才记为已处理 |
| 状态文件损坏 | 停止发送并写日志，避免把损坏状态当空状态造成重复推送 |

状态文件（都在 `.gitignore` 中，只存在本地）：

| 文件 | 内容 |
|---|---|
| `data/fixtures.json` | 已采集的赛程快照（保留最近 7 天的已结束比赛） |
| `data/sent.json` | 已发送记录，用于去重 |
| `data/remote.json` | 远期赛程及来源/日期分区；失败分区保留旧缓存，成功空结果清空该分区 |
| `data/health.json` | 连续失败次数、下次允许执行时间、远期扫描尝试日期和成功日期 |
| `data/collection-health.json` | 近端各类别请求的成功/失败次数与最近成功时间 |

## 9. 本地调试命令

```zsh
npm test                       # 全部单元测试
npm run collect                # 只采集近端赛程
npm run remote                 # 手动跑一次远期扫描（约 1.5 分钟）
npm run replay -- 54463381     # 手动补推某场比赛
npm run probe-sources          # 检查数据源可达性
node scripts/probe-dongqiudi.mjs # 懂球帝 403 时的对照诊断
node scripts/maintenance.mjs     # 手动轮转日志并备份本地状态（launchd 每日自动执行）
```

## 状态保存与去重

- 状态先写入同目录临时文件，完整写入后原子替换；损坏的发送记录会阻止发送，不会当作空记录重新推送。
- 同源比赛 ID 跨日改期仍视为同一场；跨源仅在中国队、双方名称和开球时刻一致时合并。不确定的记录保留，不用“同队同日”猜测。
- 状态优先采用带有较新采集时间的记录；无法判断新旧时，延期/取消状态优先于未开赛。这个规则只反映上游数据，不代表官方确认。
- 自动与手动推送共用 `data/sent.json.lock`，每条发送成功立即落盘。历史 ID 和日期指纹继续用于兼容判断，但不再生成模糊的日期指纹记录。
- `npm run replay -- <比赛ID>` 默认跳过已经发过的提醒；确需重发时加 `--force`。也支持 `soon` 类型。
- `data/run.lock` 防止重复启动完整流程，`data/remote.lock` 防止每日扫描与手动扫描重叠。正常退出会释放锁；强杀或断电可能遗留锁，必须确认对应进程已停止后再清理，不能盲目抢锁。
- 远期扫描本身有四分钟截止时间，父任务另有 250 秒上限；SofaScore 单次请求最多 15 秒。失败不清空所有旧赛程，也不影响本轮已执行的推送。

仍存在一个无法仅靠本地 JSON 消除的边界：QQ 已收到消息、但本机在保存记录前断电时，下一次可能重复发送。当前实现缩小了这个窗口，不能承诺严格“恰好一次”。

## 中英文对照

懂球帝返回中文（`中国U17`、`熊猫杯`），SofaScore 返回英文（`China U17`、`AFC Asian Cup, Group C`）。
`src/i18n.mjs` 在入库前统一翻译：国家名约 150 条、赛事名约 30 条，另有分组/淘汰赛等阶段的规则化处理。
未收录的国家和赛事使用中文兜底（如“未知对手（Exampleland）”或“赛事（Example Cup）”），不把未翻译的英文直接当正式中文展示。

赛事名不自动加年份——同一届赛事常跨年（亚洲杯 2027-12 到 2028-01），
按比赛日期推年份会出现「2028年亚洲杯」这种错误，而 SofaScore 不提供赛季字段。

## 已知坑

| 现象 | 原因 | 解决 |
|---|---|---|
| 采集返回 403，响应体含 `DQD-server` | 当前出口 IP 被懂球帝风控（云服务器 IP 几乎必封） | 换回住宅网络；等待退避结束后自动恢复 |
| `40034105 主动消息失败, 无权限` | 群主未在手机 QQ 开启「主动推送消息能力」 | 见第 4 步 |
| `40034101 机器人非群成员` | 机器人被移出群，或 group_openid 属于别的群 | 重新获取 group_openid |
| `gh variable set NAME "value"` 报 `accepts at most 1 arg(s)` | 变量值要用 `--body` 传入 | `gh variable set NAME --body "value"` |
| Actions 上 collect 每小时失败 | 云 IP 被封，属预期 | 不影响主链路，仅作探测信号 |
| `launchctl` 里无进程 | 定时任务没在跑（未到点） | 用 `launchctl kickstart` 立即触发验证 |
| 查询提示数据过期/不完整 | 当前快照无法证明“没有比赛” | 等采集恢复，不把空列表当成确定结果 |
| 改了代码后行为没变 | launchd 每次执行都重新读文件，不需要重载 | 直接 `kickstart` 验证即可 |

## 换机器怎么办

1. 克隆仓库
2. 复制 `data/` 目录（保留 sent.json 才不会重复推送历史提醒）
3. 重建 `.env`
4. 重新执行 `./scripts/install-launchd.sh` 和 `./scripts/install-bot.sh`
