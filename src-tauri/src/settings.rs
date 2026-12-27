//! 用户配置 —— 读写 `settings.json`。
//!
//! # 参考项目在这里踩的两个坑
//!
//! ## 1. `noOpenCache` 永不过期
//!
//! 参考项目把「dsh 是否支持 `--no-open`」的探测结果按**可执行文件路径**缓存。
//! 路径不变，缓存就永远有效——于是用户升级 dsh（同一路径、新版二进制）后，
//! 壳仍沿用旧结论，行为与预期不符，且**没有任何界面入口可以清除它**。
//! 作者自己的注释都写着"删除 settings.json 里的 noOpenCache 即可重探"，
//! 也就是把修复责任推给了用户去手改 JSON。
//!
//! 本项目的对策：缓存键由 `lifecycle::supports_no_open` 构造为
//! `路径@版本号`，**版本一变键就变**，自动重探，无需用户干预。
//! 另外提供 `clear_no_open_cache()`，界面上也留了一个"重新探测"入口，
//! 双保险。
//!
//! ## 2. 配置损坏 = 直接崩
//!
//! 参考项目对 `settings.json` 的读取失败是不加处理的。
//! 本项目的策略是：**损坏不阻塞启动**——把坏文件改名备份，
//! 用默认值继续跑，并在日志里明确告诉用户"你的配置读不了，已备份到 X"。

use std::collections::HashMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// 默认监听端口（与 dsh 默认一致）
pub const DEFAULT_PORT: u16 = 3080;

/// DSH 版本检查跟踪的发布频道。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdateChannel {
    /// 只跟踪正式版（默认）
    Latest,
    /// 跟踪 rc 预览版（registry dist-tags 里的 `rc` 标签；缺失时回退 latest）
    Rc,
}

impl Default for UpdateChannel {
    fn default() -> Self {
        Self::Latest
    }
}

/// 主窗口的几何信息（**逻辑像素**）。
///
/// 保存的是窗口退出时的状态，下次启动时恢复——
/// 常驻托盘的工具每次打开都回到固定大小会很烦。
/// `maximized` 为真时只记"是最大化"，坐标与尺寸不参与恢复。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowGeometry {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub maximized: bool,
}

/// 版本检查等**外网请求**的代理方式。
///
/// 注意作用范围：只影响壳自己发起的出站请求（目前就是 DSH 版本检查）。
/// 壳与本地 DSH 后端之间的通信（token 交换、事件流、RPC）**永远直连
/// 127.0.0.1**，绝不走代理——本机回环走代理只会收获一层假 502。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProxyMode {
    /// 直连，不走任何代理
    Direct,
    /// 自动：先直连，失败后依次尝试环境变量代理、常见本地端口（默认，与历史行为一致）
    Auto,
    /// 只走用户在界面上填写的代理地址
    Custom,
}

impl Default for ProxyMode {
    fn default() -> Self {
        Self::Auto
    }
}

