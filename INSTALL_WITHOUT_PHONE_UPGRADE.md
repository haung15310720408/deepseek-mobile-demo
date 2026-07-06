# 不升级手机系统的安装方式

这个 demo 当前配置：

```text
minSdkVersion = 23
```

也就是 Android 6.0 及以上理论上都可以安装。荣耀 Magic5 Pro 不需要为了这个 demo 升级系统。

## 推荐方式：只生成 APK，不用 Android Studio 直接运行到手机

Android Studio 有时会在“Run 到手机”时提示设备、驱动或系统环境问题。你可以避开这一步，只让它生成 APK。

在 Android Studio 里：

```text
Build -> Build Bundle(s) / APK(s) -> Build APK(s)
```

生成后 APK 通常在：

```text
deepseek_mobile_demo/android/app/build/outputs/apk/debug/app-debug.apk
```

然后把 `app-debug.apk` 发到荣耀手机上，直接点开安装。

## 手机上安装

如果提示不能安装未知来源应用：

```text
设置 -> 安全 -> 更多安全设置 -> 安装外部来源应用
```

给你用来打开 APK 的应用授权，例如文件管理、浏览器、微信或网盘。

## 如果仍然提示系统版本不支持

检查是不是 Android Studio 在提示“运行/调试设备不支持”，而不是 APK 本身不支持。只要 APK 能生成，通常可以手动安装。

如果手机安装 APK 时明确提示“解析包错误”或“应用不兼容”，再考虑降低依赖版本或换更老的 Capacitor/Android Gradle 配置。
