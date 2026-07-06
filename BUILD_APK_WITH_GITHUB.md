# 用 GitHub 云编译 APK

本机不装 Android Studio 也可以生成 APK。把这个 `deepseek_mobile_demo` 工程上传到 GitHub 后，GitHub Actions 会自动编译。

## 1. 上传到 GitHub

新建一个 GitHub 仓库，然后把 `deepseek_mobile_demo` 目录里的内容传上去。

仓库根目录应该能看到这些文件：

```text
package.json
capacitor.config.json
android/
www/
.github/workflows/android-debug-apk.yml
```

## 2. 触发构建

进入 GitHub 仓库：

```text
Actions -> Build Android Debug APK -> Run workflow
```

等待构建完成。

## 3. 下载 APK

构建完成后，在页面底部的 Artifacts 下载：

```text
deepseek-voice-demo-debug-apk
```

解压后会得到：

```text
app-debug.apk
```

## 4. 安装到荣耀 Magic5 Pro

把 `app-debug.apk` 发到手机，例如用微信文件传输、数据线、网盘都可以。

手机上打开 APK 时，如果提示不允许安装未知来源应用：

```text
设置 -> 安全 -> 更多安全设置 -> 安装外部来源应用
```

给当前打开 APK 的应用授权，然后安装。

## 5. App 内填写

确保电脑后端已启动：

```bash
cd /Users/hhhhh/Documents/Codex/2026-07-06/r-g/outputs/deepseek_stream_tool
export DEEPSEEK_API_KEY="sk-你的key"
python3 web_app.py --host 0.0.0.0 --port 8788
```

手机 App 里填写后端地址，例如：

```text
http://172.20.93.88:8788
```

如果电脑端已经设置 `DEEPSEEK_API_KEY`，手机 App 里的 API Key 可以留空。
