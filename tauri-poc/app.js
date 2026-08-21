import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { check } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'

const $ = (id) => document.getElementById(id)
let mode = 'fast'
let bestHosts = []
let running = false
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]))
const toast = (message, error = false) => { const node = $('toast'); node.textContent = message; node.className = `toast show${error ? ' error' : ''}`; setTimeout(() => node.className = 'toast', 3600) }
const status = (value) => $('appStatus').textContent = value
const actionStatus = (value, error = false) => { $('actionStatus').textContent = value; $('actionStatus').classList.toggle('error', error) }
const setHostActionBusy = (busy, label) => { $('apply').disabled = busy || bestHosts.length === 0; $('copy').disabled = busy || bestHosts.length === 0; $('reset').disabled = busy; $('apply').classList.toggle('busy', busy && label === 'apply'); $('reset').classList.toggle('busy', busy && label === 'reset'); $('apply').textContent = busy && label === 'apply' ? '应用中…' : '应用 Hosts'; $('reset').textContent = busy && label === 'reset' ? '恢复中…' : '恢复原始 Hosts' }
const renderLogs = (lines = []) => $('logLines').innerHTML = lines.slice(-6).map((line) => `<div>${escapeHtml(line)}</div>`).join('')
const updateButton = document.createElement('button')
updateButton.id = 'checkUpdate'
updateButton.className = 'update-button'
updateButton.textContent = '检查更新'
document.querySelector('.top-status').appendChild(updateButton)

async function installUpdate(update) {
  updateButton.disabled = true
  updateButton.textContent = '下载中…'
  status(`正在下载 ${update.version}`)
  try {
    await update.downloadAndInstall((event) => {
      if (event.event === 'Started') updateButton.textContent = '下载中…'
      if (event.event === 'Progress' && event.contentLength) updateButton.textContent = `下载 ${Math.round(event.downloaded / event.contentLength * 100)}%`
      if (event.event === 'Finished') updateButton.textContent = '准备重启…'
    })
    await relaunch()
  } catch (error) {
    updateButton.disabled = false
    updateButton.textContent = '检查更新'
    status('更新失败')
    toast(`更新失败：${String(error)}`, true)
  }
}

async function checkForUpdate(manual = false) {
  updateButton.disabled = true
  updateButton.textContent = '检查中…'
  try {
    const update = await check()
    if (!update) { if (manual) toast('当前已是最新版本'); updateButton.textContent = '检查更新'; updateButton.disabled = false; return }
    updateButton.textContent = `更新到 ${update.version}`
    updateButton.disabled = false
    updateButton.onclick = () => installUpdate(update)
    if (!manual) toast(`发现新版本 ${update.version}`)
  } catch (error) {
    updateButton.textContent = '检查更新'
    updateButton.disabled = false
    if (manual) toast(`检查更新失败：${String(error)}`, true)
  }
}

async function refreshHosts() {
  const info = await invoke('hosts_info')
  $('hostPath').textContent = info.hosts_path
  $('managedState').textContent = info.has_managed_block ? '已启用' : '未启用'
  $('managedState').style.color = info.has_managed_block ? 'var(--green)' : 'var(--orange)'
  $('managedCount').textContent = `${info.managed_entries.length} 条受控线路`
  $('hostState').textContent = info.has_managed_block ? '已找到受控区块' : '暂无受控区块'
  $('hostHint').textContent = `${info.entries.length} 条 Figma 相关条目`
  $('hostEntries').innerHTML = info.managed_entries.map((entry) => `<li>${escapeHtml(entry.ip)} <span>${escapeHtml(entry.hostname)}</span></li>`).join('') || '<li>等待应用最佳线路</li>'
}
function rowFor(event) {
  const id = `row-${event.hostname}-${event.ip}`.replace(/[^a-z0-9-]/gi, '-')
  let row = document.getElementById(id)
  if (!row) { row = document.createElement('div'); row.id = id; row.className = 'result-row'; $('results').appendChild(row) }
  row.innerHTML = `<div><strong>${escapeHtml(event.hostname)}</strong><small>${event.completed || 0} / ${event.total || '-'} 完成</small></div><div><strong>${escapeHtml(event.ip)}</strong><small>${escapeHtml(event.ip_info || '测速中')}</small></div><div class="rtt">${Number.isFinite(event.time) ? `${Math.round(event.time)} ms` : '超时'}</div>`
  return row
}