/// 应用配置。
///
/// 所有字段都带 `#[serde(default)]`，以便**旧版本配置文件缺字段时仍能读取**
/// （向前兼容：新增配置项不会让老用户的配置文件失效）。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    /// dsh 监听端口
    pub port: u16,
    /// 用户手动指定的 dsh 可执行文件路径
    pub custom_dsh_path: Option<String>,
    /// 是否允许使用 npx 兜底（会临时下载，较慢，需用户同意）
    pub allow_npx: bool,
    /// 是否固定抑制自动打开浏览器
    pub no_open: bool,
    /// `--no-open` 支持情况缓存。
    ///
    /// 键的格式见 [`crate::lifecycle::supports_no_open`]：`<可执行文件路径>@<版本>`。
    /// **注意键里带版本**，这是与参考项目的关键差异。
    pub no_open_support: HashMap<String, bool>,
    /// 关闭窗口时是否最小化到托盘而非退出
    pub close_to_tray: bool,
    /// 会话跑完时是否发送 Windows 通知（见 [`crate::notify`]）。
    ///
    /// 做成开关而不是永远开启：通知是**主动打扰**用户的能力，
    /// 必须给一个关掉它的地方。且关闭后连事件流都不必订阅，
    /// 顺带省掉一个常驻的 WebSocket 连接。
    pub notify_on_finish: bool,
    /// 会话开始跑时是否发送通知（默认关："开始跑"通常不需要打扰，
    /// "跑完了/出错了/等你审批"才是值得抬手看的时刻）
    pub notify_on_start: bool,
    /// 会话出错时是否发送通知
    pub notify_on_error: bool,
    /// 会话等待审批/提问时是否发送通知。
    ///
    /// 这类事件意味着**任务被卡住了**，不提醒用户可能一直挂着——
    /// 与"完成通知"是同一痛点，默认开启。
    pub notify_on_approval: bool,
    /// DSH 版本检查跟踪的发布频道（正式版 / rc 预览版）
    pub update_channel: UpdateChannel,
    /// 上次退出时主窗口的几何信息（下次启动恢复；`None` = 使用默认大小）
    pub window_geometry: Option<WindowGeometry>,
    /// 是否把 DSH 页面发往 GitHub 的请求改走加速镜像（见 [`crate::inject`]）。
    ///
    /// 默认开启（国内直连 GitHub 基本不通），但**留了口子**：
    /// 有些网络直连更快，而走第三方镜像既多一跳，
    /// 也把请求的仓库地址暴露给了镜像服务。
    pub gh_mirror: bool,
    /// 版本检查等外网请求的代理方式（见 [`ProxyMode`]）
    pub proxy_mode: ProxyMode,
    /// `proxy_mode == Custom` 时使用的代理地址，如 `http://127.0.0.1:7890`
    pub proxy_url: Option<String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            port: DEFAULT_PORT,
            custom_dsh_path: None,
            allow_npx: false,
            // 默认就抑制自动打开浏览器：壳内嵌显示才是本应用的存在意义。
            // 参考项目默认 false，导致用户一开就弹出系统浏览器，
            // 还得去 issue 里找怎么关。
            no_open: true,
            no_open_support: HashMap::new(),
            close_to_tray: true,
            notify_on_finish: true,
            notify_on_start: false,
            notify_on_error: true,
            notify_on_approval: true,
            update_channel: UpdateChannel::default(),
            window_geometry: None,
            gh_mirror: true,
            proxy_mode: ProxyMode::default(),
            proxy_url: None,
        }
    }
}

impl Settings {
    /// 从指定路径读取。
    ///
    /// 返回 `(配置, 提示信息)`。提示信息非空时表示发生了可告知用户的情况
    /// （例如配置文件损坏已备份）——**这种情况不应该静默**。
    pub fn load(path: &Path) -> (Self, Option<String>) {
        let raw = match fs::read_to_string(path) {
            Ok(s) => s,
            // 文件不存在是全新安装的正常情况，无需提示
            Err(e) if e.kind() == io::ErrorKind::NotFound => return (Self::default(), None),
            Err(e) => {
                return (
                    Self::default(),
                    Some(format!("读取配置失败（{e}），本次使用默认配置")),
                )
            }
        };

        match serde_json::from_str::<Settings>(&raw) {
            Ok(s) => (s, None),
            Err(e) => {
                let msg = match backup_corrupt(path) {
                    Some(b) => format!(
                        "配置文件格式有误，已备份为 {} 并恢复默认配置（原因：{e}）",
                        b.display()
                    ),
                    None => format!("配置文件格式有误（{e}），本次使用默认配置"),
                };
                (Self::default(), Some(msg))
            }
        }
    }

