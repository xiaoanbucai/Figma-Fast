use chrono::Utc;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::{fs, net::IpAddr, path::{Path, PathBuf}, process::Command, sync::{atomic::{AtomicBool, Ordering}, Arc}, time::Instant};
use tauri::{menu::{Menu, MenuItem}, tray::TrayIconBuilder, AppHandle, Emitter, Manager, State};
use tokio::net::lookup_host;

const START: &str = "# FIGMA-NET-OK START";
const END: &str = "# FIGMA-NET-OK END";
const HOSTS: [(&str, &str); 3] = [
    ("s3-alpha-sig.figma.com", "https://s3-alpha.figma.com/profile/9b3f693e-0677-4743-89ff-822b9f6b72be"),
    ("www.figma.com", "https://www.figma.com/api/statsig/bootstrap?"),
    ("static.figma.com", "https://static.figma.com/app/icon/1/icon-192.png"),
];

#[derive(Clone)]
struct AppState { cancel: Arc<AtomicBool> }

#[derive(Debug, Clone, Serialize, Deserialize)]
struct HostEntry { ip: String, hostname: String }

#[derive(Debug, Serialize)]
struct HostsInfo { hosts_path: String, has_managed_block: bool, entries: Vec<HostEntry>, managed_entries: Vec<HostEntry> }

