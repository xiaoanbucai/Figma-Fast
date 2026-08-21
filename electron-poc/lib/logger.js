const fs = require("fs")
const os = require("os")
const path = require("path")

const backupDir = path.join(os.homedir(), ".figma-net-ok-backups")
const logPath = path.join(backupDir, "app.log")

function ensureDir() {
    fs.mkdirSync(backupDir, { recursive: true })
}

function log(message, meta) {
    ensureDir()
    const suffix = meta ? ` ${JSON.stringify(meta)}` : ""
    const line = `[${new Date().toISOString()}] ${message}${suffix}\n`
    fs.appendFileSync(logPath, line, "utf8")
    return line.trim()
}

function readRecent(limit = 80) {
    try {
        return fs.readFileSync(logPath, "utf8").split(/\r?\n/).filter(Boolean).slice(-limit)
    } catch {
        return []
    }
}

module.exports = { backupDir, logPath, log, readRecent }