    /// 原子写入。
    ///
    /// 先写临时文件再改名：避免写一半断电/被杀导致配置文件残缺，
    /// 进而下次启动时读不出来。
    pub fn save(&self, path: &Path) -> io::Result<()> {
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir)?;
        }
        let tmp = path.with_extension("json.tmp");
        let text = serde_json::to_string_pretty(self)
            .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
        fs::write(&tmp, text)?;
        // Windows 上 rename 到已存在的文件会失败，先移除目标
        // （此处可接受：即使移除后 rename 失败，也只是丢配置，不丢数据）
        if path.exists() {
            let _ = fs::remove_file(path);
        }
        fs::rename(&tmp, path)
    }

    /// 清空 `--no-open` 探测缓存（供界面上的"重新探测"入口调用）
    pub fn clear_no_open_cache(&mut self) {
        self.no_open_support.clear();
    }

    /// 规范化代理地址：没有 scheme 的（如 `127.0.0.1:7890`）自动补 `http://`。
    ///
    /// 手填地址漏 scheme 是最常见的输入错误：`ureq::Proxy::new` 对无 scheme
    /// 串会直接报错，而那条报错对用户来说是晦涩的。自动补全比报错更顺滑——
    /// 本程序只支持 HTTP 系代理，补 `http://` 不会猜错方向。
    pub fn normalize_proxy_url(&mut self) {
        if let Some(url) = self
            .proxy_url
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            self.proxy_url = Some(normalize_proxy_string(url));
        }
    }
}

/// [`Settings::normalize_proxy_url`] 的字符串版：设置面板「测试连通」
/// 在**保存前**就要用草稿值发请求，走这一份共享的规范化逻辑，
/// 避免两处规则漂移（保存补了 scheme、测试没补，结果自然对不上）。
pub fn normalize_proxy_string(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if trimmed.contains("://") {
        trimmed.to_string()
    } else {
        format!("http://{trimmed}")
    }
}

/// 清理某个目录下带指定前缀的备份文件，只保留最新的 `keep` 个。
///
/// 背景：配置损坏备份（`settings.json.corrupt-*`）与陈旧锁备份
/// （`.credentials.yaml.lock.stale-*`）都是「只建不清」的——
/// 反复出问题的机器上它们会无限累积，与项目自己强调的
/// 「日志要有上限」哲学不一致。按修改时间从旧到新删除。
pub fn prune_prefixed_backups(dir: &Path, prefix: &str, keep: usize) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut matched: Vec<(std::time::SystemTime, PathBuf)> = entries
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| {
            p.is_file()
                && p.file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.starts_with(prefix))
        })
        .filter_map(|p| {
            let mtime = p.metadata().and_then(|m| m.modified()).ok()?;
            Some((mtime, p))
        })
        .collect();

    // 新的在前；保留前面 keep 个，其余删除
    matched.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, path) in matched.into_iter().skip(keep) {
        let _ = fs::remove_file(path);
    }
}

/// 把损坏的配置文件改名备份，返回备份路径
fn backup_corrupt(path: &Path) -> Option<PathBuf> {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let backup = path.with_extension(format!("json.corrupt-{secs}"));
    fs::rename(path, &backup).ok().map(|_| backup)
}

/// 配置文件的存放目录。
///
/// 放在**可执行文件同级**的 `data/` 下，而非用户的 AppData：
/// 这样整个应用是绿色的，用户可以连同 exe 一起搬走或删除，
/// 不留系统残留。这也顺应了用户"工具都装 D 盘"的偏好。
pub fn data_dir(exe_dir: &Path) -> PathBuf {
    exe_dir.join("dsh-shell-data")
}

