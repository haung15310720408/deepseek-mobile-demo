# 上传到 GitHub

这台电脑没有安装 `gh` 命令，所以不能直接在终端里一键创建仓库。你可以用 GitHub 网页或 GitHub Desktop 上传。

## 方式一：GitHub 网页上传

1. 打开 GitHub，新建一个仓库，建议选 Private。
2. 仓库创建后，选择上传文件。
3. 上传 `deepseek_mobile_demo` 目录里的内容。
4. 确保仓库根目录能看到：

```text
package.json
pnpm-lock.yaml
capacitor.config.json
www/
android/
.github/workflows/android-debug-apk.yml
```

注意：`.github` 是隐藏目录，网页上传时要确认它也被上传，否则 Actions 不会出现。

## 方式二：命令行上传

如果你已经有一个空的 GitHub 仓库地址，例如：

```text
https://github.com/你的用户名/deepseek-mobile-demo.git
```

可以运行：

```bash
cd /Users/hhhhh/Documents/Codex/2026-07-06/r-g/outputs/deepseek_mobile_demo
git init
git add .
git commit -m "Initial Android demo"
git branch -M main
git remote add origin https://github.com/你的用户名/deepseek-mobile-demo.git
git push -u origin main
```

上传后进入：

```text
Actions -> Build Android Debug APK -> Run workflow
```

构建完成后下载 artifact，里面就是 `app-debug.apk`。
