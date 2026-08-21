const $ = (id) => document.getElementById(id)
let mode = "fast"
let bestHosts = []
let running = false
const toast = (message, error = false) => { const node = $("toast"); node.textContent = message; node.className = `toast show${error ? " error" : ""}`; setTimeout(() => node.className = "toast", 3600) }
const setStatus = (message) => $("appStatus").textContent = message
const setActionStatus = (message, error = false) => { const node = $("actionStatus"); node.textContent = message; node.classList.toggle("error", error) }
const setHostActionBusy = (busy, label) => { $("apply").disabled = busy || bestHosts.length === 0; $("copy").disabled = busy || bestHosts.length === 0; $("reset").disabled = busy; $("apply").classList.toggle("busy", busy && label === "apply"); $("reset").classList.toggle("busy", busy && label === "reset"); $("apply").textContent = busy && label === "apply" ? "应用中…" : "应用 Hosts"; $("reset").textContent = busy && label === "reset" ? "恢复中…" : "恢复原始 Hosts" }
const renderLogs = (lines = []) => $("logLines").innerHTML = lines.slice(-6).map((line) => `<div>${escapeHtml(line)}</div>`).join("")
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]))

async function refreshHosts() {
    const info = await window.figmaApp.hosts.info()
    $("hostPath").textContent = info.hostsPath
    $("managedState").textContent = info.hasManagedBlock ? "已启用" : "未启用"
    $("managedState").style.color = info.hasManagedBlock ? "var(--green)" : "var(--orange)"
    $("managedCount").textContent = `${info.managedEntries.length} 条受控线路`
    $("hostState").textContent = info.hasManagedBlock ? "已找到受控区块" : "暂无受控区块"
    $("hostHint").textContent = info.error ? "读取失败" : `${info.entries.length} 条 Figma 相关条目`
    $("hostEntries").innerHTML = info.managedEntries.map((entry) => `<li>${escapeHtml(entry.ip)} <span>${escapeHtml(entry.hostname)}</span></li>`).join("") || "<li>等待应用最佳线路</li>"
    if (info.error) toast(`Hosts 读取失败：${info.error}`, true)
}

function rowFor(event) {
    const id = `row-${event.hostname}-${event.ip}`.replace(/[^a-z0-9-]/gi, "-")
    let row = document.getElementById(id)
    if (!row) { row = document.createElement("div"); row.id = id; row.className = "result-row"; $("results").appendChild(row) }
    row.innerHTML = `<div><strong>${escapeHtml(event.hostname)}</strong><small>${event.completed || 0} / ${event.total || "-"} 次完成</small></div><div><strong>${escapeHtml(event.ip)}</strong><small>${escapeHtml(event.ipInfo || "测速中")}</small></div><div class="rtt">${Number.isFinite(event.time) ? `${Math.round(event.time)} ms` : "超时"}</div>`
    return row
}

window.figmaApp.race.onEvent((event) => {
    if (event.type === "start") { $("results").innerHTML = ""; $("progressBar").style.width = "0%"; $("progressText").textContent = "准备线路"; return }
    if (event.type === "ipResult") {
        const row = rowFor(event)
        const percent = event.total ? Math.round(event.completed / event.total * 100) : 0
        $("progressBar").style.width = `${percent}%`; $("progressText").textContent = `${percent}% · ${event.hostname || ""}`
    }
    if (event.type === "bestIp") { bestHosts = bestHosts.filter((item) => item.hostname !== event.hostname).concat({ hostname: event.hostname, ip: event.ip, time: event.time, ipInfo: event.ipInfo }); rowFor(event).classList.add("fastest") }
    if (event.type === "done") { running = false; $("start").disabled = false; $("cancel").disabled = true; setStatus(event.status === "cancelled" ? "已取消" : "测速完成"); $("progressText").textContent = event.status === "cancelled" ? "已取消" : "全部完成"; $("apply").disabled = bestHosts.length === 0; $("copy").disabled = bestHosts.length === 0; if (event.hosts) bestHosts = event.hosts }
})

$("start").onclick = async () => { running = true; bestHosts = []; $("start").disabled = true; $("cancel").disabled = false; setStatus("测速中"); try { await window.figmaApp.race.start({ mode, concurrency: Number($("concurrency").value), timeout: Number($("timeout").value), trials: Number($("trials").value) }) } catch (error) { running = false; $("start").disabled = false; $("cancel").disabled = true; toast(error.message || "测速失败", true); setStatus("发生错误") } }
$("cancel").onclick = () => { if (running) { setStatus("正在取消"); window.figmaApp.race.cancel() } }
$("apply").onclick = async () => { if (!bestHosts.length) return; setHostActionBusy(true, "apply"); setStatus("正在应用 Hosts"); setActionStatus("正在请求权限并写入 Hosts，请稍候…"); try { const result = await window.figmaApp.hosts.apply(bestHosts); setStatus("Hosts 已应用"); setActionStatus(`已应用，备份已保存：${result.backupPath}`); toast("Hosts 应用成功，备份已保存"); await refreshHosts() } catch (error) { setStatus("Hosts 应用失败"); setActionStatus(error.message || "Hosts 写入失败", true); toast(error.message || "Hosts 写入失败", true) } finally { setHostActionBusy(false) } }
$("copy").onclick = async () => { await window.figmaApp.hosts.copy(bestHosts); toast("受控区块已复制到剪贴板") }
$("reset").onclick = async () => { setHostActionBusy(true, "reset"); setStatus("正在恢复 Hosts"); setActionStatus("正在恢复原始 Hosts，请稍候…"); try { const result = await window.figmaApp.hosts.reset(); setStatus("已恢复原始 Hosts"); setActionStatus(`已恢复原始 Hosts：${result.backupPath}`); toast("已恢复电脑原始 Hosts"); await refreshHosts() } catch (error) { setStatus("Hosts 恢复失败"); setActionStatus(error.message || "恢复 Hosts 失败", true); toast(error.message || "恢复 Hosts 失败", true) } finally { setHostActionBusy(false) } }
$("refresh").onclick = refreshHosts
$("openLog").onclick = () => window.figmaApp.logs.open()
$("openFolder").onclick = () => window.figmaApp.logs.folder()
document.querySelectorAll(".mode").forEach((button) => button.onclick = () => { document.querySelectorAll(".mode").forEach((node) => node.classList.remove("active")); button.classList.add("active"); mode = button.dataset.mode })
window.figmaApp.onLogUpdate((data) => renderLogs(data.lines))
Promise.all([refreshHosts(), window.figmaApp.logs.recent().then((data) => renderLogs(data.lines))]).catch((error) => toast(error.message, true))
