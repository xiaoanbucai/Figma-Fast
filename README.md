# FigmaFast

FigmaFast 是一个用于改善 Figma 直连访问体验的桌面工具。它会测试多个 DNS 返回的 Figma 服务 IP，帮助用户找到当前网络环境下响应更快的线路，并可将选中的结果写入本机 Hosts 文件。

本项目适合遇到 Figma 加载慢、连接不稳定或部分资源访问失败的用户。它不提供代理、VPN 或网络加速服务，实际效果取决于用户所在网络、运营商和 Figma 服务状态。

## 主要功能

- 快速模式和全面模式测速
- 测试 Figma 相关服务的 DNS/IP 连接延迟
- 展示逐条测速结果并支持取消
- 将测速结果应用到 Hosts 文件
- 应用前自动备份 Hosts，支持恢复原始内容
- Windows 托盘驻留和 UAC 管理员授权
- Tauri 版本支持自动更新

## 下载与版本选择

推荐普通用户使用 **Tauri 版本**：安装包更小、启动更快、占用资源更少。Windows 安装包通常位于 Tauri 构建产物的 `src-tauri/target/release/bundle/nsis/` 目录。

如果遇到 WebView2 兼容性问题，或需要更完整的 Chromium 运行环境，可以使用 **Electron 版本**。Electron 安装包更大，但运行环境兼容性更成熟。

发布版本：<https://github.com/xiaoanbucai/Figma-Faster/releases>

推送到 `release` 分支的代码会自动递增 patch 版本号、提交版本变更并创建 `vX.Y.Z` tag。tag 推送后，GitHub Actions 会构建两个版本在 Windows 和 macOS 上的安装包，并自动上传到对应的 GitHub Release。

## 使用说明

1. 启动 FigmaFast。
2. 选择快速或全面测速模式并开始测试。
3. 查看各个 Figma 服务的测速结果。
4. 选择合适的结果，点击“应用 Hosts”。
5. 如果需要撤销修改，点击“恢复原始 Hosts”。

修改 Hosts 文件需要管理员权限。程序只维护以下受控区块，区块外的内容不会被主动修改：

```text
# FIGMA-NET-OK START
...
# FIGMA-NET-OK END
```

备份和日志默认保存在：

```text
%USERPROFILE%/.figma-net-ok-backups/
```

## 两个实现版本

| 版本 | 特点 | 目录 |
| --- | --- | --- |
| Tauri | 轻量、启动快、安装包小，推荐使用 | [`tauri-poc`](tauri-poc/) |
| Electron | 使用 Chromium，兼容性更成熟，安装包较大 | [`electron-poc`](electron-poc/) |

两个版本使用相同的 Hosts 受控区块和备份目录，请不要同时安装或运行两个版本，以免造成任务栏或托盘图标重复。

## 开发与构建

### Tauri 版本

需要 Node.js 18+、Rust stable、Windows WebView2 Runtime，以及 Windows C++ 构建工具：

```powershell
cd tauri-poc
npm install
npm run tauri:build
```

详细说明见 [`tauri-poc/README.md`](tauri-poc/README.md)。

### Electron 版本

```powershell
cd electron-poc
npm install
npm start
```

构建 Windows 安装包：

```powershell
npm run dist
```

详细说明见 [`electron-poc/README_electron_poc.md`](electron-poc/README_electron_poc.md)。

## 注意事项

- 修改系统 Hosts 前请确认自己有权修改本机网络配置。
- IP 和 DNS 的可用性会随网络环境、运营商和 Figma 服务变化。
- 本工具不保证一定改善访问速度，也不保证所有网络环境都可用。
- 本项目与 Figma, Inc. 无隶属关系，Figma 是 Figma, Inc. 的商标。

## 项目来源

本项目基于 [Moonvy/Figma-Net-OK](https://github.com/Moonvy/Figma-Net-OK) 改造，沿用了其 Figma 域名、DNS 解析和连接测速思路。

上游项目采用 ISC License。
