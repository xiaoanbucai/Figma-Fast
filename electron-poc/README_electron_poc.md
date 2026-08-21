# FigmaFast Electron

Electron 版本功能完整、兼容性较好，适合需要 Chromium 运行时和完整桌面能力的场景。

## 项目来源

本项目基于 [Moonvy/Figma-Net-OK](https://github.com/Moonvy/Figma-Net-OK) 改造，沿用了上游的 Figma 域名、DNS 解析和真实连接测速思路，并新增 Electron/Tauri 桌面界面、Hosts 备份恢复、UAC 提权、托盘和跨平台构建配置。

上游项目采用 ISC License。本改造项目不隶属于 Figma, Inc.；Figma 是 Figma, Inc. 的商标。

## 运行开发版

```powershell
cd electron-poc
npm install
npm start
```

快速模式只测试常用 DNS，全面模式测试完整列表。并发、超时和试验次数可以在界面顶部调整。测速过程中可以点击“取消”，已完成的结果会保留。

## 构建安装器

```powershell
npm run dist
```

默认产物位于 `electron-poc/dist-fast/`，也可以使用自定义输出目录：

```powershell
npx electron-builder --win nsis --x64 --config.directories.output=dist-release
```

当前已验证的 1.0.1 安装器位于 `electron-poc/dist-1.0.1/FigmaFast-Setup-1.0.1.exe`。产物为 Windows x64 NSIS 安装器，未配置商业代码签名，SmartScreen 提示属于预期行为。

macOS 构建必须在 macOS 上执行：

```bash
npm run dist:mac
```

产物输出到 `electron-poc/dist-fast/`，目标为 x64 和 arm64 DMG。当前 macOS Hosts 提权流程尚未完成，macOS 包暂不建议用于自动写入 `/etc/hosts`。

安装器会创建桌面和开始菜单快捷方式，并使用 `FigmaFast` 名称。关闭窗口后程序可以继续驻留 Windows 通知区域，右键托盘图标可重新打开或退出。

## Hosts、备份与恢复

程序只替换以下受控区块，区块外内容保持不变：

```text
# FIGMA-NET-OK START
...
# FIGMA-NET-OK END
```

首次应用前会保存原始基线：`%USERPROFILE%/.figma-net-ok-backups/hosts.original.bak`。每次写入前还会生成 `%USERPROFILE%/.figma-net-ok-backups/hosts.bak.{timestamp}`。日志位于 `%USERPROFILE%/.figma-net-ok-backups/app.log`。

点击“应用 Hosts”时，程序先尝试原子写入；权限不足会请求 Windows UAC 管理员授权，并在失败时重试和回滚。点击“恢复原始 Hosts”会优先恢复首次应用前的基线文件。

恢复最近备份示例：

```powershell
Copy-Item "$env:USERPROFILE\.figma-net-ok-backups\hosts.original.bak" "$env:SystemRoot\System32\drivers\etc\hosts"
```

管理员权限被取消、文件锁定或 I/O 失败时，界面会显示中文错误和备份位置。仍失败时可复制受控区块，手动以管理员权限编辑 hosts 文件。

## 手动写入

打开 hosts 文件：

```powershell
notepad "$env:SystemRoot\System32\drivers\etc\hosts"
```

把界面“复制受控区块”的内容粘贴到文件末尾，保存后重启 Figma。修改系统文件前请保留备份。

## 图标

界面、托盘和安装器统一使用用户提供的图标：`electron-poc/assets/figma-icon.png`。

## 免责声明

线路和 IP 的可用性会随网络环境、运营商和 Figma 服务变化。本工具仅用于直连场景，不保证可用性，也与 Figma, Inc. 无关。请确认你有权修改本机 hosts 文件，并自行承担网络与系统配置风险。
