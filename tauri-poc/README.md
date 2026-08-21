# FigmaFast Tauri

这是与 Electron 版本并存的轻量版。Tauri 使用系统 WebView2，不携带 Chromium，因此安装包和内存占用会明显更小。当前 x64 安装器约 5MB。

## 项目来源

本项目基于 [Moonvy/Figma-Net-OK](https://github.com/Moonvy/Figma-Net-OK) 改造，沿用了上游的 Figma 域名、DNS 解析和真实连接测速思路，并使用 Rust/Tauri 重写桌面运行层，增加 Hosts 备份恢复、UAC 提权、托盘和轻量安装器。

上游项目采用 ISC License。本改造项目不隶属于 Figma, Inc.；Figma 是 Figma, Inc. 的商标。

## 环境

Windows 需要：

1. Rust stable（`rustup`）
2. Visual Studio Build Tools 的“使用 C++ 的桌面开发”工作负载
3. Windows 10/11 SDK
4. WebView2 Runtime
5. Node.js 18+

安装 Rust 后，在此目录运行：

```powershell
npm install
npm run tauri:build
```

Windows NSIS 安装器会输出到 `src-tauri/target/release/bundle/nsis/`。当前已验证的 1.0.1 安装器是 `src-tauri/target/release/bundle/nsis/FigmaFast_1.0.1_x64-setup.exe`。

macOS DMG 必须在 macOS 上构建：

```bash
npm run tauri:build
```

产物输出到 `src-tauri/target/release/bundle/dmg/`。当前 Rust 版 macOS Hosts 自动提权尚未完成，macOS 包暂不建议用于自动写入 `/etc/hosts`。

## 当前能力

- 快速/全面模式入口
- 逐条 RTT 事件、取消测速
- Hosts 受控区块、原始基线备份和恢复
- 日志文件 `%USERPROFILE%/.figma-net-ok-backups/app.log`
- Windows 托盘菜单
- Windows UAC 提权写入 Hosts
- 用户提供的 `figma-icon.png` 同时作为界面、托盘和安装器图标

## 说明

应用 Hosts 时先尝试普通原子写入；Windows 权限不足会触发 UAC 管理员授权。取消授权会显示“用户取消管理员授权，Hosts 未写入”，不会修改文件。首次应用前保存 `%USERPROFILE%/.figma-net-ok-backups/hosts.original.bak`，恢复按钮会还原这份基线。

日志位于 `%USERPROFILE%/.figma-net-ok-backups/app.log`。如果安装后 Windows 资源管理器仍显示旧图标，删除旧快捷方式后重新创建，或重启资源管理器刷新图标缓存。

## 与 Electron 版本的区别

Tauri 版本安装包约 5MB，启动和安装更快；Electron 版本安装包约 80MB，但依赖 Chromium，运行环境和桌面兼容性更成熟。两个版本使用相同的 Hosts 受控区块格式和备份目录。

## 自动更新

Tauri 版已接入 GitHub Releases 更新器：启动时自动检查，也可以点击右上角“检查更新”。更新会经过签名校验，下载完成后自动重启替换。首次使用前需要配置 GitHub 仓库地址和签名密钥，详见 [UPDATES.md](UPDATES.md)。
