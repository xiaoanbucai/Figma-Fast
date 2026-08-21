const path = require("path")
const { app, BrowserWindow, ipcMain, shell, clipboard, Tray, Menu } = require("electron")
process.env.NODE_PATH = path.join(__dirname, "node_modules")
require("module").Module._initPaths()
global.spinner = { start() {}, info() {}, succeed() {} }
const appLib = path.join(__dirname, "lib")
module.paths.push(path.join(__dirname, "node_modules"))
module.paths.push(appLib)
const host2ips = require(path.join(appLib, "host2ips"))
const raceIps = require(path.join(appLib, "raceIps"))
const { readHosts, applyHosts, resetHosts, blockFor } = require("./lib/hostsManager")
const { logPath, log, readRecent } = require("./lib/logger")
const APP_ID = "com.mrxiaoan.figma-fast"
const APP_ICON = path.join(__dirname, "assets/figma-icon.png")
app.setAppUserModelId(APP_ID)

const HOSTS = [
    { hostname: "s3-alpha-sig.figma.com", testUrl: "https://s3-alpha.figma.com/profile/9b3f693e-0677-4743-89ff-822b9f6b72be" },
    { hostname: "www.figma.com", testUrl: "https://www.figma.com/api/statsig/bootstrap?" },
    { hostname: "static.figma.com", testUrl: "https://static.figma.com/app/icon/1/icon-192.png" },
]
const DNS = [
    [null, "本地 DNS", true], ["223.5.5.5", "阿里 DNS", true], ["119.29.29.29", "腾讯 DNS", true],
    ["180.184.1.1", "火山引擎 DNS", true], ["114.114.114.114", "114 DNS", true], ["8.8.8.8", "Google DNS", false],
]
let mainWindow
let activeRun
let tray
let quitting = false

if (!app.requestSingleInstanceLock()) {
    app.quit()
} else {
    app.on("second-instance", () => {
        if (!mainWindow) return
        if (mainWindow.isMinimized()) mainWindow.restore()
        mainWindow.show()
        mainWindow.focus()
    })
}

function send(channel, payload) { mainWindow?.webContents.send(channel, payload) }
function createWindow() {
    mainWindow = new BrowserWindow({ width: 1280, height: 800, minWidth: 960, minHeight: 680, backgroundColor: "#10151c", icon: APP_ICON, webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false } })
    mainWindow.loadFile(path.join(__dirname, "renderer/index.html"))
    tray = new Tray(APP_ICON)
    tray.setToolTip("FigmaFast")
    tray.setContextMenu(Menu.buildFromTemplate([
        { label: "打开 FigmaFast", click: () => { mainWindow.show(); mainWindow.focus() } },
        { type: "separator" },
        { label: "退出", click: () => { quitting = true; app.quit() } },
    ]))
    tray.on("double-click", () => { mainWindow.show(); mainWindow.focus() })
    mainWindow.on("close", (event) => {
        if (!quitting) {
            event.preventDefault()
            mainWindow.hide()
        }
    })
}

ipcMain.handle("hosts:info", () => readHosts())
ipcMain.handle("logs:recent", () => ({ path: logPath, lines: readRecent() }))
ipcMain.handle("logs:open", () => shell.openPath(logPath))
ipcMain.handle("logs:folder", () => shell.openPath(path.dirname(logPath)))
ipcMain.handle("hosts:copy", (_, hosts) => { clipboard.writeText(blockFor(hosts)); return true })
ipcMain.handle("hosts:apply", async (_, hosts) => {
    try { const result = await applyHosts(hosts); send("log:update", { lines: readRecent() }); return result }
    catch (error) { log("用户看到 Hosts 写入错误", { kind: error.kind, message: error.message }); throw { message: error.message, kind: error.kind, backupPath: error.backupPath } }
})
ipcMain.handle("hosts:reset", async () => { const result = await resetHosts(); send("log:update", { lines: readRecent() }); return result })
ipcMain.handle("race:start", async (_, options = {}) => {
    if (activeRun) return { status: "running" }
    const controller = new AbortController()
    activeRun = controller
    const allResults = []
    try {
        send("race:event", { type: "start", hostCount: HOSTS.length })
        for (let hostIndex = 0; hostIndex < HOSTS.length; hostIndex += 1) {
            if (controller.signal.aborted) break
            const host = HOSTS[hostIndex]
            let ips = (await Promise.all(DNS.filter(([, , fast]) => options.mode !== "fast" || fast).map(([ip, name]) => host2ips(host.hostname, ip, name).catch(() => [])))).flat()
            ips = [...new Set(ips)]
            const best = await raceIps(host.testUrl, ips, { ...options, signal: controller.signal, onEvent: (event) => send("race:event", { ...event, hostname: host.hostname, hostIndex, hostCount: HOSTS.length }) })
            if (best.ip) allResults.push({ hostname: host.hostname, ip: best.ip, time: best.time, ipInfo: best.ipInfo })
            if (best.status === "cancelled") break
        }
        const result = { status: controller.signal.aborted ? "cancelled" : "done", hosts: allResults }
        send("race:event", { type: "done", ...result })
        return result
    } finally { activeRun = null }
})
ipcMain.handle("race:cancel", () => { activeRun?.abort(); return true })

app.whenReady().then(() => {
    log("应用启动")
    createWindow()
    app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow() })
})
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit() })