/// 配置文件完整路径
pub fn settings_path(exe_dir: &Path) -> PathBuf {
    data_dir(exe_dir).join("settings.json")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("dsh_shell_settings_{name}"));
        let _ = fs::create_dir_all(&d);
        d.join("settings.json")
    }

    #[test]
    fn default_suppresses_browser_and_uses_3080() {
        let s = Settings::default();
        assert_eq!(s.port, DEFAULT_PORT);
        assert!(s.no_open, "默认应当抑制自动打开浏览器");
    }

    #[test]
    fn missing_file_yields_default_without_warning() {
        let p = tmp("missing");
        let _ = fs::remove_file(&p);
        let (s, warn) = Settings::load(&p);
        assert_eq!(s.port, DEFAULT_PORT);
        assert!(warn.is_none(), "全新安装不应产生提示");
    }

    #[test]
    fn roundtrip_persists_values() {
        let p = tmp("roundtrip");
        let mut s = Settings::default();
        s.port = 3099;
        s.no_open_support.insert("dsh@1.2.3".into(), true);
        s.save(&p).unwrap();

        let (loaded, warn) = Settings::load(&p);
        assert!(warn.is_none());
        assert_eq!(loaded.port, 3099);
        assert_eq!(loaded.no_open_support.get("dsh@1.2.3"), Some(&true));
        let _ = fs::remove_file(&p);
    }

    #[test]
    fn corrupt_file_is_backed_up_not_fatal() {
        let p = tmp("corrupt");
        fs::write(&p, "{ 这不是合法 json").unwrap();
        let (s, warn) = Settings::load(&p);
        // 关键：不崩、不阻塞启动，回退默认值
        assert_eq!(s.port, DEFAULT_PORT);
        let warn = warn.expect("应当提示用户配置已备份");
        assert!(warn.contains("已备份"), "实际提示: {warn}");
        // 坏文件应已改名备份，原位置不再存在
        assert!(!p.exists());
        // 备份文件确实在
        let dir = p.parent().unwrap();
        let has_backup = fs::read_dir(dir)
            .unwrap()
            .filter_map(Result::ok)
            .any(|e| e.file_name().to_string_lossy().contains("corrupt-"));
        assert!(has_backup, "应留下备份文件");
        // 清理
        if let Ok(rd) = fs::read_dir(dir) {
            for e in rd.filter_map(Result::ok) {
                let _ = fs::remove_file(e.path());
            }
        }
    }

    #[test]
    fn missing_fields_fall_back_to_defaults() {
        // 向前兼容：老配置文件缺字段也应能读
        let p = tmp("partial");
        fs::write(&p, r#"{"port": 3123}"#).unwrap();
        let (s, warn) = Settings::load(&p);
        assert!(warn.is_none());
        assert_eq!(s.port, 3123);
        // 未出现的字段用默认值
        assert!(s.no_open);
        assert!(s.close_to_tray);
        let _ = fs::remove_file(&p);
    }

    #[test]
    fn clear_cache_empties_map() {
        let mut s = Settings::default();
        s.no_open_support.insert("a@1".into(), true);
        s.clear_no_open_cache();
        assert!(s.no_open_support.is_empty());
    }

    #[test]
    fn paths_live_under_exe_dir() {
        let exe_dir = Path::new(r"D:\some\app");
        let p = settings_path(exe_dir);
        assert!(p.starts_with(exe_dir), "配置应位于程序目录下");
        assert!(p.ends_with("settings.json"));
    }

    #[test]
    fn proxy_fields_roundtrip_and_default_to_auto() {
        // 老配置没有 proxyMode/proxyUrl 字段 → 默认 Auto（保持历史行为），不报错
        let (s, warn) = Settings::load(&{
            let p = tmp("proxy_default");
            fs::write(&p, r#"{"port": 3099}"#).unwrap();
            p
        });
        assert!(warn.is_none());
        assert_eq!(s.proxy_mode, ProxyMode::Auto);
        assert!(s.proxy_url.is_none());

        // 显式配置 custom + 地址 → 原样往返
        let p = tmp("proxy_custom");
        let mut s = Settings::default();
        s.proxy_mode = ProxyMode::Custom;
        s.proxy_url = Some("http://127.0.0.1:7890".into());
        s.save(&p).unwrap();
        let (loaded, warn) = Settings::load(&p);
        assert!(warn.is_none());
        assert_eq!(loaded.proxy_mode, ProxyMode::Custom);
        assert_eq!(loaded.proxy_url.as_deref(), Some("http://127.0.0.1:7890"));
        let _ = fs::remove_file(&p);
    }

    #[test]
    fn proxy_url_without_scheme_is_normalized() {
        let mut s = Settings::default();
        s.proxy_mode = ProxyMode::Custom;
        s.proxy_url = Some("127.0.0.1:7890".into());
        s.normalize_proxy_url();
        assert_eq!(s.proxy_url.as_deref(), Some("http://127.0.0.1:7890"));

        // 已带 scheme 的原样保留
        s.proxy_url = Some("https://proxy.example.com:8443".into());
        s.normalize_proxy_url();
        assert_eq!(
            s.proxy_url.as_deref(),
            Some("https://proxy.example.com:8443")
        );

        // 空值不处理
        s.proxy_url = None;
        s.normalize_proxy_url();
        assert_eq!(s.proxy_url, None);
    }

    #[test]
    fn backup_pruning_keeps_only_the_newest() {
        let dir = std::env::temp_dir().join("dsh_shell_prune_test");
        let _ = fs::create_dir_all(&dir);
        for i in 0..5 {
            let p = dir.join(format!("settings.json.corrupt-{i}"));
            fs::write(&p, "x").unwrap();
            // Windows 的 mtime 分辨率可能不足，显式错开修改时间
            let _ = set_mtime(&p, std::time::SystemTime::now() - std::time::Duration::from_secs(600 - i as u64));
        }
        prune_prefixed_backups(&dir, "settings.json.corrupt-", 2);

        let mut left: Vec<String> = fs::read_dir(&dir)
            .unwrap()
            .filter_map(Result::ok)
            .filter_map(|e| e.file_name().to_str().map(str::to_string))
            .collect();
        left.sort();
        assert_eq!(left.len(), 2, "应只保留 2 个最新备份，实际: {left:?}");
        assert!(left.contains(&"settings.json.corrupt-4".to_string()), "最新的一定在");
        assert!(left.contains(&"settings.json.corrupt-3".to_string()), "次新的也要在");
        for e in fs::read_dir(&dir).unwrap().filter_map(Result::ok) {
            let _ = fs::remove_file(e.path());
        }
    }

    #[cfg(windows)]
    fn set_mtime(p: &Path, t: std::time::SystemTime) -> std::io::Result<()> {
        let f = fs::OpenOptions::new().write(true).open(p)?;
        f.set_modified(t)
    }

    #[cfg(not(windows))]
    fn set_mtime(_p: &Path, _t: std::time::SystemTime) -> std::io::Result<()> {
        Ok(())
    }

    #[test]
    fn new_notify_fields_roundtrip_with_defaults() {
        // 旧配置文件缺新字段 → 全部落到默认值（向前兼容）
        let p = tmp("notify_fields");
        fs::write(&p, r#"{"port": 3099}"#).unwrap();
        let (s, warn) = Settings::load(&p);
        assert!(warn.is_none());
        assert!(s.notify_on_finish);
        assert!(!s.notify_on_start, "「任务开始」通知默认关闭");
        assert!(s.notify_on_error);
        assert!(s.notify_on_approval);
        assert_eq!(s.update_channel, UpdateChannel::Latest);
        assert_eq!(s.window_geometry, None);
        let _ = fs::remove_file(&p);
    }

    #[test]
    fn window_geometry_roundtrip() {
        let p = tmp("geometry");
        let mut s = Settings::default();
        s.window_geometry = Some(WindowGeometry {
            x: 120,
            y: 80,
            width: 1280,
            height: 860,
            maximized: false,
        });
        s.save(&p).unwrap();
        let (loaded, warn) = Settings::load(&p);
        assert!(warn.is_none());
        assert_eq!(loaded.window_geometry, s.window_geometry);
        let _ = fs::remove_file(&p);
    }
}