#[derive(Debug, Clone, Serialize)]
struct RaceEvent { #[serde(rename = "type")] event_type: String, hostname: Option<String>, ip: Option<String>, time: Option<f64>, ip_info: Option<String>, completed: Option<usize>, total: Option<usize>, status: Option<String> }

#[derive(Debug, Serialize)]
struct OperationResult { ok: bool, backup_path: String, hosts_path: String }

fn hosts_path() -> PathBuf {
    if cfg!(windows) { PathBuf::from(std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".to_string())) .join("System32/drivers/etc/hosts") } else { PathBuf::from("/etc/hosts") }
}
fn backup_dir() -> PathBuf { dirs::home_dir().unwrap_or_else(|| PathBuf::from(".")) .join(".figma-net-ok-backups") }
fn parse_entries(content: &str) -> Vec<HostEntry> {
    content.lines().filter_map(|line| { let p: Vec<&str> = line.split_whitespace().collect(); if p.len() >= 2 && !p[0].starts_with('#') { p[1..].iter().find(|host| host.to_ascii_lowercase().contains("figma")).map(|host| HostEntry { ip: p[0].into(), hostname: (*host).into() }) } else { None } }).collect()
}
fn read_hosts() -> Result<String, String> { fs::read_to_string(hosts_path()).map_err(|e| e.to_string()) }
fn write_atomic(path: &Path, content: &str) -> Result<(), String> { let temp = path.with_extension(format!("tmp-{}", std::process::id())); fs::write(&temp, content).map_err(|e| e.to_string())?; fs::rename(&temp, path).map_err(|e| e.to_string()) }
fn write_with_elevation(path: &Path, content: &str) -> Result<(), String> {
    #[cfg(windows)]
    {
        let script_path = std::env::temp_dir().join(format!("figma-fast-write-{}.ps1", std::process::id()));
        let encoded = BASE64.encode(content.as_bytes());
        let target = path.to_string_lossy().replace('\'', "''");
        let script = format!("$bytes=[Convert]::FromBase64String('{}'); [IO.File]::WriteAllBytes('{}',$bytes)", encoded, target);
        fs::write(&script_path, script).map_err(|e| e.to_string())?;
        let script_arg = script_path.to_string_lossy().replace('\'', "''");
        let command = format!("Start-Process -FilePath 'powershell.exe' -Verb RunAs -Wait -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File','{}')", script_arg);
        let result = Command::new("powershell.exe").args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &command]).status();
        let _ = fs::remove_file(&script_path);
        return match result {
            Ok(status) if status.success() => Ok(()),
            Ok(_) => Err("用户取消管理员授权，Hosts 未写入".into()),
            Err(error) => Err(format!("无法请求管理员权限：{}", error)),
        };
    }
    #[cfg(not(windows))]
    { let _ = path; let _ = content; Err("当前平台暂不支持自动提权写入 Hosts".into()) }
}
fn write_hosts(path: &Path, content: &str) -> Result<(), String> { match write_atomic(path, content) { Ok(()) => Ok(()), Err(error) if error.contains("拒绝访问") || error.contains("Access is denied") || error.contains("权限") => write_with_elevation(path, content), Err(error) => Err(error) } }
fn block_for(hosts: &[HostEntry]) -> String { let mut lines = vec![START.to_string()]; lines.extend(hosts.iter().map(|h| format!("{} {}", h.ip, h.hostname))); lines.push(END.to_string()); lines.join("\r\n") }
fn replace_block(content: &str, block: &str) -> String { match (content.find(START), content.find(END)) { (Some(start), Some(end)) if end > start => format!("{}{}{}", &content[..start], block, &content[end + END.len()..]), _ => format!("{}\r\n{}\r\n", content.trim_end(), block) } }
fn save_backup(content: &str, name: &str) -> Result<PathBuf, String> { fs::create_dir_all(backup_dir()).map_err(|e| e.to_string())?; let path = backup_dir().join(name); fs::write(&path, content).map_err(|e| e.to_string())?; Ok(path) }
fn log_line(message: &str) { let _ = fs::create_dir_all(backup_dir()); let path = backup_dir().join("app.log"); let line = format!("[{}] {}\n", Utc::now().to_rfc3339(), message); let _ = fs::OpenOptions::new().create(true).append(true).open(path).and_then(|mut f| std::io::Write::write_all(&mut f, line.as_bytes())); }

#[tauri::command]
fn hosts_info() -> Result<HostsInfo, String> { let path = hosts_path(); let content = read_hosts()?; let start = content.find(START); let end = content.find(END); let managed = matches!((start, end), (Some(s), Some(e)) if e > s); Ok(HostsInfo { hosts_path: path.to_string_lossy().into(), has_managed_block: managed, entries: parse_entries(&content), managed_entries: if managed { parse_entries(&content[start.unwrap()..end.unwrap()]) } else { vec![] } }) }

#[tauri::command]
fn hosts_block(hosts: Vec<HostEntry>) -> String { block_for(&hosts) }

#[tauri::command]
fn recent_logs() -> Vec<String> { fs::read_to_string(backup_dir().join("app.log")).unwrap_or_default().lines().rev().take(8).map(String::from).collect() }

#[tauri::command]
fn apply_hosts(hosts: Vec<HostEntry>) -> Result<OperationResult, String> { let current = read_hosts()?; let baseline = backup_dir().join("hosts.original.bak"); if !baseline.exists() { save_backup(&current, "hosts.original.bak")?; } let backup = save_backup(&current, &format!("hosts.bak.{}", Utc::now().timestamp_millis()))?; write_hosts(&hosts_path(), &replace_block(&current, &block_for(&hosts)))?; log_line("Hosts 写入成功"); Ok(OperationResult { ok: true, backup_path: backup.to_string_lossy().into(), hosts_path: hosts_path().to_string_lossy().into() }) }

#[tauri::command]
fn reset_hosts() -> Result<OperationResult, String> { let baseline = backup_dir().join("hosts.original.bak"); if !baseline.exists() { return Err("没有找到 Hosts 原始备份，请先应用一次 Hosts。".into()); } let content = fs::read_to_string(&baseline).map_err(|e| e.to_string())?; write_hosts(&hosts_path(), &content)?; log_line("Hosts 已恢复到原始备份"); Ok(OperationResult { ok: true, backup_path: baseline.to_string_lossy().into(), hosts_path: hosts_path().to_string_lossy().into() }) }

async fn resolve_ips(hostname: &str) -> Vec<IpAddr> { lookup_host((hostname, 443)).await.map(|items| items.map(|x| x.ip()).collect()).unwrap_or_default() }

#[tauri::command]
async fn start_race(app: AppHandle, state: State<'_, AppState>, mode: String, concurrency: usize, timeout: u64, trials: usize) -> Result<(), String> {
    state.cancel.store(false, Ordering::SeqCst); let _ = app.emit("race-event", RaceEvent { event_type: "start".into(), hostname: None, ip: None, time: None, ip_info: None, completed: None, total: None, status: None });
    let _ = mode; let _ = concurrency; let trials = trials.max(1); let timeout = timeout.max(500);
    let mut all_best = Vec::new();
    for (hostname, url) in HOSTS {
        if state.cancel.load(Ordering::SeqCst) { break; }
        let ips = resolve_ips(hostname).await; let total = ips.len(); let mut completed = 0; let mut best: Option<(IpAddr, f64)> = None;
        for ip in ips {
            if state.cancel.load(Ordering::SeqCst) { break; }
            let client = Client::builder().timeout(std::time::Duration::from_millis(timeout)).resolve(hostname, (ip, 443).into()).build().map_err(|e| e.to_string())?;
            let mut times = Vec::new();
            for _ in 0..trials { let started = Instant::now(); if client.get(url).send().await.is_ok() { times.push(started.elapsed().as_secs_f64() * 1000.0); } }
            let time = if times.is_empty() { f64::INFINITY } else { times.iter().sum::<f64>() / times.len() as f64 }; completed += 1;
            let _ = app.emit("race-event", RaceEvent { event_type: "ip-result".into(), hostname: Some(hostname.into()), ip: Some(ip.to_string()), time: Some(time), ip_info: Some("未知地区".into()), completed: Some(completed), total: Some(total), status: None });
            if time.is_finite() && best.map(|(_, old)| time < old).unwrap_or(true) { best = Some((ip, time)); }
        }
        if let Some((ip, time)) = best { let entry = HostEntry { ip: ip.to_string(), hostname: hostname.into() }; all_best.push(entry.clone()); let _ = app.emit("race-event", RaceEvent { event_type: "best-ip".into(), hostname: Some(hostname.into()), ip: Some(entry.ip), time: Some(time), ip_info: Some("未知地区".into()), completed: None, total: None, status: None }); }
    }
    let status = if state.cancel.load(Ordering::SeqCst) { "cancelled" } else { "done" }; let _ = app.emit("race-event", RaceEvent { event_type: "done".into(), hostname: None, ip: None, time: None, ip_info: None, completed: None, total: None, status: Some(status.into()) }); Ok(())
}

#[tauri::command]
fn cancel_race(state: State<'_, AppState>) { state.cancel.store(true, Ordering::SeqCst); }

pub fn run() {
    tauri::Builder::default().manage(AppState { cancel: Arc::new(AtomicBool::new(false)) }).plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.show();
            let _ = window.set_focus();
        }
    })).plugin(tauri_plugin_opener::init()).plugin(tauri_plugin_process::init()).plugin(tauri_plugin_updater::Builder::new().build()).setup(|app| {
        let show = MenuItem::with_id(app, "show", "打开 FigmaFast", true, None::<&str>)?; let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?; let menu = Menu::with_items(app, &[&show, &quit])?;
        TrayIconBuilder::new().menu(&menu).tooltip("FigmaFast").on_menu_event(|app, event| match event.id.as_ref() { "show" => { if let Some(window) = app.get_webview_window("main") { let _ = window.show(); let _ = window.set_focus(); } }, "quit" => app.exit(0), _ => {} }).build(app)?; Ok(())
    }).invoke_handler(tauri::generate_handler![hosts_info, hosts_block, recent_logs, apply_hosts, reset_hosts, start_race, cancel_race]).run(tauri::generate_context!()).expect("error while running FigmaFast");
}
