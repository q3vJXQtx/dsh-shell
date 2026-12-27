import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type {
  Settings,
  ShellUpdateStatus,
  UpdateChannel,
  UpdateStatus,
  ProxyMode,
} from "../types";
import { PROXY_MODE_OPTIONS } from "../types";
import whaleUrl from "../assets/whale.png";
import {
  IconDatabase,
  IconFileText,
  IconFolderOpen,
  IconGlobe,
  IconInfo,
  IconPower,
  IconSliders,
} from "../Icons";

/** 设置面板的四个分组 + 关于页 */
type SettingsPage = "startup" | "behavior" | "network" | "data" | "about";

const NAV_ITEMS: { key: SettingsPage; label: string; icon: JSX.Element }[] = [
  { key: "startup", label: "启动", icon: <IconPower /> },
  { key: "behavior", label: "行为", icon: <IconSliders /> },
  { key: "network", label: "网络", icon: <IconGlobe /> },
  { key: "data", label: "数据", icon: <IconDatabase /> },
  { key: "about", label: "关于", icon: <IconInfo /> },
];

/** 页内二级标题（同一页里再按主题分区） */
function SecTitle({ children }: { children: string }) {
  return <h4 className="sec-title">{children}</h4>;
}

/**
 * 设置面板 —— 左导航 + 右内容 的分页布局。
 *
 * # 为什么重构掉长滚动页
 *
 * 分组从"卷到哪里是哪里"变成"点哪去哪"：找设置项不再依赖滚动条，
 * 以后加分组也不怕页面无限变长。这是桌面应用（VS Code / Telegram 等）
 * 通行的设置形态。
 *
 * # 联动与即时生效
 *
 * - 「任务完成通知」是通知子系统的总闸：关闭后事件流监听整体退出，
 *   其余三个通知项随之禁用（它们依赖同一条事件流）。
 *   开关保存后**立即生效**（后端起/停监听线程），不需要重启壳。
 * - 自定义代理有「测试连通」：用与真实检查相同的端点试连，
 *   成功给耗时与版本，失败给具体原因——比保存后碰运气强。
 */
