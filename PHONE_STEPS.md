# 荣耀 Magic5 Pro Demo 操作步骤

我已经生成了 Android demo 工程：

```text
/Users/hhhhh/Documents/Codex/2026-07-06/r-g/outputs/deepseek_mobile_demo
```

当前这台电脑检测到的局域网 IP 是：

```text
172.20.93.88
```

所以手机 App 里的后端地址先填：

```text
http://172.20.93.88:8788
```

如果换了 Wi-Fi，这个 IP 可能会变，重新运行：

```bash
ipconfig getifaddr en0
```

## 1. 启动电脑后端

```bash
cd /Users/hhhhh/Documents/Codex/2026-07-06/r-g/outputs/deepseek_stream_tool
export DEEPSEEK_API_KEY="sk-你的key"
python3 web_app.py --host 0.0.0.0 --port 8788
```

如果 macOS 弹窗询问是否允许 Python 接收网络连接，选择允许。

## 2. 安装 Android 构建工具

这台机器当前缺少 Java Runtime / Android SDK，所以我已经把工程做出来了，但没有在这里编译 APK。

你需要安装：

```text
Android Studio
JDK 17 或使用 Android Studio 自带 JBR
Android SDK
```

## 3. 打开 Android 工程

打开 Android Studio，选择：

```text
Open
```

然后打开这个目录：

```text
/Users/hhhhh/Documents/Codex/2026-07-06/r-g/outputs/deepseek_mobile_demo/android
```

等待 Gradle Sync。Android Studio 如果提示安装 SDK / Build Tools，点同意安装。

## 4. 荣耀 Magic5 Pro 准备

在手机上：

```text
设置 -> 关于手机 -> 连续点击版本号 7 次
设置 -> 系统和更新 -> 开发人员选项 -> 打开 USB 调试
```

用 USB 线连接电脑，手机上弹出“允许 USB 调试”时点允许。

## 5. 运行到手机

Android Studio 顶部设备栏选择你的荣耀 Magic5 Pro，然后点击 Run。

安装完成后打开 App：

```text
后端地址: http://172.20.93.88:8788
DeepSeek API Key: 留空即可，如果电脑端已设置环境变量
模型: deepseek-v4-flash
```

点击“开始说话”，第一次会请求麦克风权限，点允许。说完点“结束本轮并发送”，模型会流式回复。

## 常见问题

如果显示连接不上后端：

```text
确认手机和电脑在同一个 Wi-Fi
确认后端用 --host 0.0.0.0 启动
确认后端地址不是 127.0.0.1
确认 macOS 防火墙允许 Python
确认电脑 IP 没有变化
```
