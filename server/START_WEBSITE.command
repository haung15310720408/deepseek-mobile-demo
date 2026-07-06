#!/bin/zsh

cd "$(dirname "$0")" || exit 1

IP_ADDRESS="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null)"
if [[ -z "$IP_ADDRESS" ]]; then
  IP_ADDRESS="电脑当前局域网 IP"
fi

echo "DeepSeek Voice 网站正在启动"
echo "电脑打开: http://127.0.0.1:8788"
echo "手机打开: http://${IP_ADDRESS}:8788"
echo "手机和电脑需要连接同一个 Wi-Fi。按 Control+C 停止。"
echo

python3 web_app.py --host 0.0.0.0 --port 8788
