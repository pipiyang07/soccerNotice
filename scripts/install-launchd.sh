#!/bin/zsh
# 安装 launchd 定时任务：每 15 分钟检查一次（5/20/35/50 分）
# 采集由 src/run.mjs 按间隔自行控制，实际约每小时抓一次；推送每轮都会判定
# 卸载：./scripts/install-launchd.sh uninstall
set -euo pipefail

LABEL=com.pipiyang.soccernotice
PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

if [[ "${1:-install}" == "uninstall" ]]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || launchctl unload "$PLIST" 2>/dev/null || true
  launchctl bootout "gui/$(id -u)/com.pipiyang.soccernotice.maintenance" 2>/dev/null || true
  rm -f "$PLIST" "$HOME/Library/LaunchAgents/com.pipiyang.soccernotice.maintenance.plist"
  echo "已卸载 $LABEL"
  exit 0
fi

mkdir -p "$HOME/Library/LaunchAgents" "$PROJECT_DIR/logs"

cat > "$PLIST" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/zsh</string>
    <string>-lc</string>
    <string>cd "$PROJECT_DIR" &amp;&amp; ./scripts/run-once.sh &gt;&gt; logs/run.log 2&gt;&amp;1</string>
  </array>
  <key>StartCalendarInterval</key>
  <array>
    <dict>
      <key>Minute</key>
      <integer>5</integer>
    </dict>
    <dict>
      <key>Minute</key>
      <integer>20</integer>
    </dict>
    <dict>
      <key>Minute</key>
      <integer>35</integer>
    </dict>
    <dict>
      <key>Minute</key>
      <integer>50</integer>
    </dict>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>StandardErrorPath</key>
  <string>$PROJECT_DIR/logs/launchd.err.log</string>
</dict>
</plist>
PLIST_EOF

# 已加载则先卸载，避免重复加载报错
# 每日维护任务由独立 launchd job 负责日志轮转与状态备份。
MAINT_LABEL=com.pipiyang.soccernotice.maintenance
MAINT_PLIST="$HOME/Library/LaunchAgents/$MAINT_LABEL.plist"
cat > "$MAINT_PLIST" <<MAINT_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$MAINT_LABEL</string>
<key>ProgramArguments</key><array><string>/opt/homebrew/bin/node</string><string>scripts/maintenance.mjs</string></array>
<key>WorkingDirectory</key><string>$PROJECT_DIR</string>
<key>StartCalendarInterval</key><dict><key>Hour</key><integer>4</integer><key>Minute</key><integer>10</integer></dict>
<key>RunAtLoad</key><false/>
<key>StandardOutPath</key><string>$PROJECT_DIR/logs/maintenance.log</string>
<key>StandardErrorPath</key><string>$PROJECT_DIR/logs/maintenance.err.log</string>
</dict></plist>
MAINT_EOF
launchctl bootout "gui/$(id -u)/$MAINT_LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$MAINT_PLIST"

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

echo "已安装 $LABEL"
echo "  执行时间：每 15 分钟（5/20/35/50 分），采集约每小时一次，推送每轮判定"
echo "  日志文件：$PROJECT_DIR/logs/run.log"
echo "  立即试跑：launchctl kickstart -k gui/$(id -u)/$LABEL"