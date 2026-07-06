# DeepSeek Voice 网站版

## 启动

双击 `START_WEBSITE.command`，或者执行：

```bash
python3 web_app.py --host 0.0.0.0 --port 8788
```

电脑访问 `http://127.0.0.1:8788`。手机与电脑连接同一个 Wi-Fi 后，
访问 `http://电脑局域网IP:8788`。

API Key 可以填在网页设置里，也可以在启动前配置：

```bash
export DEEPSEEK_API_KEY="sk-你的key"
```

网页不会把 API Key 保存到 `localStorage`。正式对外部署时请使用 HTTPS，
并增加身份验证，不要公开一个带有服务器 API Key 的无保护地址。
