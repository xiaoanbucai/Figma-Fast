# 自动更新配置

Tauri 使用 `tauri-plugin-updater`，更新源为 GitHub Releases。应用启动后会自动检查，也可以点击右上角“检查更新”。发现版本后点击版本按钮，程序会下载、校验、安装并自动重启。

## 第一次配置

1. 更新源已经配置为：

```text
https://github.com/xiaoanbucai/Figma-Faster/releases/latest/download/latest.json
```

2. 生成 Tauri 更新签名密钥。不要把私钥提交到仓库。当前项目已经生成并配置公钥；如果重新生成密钥，需要同步替换 `tauri.conf.json` 中的 `plugins.updater.pubkey`：

```powershell
npx tauri signer generate --write-keys "$env:USERPROFILE\.tauri\figmafast.key"
```

命令输出的公钥填入 `tauri.conf.json` 的 `plugins.updater.pubkey`。

3. 在 GitHub 仓库 Settings -> Secrets and variables -> Actions 中添加：

```text
TAURI_SIGNING_PRIVATE_KEY
TAURI_SIGNING_PRIVATE_KEY_PASSWORD
```

`TAURI_SIGNING_PRIVATE_KEY` 的值是私钥文件内容，密码是生成密钥时设置的密码。私钥只放 GitHub Secrets，不要写入代码或 README。

## 发布版本

向 `release` 分支推送代码后，`.github/workflows/version-and-tag.yml` 会自动递增 patch 版本号，同步两个应用版本、Tauri 配置和 Cargo 锁定文件，提交版本变更并推送 `vX.Y.Z` tag。

`.github/workflows/release.yml` 会在 Windows/macOS 上构建 Tauri 和 Electron 包，并将四个安装包和 `latest.json` 自动上传到对应的正式 GitHub Release。版本发布不再需要手动打 tag 或手动发布 Draft。

## 注意

更新签名公钥一旦发布后不要随意更换，否则已经安装的客户端无法验证后续更新。macOS 发布还需要 Apple 签名/公证配置才能减少 Gatekeeper 警告。
