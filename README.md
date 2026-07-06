# DeepSeek Voice Demo Android

这是给荣耀 Magic5 Pro 这类 Android 手机准备的 demo 工程。

同一套对话功能也提供手机网站版，不安装 APK 也能使用。

## 架构

```text
手机 App -> 电脑上的本地代理 -> DeepSeek API
```

demo 阶段可以在手机 App 里填 DeepSeek API Key。正式产品不要这样做，应把 Key 放到后端。

## 电脑端启动代理

```bash
cd /Users/hhhhh/Documents/Codex/2026-07-06/r-g/outputs/deepseek_stream_tool
export DEEPSEEK_API_KEY="sk-你的key"
python3 web_app.py --host 0.0.0.0 --port 8788
```

查看电脑局域网 IP：

```bash
ipconfig getifaddr en0
```

假设查到的是 `192.168.1.23`，手机 App 里的后端地址填：

```text
http://192.168.1.23:8788
```

手机和电脑需要在同一个 Wi-Fi 下。

## 手机网站版

进入 `server` 目录后双击 `START_WEBSITE.command`，或运行：

```bash
cd server
python3 web_app.py --host 0.0.0.0 --port 8788
```

手机和电脑连接同一个 Wi-Fi，然后用手机 Chrome 打开：

```text
http://电脑局域网IP:8788
```

网站版支持文字输入、浏览器语音识别、录音暂停、结束本轮自动发送、
上下文连续对话、流式回复和首字耗时显示。手机窄屏会自动折叠设置面板。

如果要从外网访问并稳定使用麦克风，应把 `server` 部署到带 HTTPS 的服务，
并在服务器环境变量中配置 `DEEPSEEK_API_KEY`。

## 构建 Android Demo

如果你不想在本机安装 Android Studio，可以用 GitHub 云编译：

```text
BUILD_APK_WITH_GITHUB.md
```

如果 Android Studio 提示手机系统需要更新，可以只生成 APK 后手动安装：

```text
INSTALL_WITHOUT_PHONE_UPGRADE.md
```

本机需要安装：

```text
JDK 17+
Android Studio
Android SDK
```

然后：

```bash
cd /Users/hhhhh/Documents/Codex/2026-07-06/r-g/outputs/deepseek_mobile_demo
pnpm install
pnpm run add:android
pnpm run sync
pnpm run open:android
```

在 Android Studio 里连接荣耀 Magic5 Pro，点击 Run 安装。

## 手机操作

1. 打开 App。
2. 填后端地址，例如 `http://192.168.1.23:8788`。
3. 如果电脑端已经设置 `DEEPSEEK_API_KEY`，手机里的 DeepSeek API Key 可以留空。
4. 保持模型为 `deepseek-v4-flash`。
5. 点击“开始说话”。
6. 第一次会请求麦克风权限，允许。
7. 说完后点“结束本轮并发送”。
8. 等 DeepSeek 流式回复。

## 注意

如果手机无法连接后端：

```text
确认手机和电脑在同一个 Wi-Fi
确认电脑代理用 --host 0.0.0.0 启动
确认 macOS 防火墙没有拦截 Python
确认后端地址不是 127.0.0.1
```
