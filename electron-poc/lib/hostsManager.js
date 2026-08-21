const fs = require("fs")
const os = require("os")
const path = require("path")
const sudo = require("sudo-prompt")
const { backupDir, log } = require("./logger")

const START = "# FIGMA-NET-OK START"
const END = "# FIGMA-NET-OK END"

function getHostsPath() {
    return os.platform() === "win32"
        ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "drivers", "etc", "hosts")
        : "/etc/hosts"
}

function parseEntries(content) {
    return content.split(/\r?\n/).flatMap((line, index) => {
        const clean = line.trim()
        if (!clean || clean.startsWith("#")) return []
        const parts = clean.split(/\s+/)
        return parts.slice(1).filter((hostname) => !hostname.startsWith("#") && hostname.includes("figma")).map((hostname) => ({
            ip: parts[0], hostname, line: index + 1, raw: line,
        }))
    })
}

function readHosts() {
    const hostsPath = getHostsPath()
    try {
        const content = fs.readFileSync(hostsPath, "utf8")
        const start = content.indexOf(START)
        const end = content.indexOf(END)
        const hasManagedBlock = start >= 0 && end > start
        return { hostsPath, content, hasManagedBlock, entries: parseEntries(content), managedEntries: hasManagedBlock ? parseEntries(content.slice(start, end)) : [] }
    } catch (error) {
        return { hostsPath, content: "", hasManagedBlock: false, entries: [], managedEntries: [], error: error.message }
    }
}

function blockFor(hosts) {
    return [START, ...hosts.map(({ ip, hostname }) => `${ip} ${hostname}`), END].join("\r\n")
}

function replaceBlock(content, block) {
    const start = content.indexOf(START)
    const end = content.indexOf(END)
    if (start >= 0 && end > start) {
        return `${content.slice(0, start)}${block}${content.slice(end + END.length)}`
    }
    const prefix = content.endsWith("\n") ? content : `${content}\r\n`
    return `${prefix}\r\n${block}\r\n`
}

function writeAtomic(target, content) {
    const temp = `${target}.${process.pid}.${Date.now()}.tmp`
    fs.writeFileSync(temp, content, "utf8")
    try {
        fs.renameSync(temp, target)
    } catch (error) {
        try { fs.unlinkSync(temp) } catch {}
        throw error
    }
}

function backup(content) {
    fs.mkdirSync(backupDir, { recursive: true })
    const backupPath = path.join(backupDir, `hosts.bak.${Date.now()}`)
    fs.writeFileSync(backupPath, content, "utf8")
    return backupPath
}

function latestBackup() {
    try {
        const candidates = fs.readdirSync(backupDir)
            .filter((name) => name.startsWith("hosts.bak."))
            .map((name) => ({ name, path: path.join(backupDir, name) }))
            .filter(({ path: backupPath }) => fs.statSync(backupPath).isFile())
            .sort((a, b) => fs.statSync(b.path).mtimeMs - fs.statSync(a.path).mtimeMs)
        if (!candidates.length) return null
        return { path: candidates[0].path, content: fs.readFileSync(candidates[0].path, "utf8") }
    } catch {
        return null
    }
}

function baselineBackup() {
    const baselinePath = path.join(backupDir, "hosts.original.bak")
    try {
        if (!fs.existsSync(baselinePath)) return null
        return { path: baselinePath, content: fs.readFileSync(baselinePath, "utf8") }
    } catch {
        return null
    }
}

function errorKind(error) {
    if (error.code === "EPERM" || error.code === "EACCES") return "uac-cancelled"
    if (error.code === "EBUSY" || error.code === "ETXTBSY") return "locked"
    if (error.code === "ENOSPC" || error.code === "EIO") return "io"
    return "unknown"
}

function elevatedWrite(hostsPath, content) {
    const scriptPath = path.join(os.tmpdir(), `figma-net-ok-write-${process.pid}-${Date.now()}.ps1`)
    const encoded = Buffer.from(content, "utf8").toString("base64")
    const script = `$bytes=[Convert]::FromBase64String('${encoded}'); [IO.File]::WriteAllBytes('${hostsPath.replace(/'/g, "''")}', $bytes)`
    fs.writeFileSync(scriptPath, script, "utf8")
    return new Promise((resolve, reject) => {
        sudo.exec(`powershell -NoProfile -ExecutionPolicy Bypass -File "${scriptPath}"`, { name: "FigmaNetOK" }, (error) => {
            try { fs.unlinkSync(scriptPath) } catch {}
            if (error) reject(error)
            else resolve()
        })
    })
}

async function applyHosts(hosts) {
    const current = readHosts()
    if (current.error) throw Object.assign(new Error(current.error), { kind: "io" })
    if (!current.hasManagedBlock && !baselineBackup()) {
        fs.mkdirSync(backupDir, { recursive: true })
        fs.writeFileSync(path.join(backupDir, "hosts.original.bak"), current.content, "utf8")
    }
    const backupPath = backup(current.content)
    const content = replaceBlock(current.content, blockFor(hosts))
    let lastError
    for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
            try { writeAtomic(current.hostsPath, content) } catch (error) {
                if (!["EACCES", "EPERM"].includes(error.code)) throw error
                await elevatedWrite(current.hostsPath, content)
            }
            log("Hosts 写入成功", { backupPath, hostsPath: current.hostsPath })
            return { ok: true, backupPath, hostsPath: current.hostsPath, kind: null }
        } catch (error) {
            lastError = error
            log("Hosts 写入失败", { attempt: attempt + 1, kind: errorKind(error), message: error.message })
        }
    }
    try { writeAtomic(current.hostsPath, current.content) } catch { /* 最后的回滚也可能需要管理员权限 */ }
    log("Hosts 已回滚", { backupPath })
    throw Object.assign(new Error(`Hosts 写入失败，已回滚到备份：${backupPath}`), { kind: errorKind(lastError), backupPath })
}

async function resetHosts() {
    const current = readHosts()
    if (current.error) throw new Error(current.error)
    const original = baselineBackup() || latestBackup()
    if (!original) {
        throw Object.assign(new Error("没有找到 Hosts 备份，无法恢复电脑原始 Hosts。请先应用一次 Hosts 或手动恢复。"), { kind: "no-backup" })
    }
    try {
        try { writeAtomic(current.hostsPath, original.content) } catch (error) {
            if (!["EACCES", "EPERM"].includes(error.code)) throw error
            await elevatedWrite(current.hostsPath, original.content)
        }
        log("Hosts 已恢复到备份", { backupPath: original.path, hostsPath: current.hostsPath })
        return { ok: true, backupPath: original.path, hostsPath: current.hostsPath }
    } catch (error) {
        log("Hosts 重置失败", { message: error.message })
        throw error
    }
}

module.exports = { START, END, getHostsPath, readHosts, blockFor, replaceBlock, applyHosts, resetHosts, latestBackup, errorKind }
