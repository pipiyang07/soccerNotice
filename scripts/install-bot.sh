#!/bin/zsh
# 安装常驻的群命令机器人（KeepAlive：崩溃自动拉起，登录自动启动）
# 卸载：./scripts/install-bot.sh uninstall
set -euo pipefail

LABEL=com.pipiyang.soccernotice.bot
PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

if [[ "${1:-install}" == "uninstall" ]]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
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
    <string>/opt/homebrew/bin/node</string>
    <string>--env-file=.env</string>
    <string>src/bot.mjs</string>
  </array>
  <key>WorkingDirectory</key>
  <string>$PROJECT_DIR</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>30</integer>
  <key>StandardOutPath</key>
  <string>$PROJECT_DIR/logs/bot.log</string>
  <key>StandardErrorPath</key>
  <string>$PROJECT_DIR/logs/bot.err.log</string>
</dict>
</plist>
PLIST_EOF

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

echo "已安装 $LABEL"
echo "  常驻进程：崩溃自动重启，登录自动启动"
echo "  日志文件：$PROJECT_DIR/logs/bot.log"
echo "  查看状态：launchctl list | grep soccernotice.bot"
echo "  重启进程：launchctl kickstart -k gui/$(id -u)/$LABEL"