export default function SettingsPanel({
  settings,
  update,
  shellUpdate,
  version,
  dataDir,
  onCheckUpdate,
  onCheckShellUpdate,
  onClose,
  onSaved,
}: {
  settings: Settings;
  update: UpdateStatus | null;
  shellUpdate: ShellUpdateStatus | null;
  version: string;
  dataDir: string;
  onCheckUpdate: () => void;
  onCheckShellUpdate: () => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [page, setPage] = useState<SettingsPage>("startup");
  const [draft, setDraft] = useState<Settings>(settings);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgTone, setMsgTone] = useState<"info" | "ok" | "err">("info");
  /** 改了未保存就点关闭 → 两步确认（草稿静默丢弃是最气人的丢失方式） */
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  /** 恢复默认同样破坏性，两步确认 */
  const [confirmReset, setConfirmReset] = useState(false);
  /** 代理连通测试 */
  const [proxyTest, setProxyTest] = useState<string | null>(null);
  const [proxyTesting, setProxyTesting] = useState(false);

  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);
  useEffect(() => {
    if (!dirty) setDraft(settings);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  function say(text: string, tone: "info" | "ok" | "err" = "info") {
    setMsg(text);
    setMsgTone(tone);
  }

  // 切页时不丢草稿：有未保存修改时先确认
  function switchPage(next: SettingsPage) {
    if (next === page) return;
    if (dirty && !confirmDiscard) {
      say("有未保存的修改——先「保存」，或点「放弃修改」后再切换");
      return;
    }
    setMsg(null);
    setConfirmDiscard(false);
    setPage(next);
  }

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await invoke("update_settings", { next: draft });
      say("已保存", "ok");
      setConfirmDiscard(false);
      onSaved();
    } catch (e) {
      say(String(e), "err");
    } finally {
      setBusy(false);
    }
  }

  async function recheck() {
    setBusy(true);
    setMsg(null);
    try {
      const ok = await invoke<boolean>("recheck_no_open");
      say(
        ok
          ? "当前 DSH 支持 --no-open，启动时可抑制浏览器弹窗"
          : "当前 DSH 不支持 --no-open，启动时无法抑制浏览器弹窗",
        ok ? "ok" : "info",
      );
      onSaved();
    } catch (e) {
      say(String(e), "err");
    } finally {
      setBusy(false);
    }
  }

  async function restoreDefaults() {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const next = await invoke<Settings>("restore_default_settings");
      setDraft(next);
      say("已恢复默认设置", "ok");
      setConfirmReset(false);
      onSaved();
    } catch (e) {
      say(String(e), "err");
    } finally {
      setBusy(false);
    }
  }

  async function testProxy() {
    const raw = draft.proxyUrl ?? "";
    if (!raw.trim()) {
      say("先填一个代理地址再测试", "err");
      return;
    }
    setProxyTesting(true);
    setProxyTest(null);
    try {
      const result = await invoke<string>("test_proxy", { proxy: raw });
      setProxyTest(result);
    } catch (e) {
      setProxyTest(`✕ ${String(e)}`);
    } finally {
      setProxyTesting(false);
    }
  }

  function handleClose() {
    if (dirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }

  function set<K extends keyof Settings>(key: K, value: Settings[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setConfirmDiscard(false);
  }

  const cacheEntries = Object.keys(draft.noOpenSupport);
  const proxyHint =
    PROXY_MODE_OPTIONS.find((o) => o.value === draft.proxyMode)?.hint ?? "";
  // 总闸关闭时其余通知项全部禁用（它们依赖同一条事件流）
  const notifyExtraDisabled = !draft.notifyOnFinish;

  return (
    <div className="drawer" role="dialog" aria-modal="true" aria-label="设置">
      <div className="drawer-head">
        <span className="title">设置</span>
        {dirty && <span className="confirm-hint">有未保存的修改</span>}
        <span style={{ flex: 1 }} />
        <button className="primary" onClick={save} disabled={busy}>
          保存
        </button>
        {confirmDiscard ? (
          <>
            <span className="confirm-hint">放弃未保存的修改？</span>
            <button className="primary danger" onClick={onClose}>
              放弃修改
            </button>
            <button onClick={() => setConfirmDiscard(false)}>继续编辑</button>
          </>
        ) : (
          <button className="ghost" onClick={handleClose}>
            关闭
          </button>
        )}
      </div>

      <div className="settings-layout">
        <nav className="settings-nav" aria-label="设置分组">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.key}
              className={`settings-nav-item ${page === item.key ? "on" : ""}`}
              onClick={() => switchPage(item.key)}
            >
              <span className="ico" aria-hidden="true">
                {item.icon}
              </span>
              {item.label}
            </button>
          ))}
        </nav>

        <div className="settings-content" key={page}>
          {msg && (
            <div className={`note tone-${msgTone}`}>
              {msg}
              {confirmReset && (
                <span style={{ display: "inline-flex", gap: 8, marginLeft: 10 }}>
                  <button className="primary danger" onClick={() => void restoreDefaults()}>
                    确认恢复默认
                  </button>
                  <button onClick={() => setConfirmReset(false)}>取消</button>
                </span>
              )}
            </div>
          )}

          {page === "startup" && (
            <>
              <h3 className="page-title">启动</h3>
              <p className="page-desc">
                这几项决定「用哪个命令、带哪些参数去拉起 DSH」，保存后自动重启后端生效。
              </p>

              <div className="field">
                <label htmlFor="port">监听端口</label>
                <input
                  id="port"
                  type="number"
                  min={1}
                  max={65535}
                  value={draft.port}
                  onChange={(e) => set("port", Number(e.target.value) || 3080)}
                />
                <p className="desc">默认 3080。端口冲突时这里改一个就行。</p>
              </div>

              <div className="field">
                <label htmlFor="dshPath">DSH 可执行文件路径（可选）</label>
                <input
                  id="dshPath"
                  type="text"
                  placeholder="留空则自动查找（环境变量 → 自定义路径 → PATH → 本地安装）"
                  value={draft.customDshPath ?? ""}
                  onChange={(e) =>
                    set(
                      "customDshPath",
                      e.target.value.trim() === "" ? null : e.target.value,
                    )
                  }
                />
                <p className="desc">
                  当自动查找失败时，可在这里直接指定 <code>dsh</code> 的完整路径。
                </p>
              </div>

              <SecTitle>浏览器与兜底</SecTitle>
              <div className="check">
                <Switch
                  id="noOpen"
                  checked={draft.noOpen}
                  onChange={(v) => set("noOpen", v)}
                />
                <label htmlFor="noOpen">
                  启动时不要用系统浏览器打开页面
                  <p className="desc">
                    勾选后会给 dsh 传 <code>--no-open</code>，页面只在当前窗口内显示。
                    探测缓存共 {cacheEntries.length} 条（键含 DSH 版本，升级自动重探）。
                  </p>
                </label>
              </div>

              <div className="check">
                <Switch
                  id="allowNpx"
                  checked={draft.allowNpx}
                  onChange={(v) => set("allowNpx", v)}
                />
                <label htmlFor="allowNpx">
                  允许使用 npx 兜底
                  <p className="desc">
                    当本机没有任何 dsh 安装时，退而用 npx 临时拉取并运行。
                    首次会下载整个包，可能比较慢。
                  </p>
                </label>
              </div>

              <div className="actions">
                <button onClick={recheck} disabled={busy}>
                  重新探测 --no-open 支持情况
                </button>
              </div>
            </>
          )}

          {page === "behavior" && (
            <>
              <h3 className="page-title">行为</h3>
              <p className="page-desc">即时生效，不需要重启后端。</p>

              <SecTitle>窗口</SecTitle>
              <div className="check">
                <Switch
                  id="closeToTray"
                  checked={draft.closeToTray}
                  onChange={(v) => set("closeToTray", v)}
                />
                <label htmlFor="closeToTray">
                  关闭窗口时最小化到托盘
                  <p className="desc">
                    勾选后点关闭只是把窗口藏进托盘，后端继续运行；
                    左键单击托盘图标可唤回窗口，右键菜单里有「退出」。
                    不勾选则关闭窗口即退出程序，并一并停掉它启动的 DSH 进程。
                  </p>
                </label>
              </div>

              <SecTitle>通知</SecTitle>
              <div className="check">
                <Switch
                  id="notifyOnFinish"
                  checked={draft.notifyOnFinish}
                  onChange={(v) => set("notifyOnFinish", v)}
                />
                <label htmlFor="notifyOnFinish">
                  任务完成时发送系统通知
                  <p className="desc">
                    DSH 会话跑完、而窗口不在前台时弹 Windows 通知，点通知本体即可回到这里。
                    窗口在前台时不打扰——你正看着结果，再弹一次是噪音。
                    关闭后本程序也不再订阅会话事件流（保存后立即生效）。
                  </p>
                </label>
              </div>

              <div className={notifyExtraDisabled ? "check disabled" : "check"}>
                <Switch
                  id="notifyOnStart"
                  checked={draft.notifyOnStart}
                  onChange={(v) => set("notifyOnStart", v)}
                  disabled={notifyExtraDisabled}
                />
                <label htmlFor="notifyOnStart">
                  任务开始运行时也通知
                  <p className="desc">
                    默认关：开始跑通常不需要打扰，
                    「跑完了 / 出错了 / 等你审批」才是值得抬手看的时刻。
                  </p>
                </label>
              </div>

              <div className={notifyExtraDisabled ? "check disabled" : "check"}>
                <Switch
                  id="notifyOnError"
                  checked={draft.notifyOnError}
                  onChange={(v) => set("notifyOnError", v)}
                  disabled={notifyExtraDisabled}
                />
                <label htmlFor="notifyOnError">
                  任务出错时发送通知
                  <p className="desc">会话报错时提醒（窗口在前台时不打扰）。</p>
                </label>
              </div>

              <div className={notifyExtraDisabled ? "check disabled" : "check"}>
                <Switch
                  id="notifyOnApproval"
                  checked={draft.notifyOnApproval}
                  onChange={(v) => set("notifyOnApproval", v)}
                  disabled={notifyExtraDisabled}
                />
                <label htmlFor="notifyOnApproval">
                  等待审批 / 提问时发送通知
                  <p className="desc">
                    任务被卡住等人操作时提醒。不提醒的话任务可能一直挂着——
                    与完成通知是同一痛点，默认开启。
                  </p>
                </label>
              </div>

              {notifyExtraDisabled && (
                <div className="note tone-info">
                  总闸已关：上面三项通知依赖同一条事件流，重新打开「任务完成通知」后可再单独调整。
                </div>
              )}

              <SecTitle>页面增强</SecTitle>
              <div className="check">
                <Switch
                  id="ghMirror"
                  checked={draft.ghMirror}
                  onChange={(v) => set("ghMirror", v)}
                />
                <label htmlFor="ghMirror">
                  GitHub 请求走加速镜像
                  <p className="desc">
                    DSH 插件常要从 GitHub 拉文件，国内直连基本不通。
                    勾选后页面里发往 github.com 等域名的请求会被改写成
                    <code>gh-proxy.com</code> 前缀（本机与其它站点不受影响；
                    不含 api.github.com，凭据不会经过第三方）。
                    改完需要重新加载页面才生效。
                  </p>
                </label>
              </div>

              <SecTitle>快捷键</SecTitle>
              <div className="kbd-row">
                <span>
                  <kbd>Esc</kbd> 关闭弹层
                </span>
                <span>
                  <kbd>F5</kbd> 刷新页面
                </span>
                <span>
                  <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd> 诊断
                </span>
                <span>
                  <kbd>Ctrl</kbd>+<kbd>,</kbd> 设置
                </span>
              </div>
            </>
          )}

          {page === "network" && (
            <>
              <h3 className="page-title">网络</h3>
              <p className="page-desc">
                仅影响壳自己访问外网；与本地 DSH 后端的通信始终直连本机回环，不走代理。
              </p>

              <SecTitle>版本检查代理</SecTitle>
              <div className="field">
                <div className="seg" role="group" aria-label="代理方式">
                  {PROXY_MODE_OPTIONS.map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      className={draft.proxyMode === o.value ? "on" : ""}
                      onClick={() => set("proxyMode", o.value as ProxyMode)}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                <p className="desc">{proxyHint}</p>
                {draft.proxyMode === "custom" && (
                  <>
                    <input
                      type="text"
                      placeholder="http://127.0.0.1:7890"
                      value={draft.proxyUrl ?? ""}
                      onChange={(e) => {
                        set(
                          "proxyUrl",
                          e.target.value.trim() === "" ? null : e.target.value,
                        );
                        setProxyTest(null);
                      }}
                      style={{ marginTop: 6 }}
                    />
                    <div className="actions" style={{ marginTop: 8 }}>
                      <button
                        onClick={() => void testProxy()}
                        disabled={proxyTesting}
                      >
                        {proxyTesting ? "测试中…" : "测试连通"}
                      </button>
                    </div>
                    {proxyTest && (
                      <p
                        className={`proxy-test ${
                          proxyTest.startsWith("✕") ? "err" : "ok"
                        }`}
                      >
                        {proxyTest}
                      </p>
                    )}
                    <p className="desc">
                      支持 http/https 代理，填<b>混合端口</b>或 <b>Http 端口</b>
                      （如 Clash 混合 7890）。纯 Socks 端口不支持；
                      忘了写 <code>http://</code> 前缀也没关系，保存时自动补全。
                    </p>
                  </>
                )}
              </div>

              <SecTitle>DSH 更新</SecTitle>
              <div className="field">
                <div className="seg" role="group" aria-label="更新频道">
                  {(
                    [
                      { value: "latest", label: "只看正式版" },
                      { value: "rc", label: "跟踪 rc 预览版" },
                    ] as { value: UpdateChannel; label: string }[]
                  ).map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      className={draft.updateChannel === o.value ? "on" : ""}
                      onClick={() => set("updateChannel", o.value)}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
                <p className="desc">
                  rc 频道跟踪 registry 的 <code>rc</code> 标签（DSH 常发预发布版）；没有 rc 时回退正式版。
                </p>
                <p className="desc">{updateLine(update)}</p>
                <div className="actions">
                  <button
                    onClick={onCheckUpdate}
                    disabled={update?.status === "checking"}
                  >
                    {update?.status === "checking" ? "检查中…" : "检查 DSH 更新"}
                  </button>
                </div>
                {update?.status === "available" && (
                  <p className="desc">
                    升级命令：<code className="cmd">{update.command}</code>
                    <br />
                    只检查、不代为安装：各人的安装方式不同，命令也不同。
                  </p>
                )}
              </div>
            </>
          )}

          {page === "data" && (
            <>
              <h3 className="page-title">数据</h3>
              <p className="page-desc">找日志、改配置文件、恢复出厂，都在这里。</p>

              <div className="actions" style={{ marginTop: 0 }}>
                <button
                  className="labeled"
                  onClick={() => void invoke("reveal_data_dir")}
                >
                  <IconFolderOpen />
                  打开数据目录
                </button>
                <button
                  className="labeled"
                  onClick={() => void invoke("open_log_file")}
                  title="用系统默认编辑器打开运行日志"
                >
                  <IconFileText />
                  打开日志文件
                </button>
              </div>

              {confirmReset ? (
                <div className="note tone-err">
                  确认恢复默认设置？端口、路径、全部通知开关都会回到出厂值（立即生效）。
                  <span style={{ display: "inline-flex", gap: 8, marginLeft: 10 }}>
                    <button className="primary danger" onClick={() => void restoreDefaults()}>
                      确认恢复
                    </button>
                    <button onClick={() => setConfirmReset(false)}>取消</button>
                  </span>
                </div>
              ) : (
                <div className="actions">
                  <button onClick={() => setConfirmReset(true)} disabled={busy}>
                    恢复默认设置
                  </button>
                </div>
              )}

              <p className="desc" style={{ margin: "12px 2px" }}>
                配置保存在程序目录下的 <code>dsh-shell-data/settings.json</code>，
                整个应用是绿色的，删除该目录即可恢复出厂状态。
                崩溃备份（<code>settings.json.corrupt-*</code>）与陈旧锁备份
                （<code>*.lock.stale-*</code>）自动只保留最新 5 个。
              </p>
            </>
          )}

          {page === "about" && (
            <>
              <h3 className="page-title">关于</h3>
              <p className="page-desc">版本、源码与更新。</p>

              <div className="about-card">
                <img className="about-logo" src={whaleUrl} alt="DSH Shell 鲸鱼图标" draggable={false} />
                <div className="about-name">DSH Shell</div>
                <div className="about-ver">
                  <span className="ver-pill">v{version}</span>
                  Windows x64 · MIT
                </div>
                <p className="desc" style={{ margin: "0 0 12px" }}>
                  把 <code>dsh web</code> 装进原生窗口的轻量桌面壳：
                  一键启动、崩溃自愈、常驻托盘、任务事件通知。
                </p>
                <div className="about-links">
                  <button onClick={onCheckShellUpdate} disabled={shellUpdate?.status === "checking"}>
                    {shellUpdate?.status === "checking" ? "检查中…" : "检查壳更新"}
                  </button>
                  <button
                    className="ghost"
                    onClick={() => void invoke("open_shell_releases")}
                  >
                    Releases 页
                  </button>
                </div>
                {shellUpdate && (
                  <p className="desc" style={{ marginTop: 10 }}>
                    {shellUpdateLine(shellUpdate)}
                  </p>
                )}
                <p className="desc" style={{ marginTop: 12, wordBreak: "break-all" }}>
                  数据目录：{dataDir}
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** 滑动开关（视觉化的 checkbox）：原生 input 保留可访问性，只做视觉隐藏 */
function Switch({
  id,
  checked,
  onChange,
  disabled = false,
}: {
  id: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <span className="switch">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="track" aria-hidden="true" />
    </span>
  );
}

/** 把版本检查结果渲染成一行可读文本（五种状态都要有交代） */
function updateLine(u: UpdateStatus | null): string {
  if (!u) return "尚未检查。程序启动 10 秒后会自动检查一次。";
  switch (u.status) {
    case "checking":
      return "正在检查…";
    case "upToDate":
      return `已是最新版本 v${u.current}`;
    case "available":
      return `发现新版本：v${u.current} → v${u.latest}`;
    case "skipped":
      return u.reason;
    case "failed":
      return `检查失败：${u.message}`;
  }
}

/** 壳自身版本检查结果的展示文本 */
function shellUpdateLine(u: ShellUpdateStatus | null): string {
  if (!u) return "尚未检查。";
  switch (u.status) {
    case "checking":
      return "正在检查…";
    case "upToDate":
      return `已是最新版本 v${u.current}`;
    case "available":
      return `发现新版本：v${u.current} → v${u.latest}（结果也会显示在主界面横幅）`;
    case "failed":
      return `检查失败：${u.message}`;
  }
}
