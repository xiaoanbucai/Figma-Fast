# Windows 代码签名

当前 Electron PoC 产物未签名。签名是可选发布步骤，不影响本地安装测试。

## electron-builder

准备代码签名证书后，在构建环境配置：

```powershell
$env:CSC_LINK = "C:\certs\figmanetok.pfx"
$env:CSC_KEY_PASSWORD = "证书密码"
npm run dist
```

CI 中使用平台 Secrets 注入 `CSC_LINK`（通常是 base64 或安全文件 URL）和 `CSC_KEY_PASSWORD`，不要把证书或密码提交到仓库。

## signtool

安装 Windows SDK 后：

```powershell
signtool sign /fd SHA256 /a /tr http://timestamp.digicert.com /td SHA256 `
  electron-poc\dist\FigmaNetOK Setup 1.0.0.exe
signtool verify /pa electron-poc\dist\FigmaNetOK Setup 1.0.0.exe
```

## osslsigncode

在 Linux 或 macOS 上也可以使用：

```bash
osslsigncode sign -pkcs12 certificate.p12 -pass pass:YOUR_PASSWORD \
  -t http://timestamp.digicert.com \
  -in "FigmaNetOK Setup 1.0.0.exe" \
  -out "FigmaNetOK Setup 1.0.0-signed.exe"
```

时间戳服务和证书的 EKU、有效期需要符合 Windows 软件发布要求。签名不能完全消除 SmartScreen 风险，但能提供可验证的发布者身份。