listen('race-event', ({ payload: event }) => {
  if (event.type === 'start') { $('results').innerHTML = ''; $('progressBar').style.width = '0%'; return }
  if (event.type === 'ip-result') { rowFor(event); const percent = event.total ? Math.round(event.completed / event.total * 100) : 0; $('progressBar').style.width = `${percent}%`; $('progressText').textContent = `${percent}% · ${event.hostname}` }
  if (event.type === 'best-ip') { bestHosts = bestHosts.filter((item) => item.hostname !== event.hostname).concat({ hostname: event.hostname, ip: event.ip, time: event.time, ip_info: event.ip_info }); rowFor(event).classList.add('fastest') }
  if (event.type === 'done') { running = false; $('start').disabled = false; $('cancel').disabled = true; status(event.status === 'cancelled' ? '已取消' : '测速完成'); $('apply').disabled = bestHosts.length === 0; $('copy').disabled = bestHosts.length === 0; actionStatus(event.status === 'cancelled' ? '测速已取消' : '测速完成，可应用 Hosts') }
})
$('start').onclick = async () => { running = true; bestHosts = []; $('start').disabled = true; $('cancel').disabled = false; status('测速中'); try { await invoke('start_race', { mode, concurrency: Number($('concurrency').value), timeout: Number($('timeout').value), trials: Number($('trials').value) }) } catch (error) { running = false; $('start').disabled = false; $('cancel').disabled = true; toast(String(error), true) } }
$('cancel').onclick = () => { if (running) invoke('cancel_race') }
$('apply').onclick = async () => { if (!bestHosts.length) return; setHostActionBusy(true, 'apply'); status('正在应用 Hosts'); actionStatus('正在请求权限并写入 Hosts，请稍候…'); try { const result = await invoke('apply_hosts', { hosts: bestHosts }); status('Hosts 已应用'); actionStatus(`已应用，备份已保存：${result.backup_path}`); toast('Hosts 应用成功，备份已保存'); await refreshHosts() } catch (error) { status('Hosts 应用失败'); actionStatus(String(error), true); toast(String(error), true) } finally { setHostActionBusy(false) } }
$('copy').onclick = async () => { await navigator.clipboard.writeText(await invoke('hosts_block', { hosts: bestHosts })); toast('受控区块已复制到剪贴板') }
$('reset').onclick = async () => { setHostActionBusy(true, 'reset'); status('正在恢复 Hosts'); actionStatus('正在恢复原始 Hosts，请稍候…'); try { const result = await invoke('reset_hosts'); status('已恢复原始 Hosts'); actionStatus(`已恢复原始 Hosts：${result.backup_path}`); toast('已恢复电脑原始 Hosts'); await refreshHosts() } catch (error) { status('Hosts 恢复失败'); actionStatus(String(error), true); toast(String(error), true) } finally { setHostActionBusy(false) } }
$('refresh').onclick = refreshHosts
updateButton.onclick = () => checkForUpdate(true)
document.querySelectorAll('.mode').forEach((button) => button.onclick = () => { document.querySelectorAll('.mode').forEach((node) => node.classList.remove('active')); button.classList.add('active'); mode = button.dataset.mode })
Promise.all([refreshHosts(), invoke('recent_logs').then(renderLogs)]).catch((error) => toast(String(error), true))
setTimeout(() => checkForUpdate(false), 1200)
