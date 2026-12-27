import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

import DiagnosticsPanel from "./components/DiagnosticsPanel";
import FailurePanel from "./components/FailurePanel";
import PhasePanel, { HealingPanel } from "./components/PhasePanel";
import SettingsPanel from "./components/SettingsPanel";
import {
  IconClose,
  IconCopy,
  IconDiagnostics,
  IconExternal,
  IconMaximize,
  IconMinimize,
  IconRefresh,
  IconRestart,
  IconRestore,
  IconSettings,
  IconStop,
} from "./Icons";
import whaleUrl from "./assets/whale.png";
import type {
  BackendState,
  Bounds,
  ShellUpdateStatus,
  Snapshot,
  UpdateStatus,
} from "./types";

/**
 * 自绘窗口控制（最小化 / 最大化还原 / 关闭）。
 *
 * 系统标题栏已去掉（decorations: false），这三个按钮是唯一的窗口控制入口：
 * - 关闭走 Tauri 的 close()，仍会触发 CloseRequested——
 *   "关窗进托盘"与托盘不可用降级真退出的语义完全不变；
 * - 最大化状态靠 tauri://resize 事件 + isMaximized() 查询同步，
 *   决定显示最大化还是还原图标。
 */
function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  const win = getCurrentWindow();

  useEffect(() => {
    void win.isMaximized().then(setMaximized);
    let unlisten: (() => void) | undefined;
    void listen("tauri://resize", () => {
      void win.isMaximized().then(setMaximized);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="win-controls">
      <button
        className="win-btn"
        title="最小化"
        onClick={() => void win.minimize()}
        tabIndex={-1}
      >
        <IconMinimize />
      </button>
      <button
        className="win-btn"
        title={maximized ? "还原" : "最大化"}
        onClick={() => void win.toggleMaximize()}
        tabIndex={-1}
      >
        {maximized ? <IconRestore /> : <IconMaximize />}
      </button>
      <button
        className="win-btn close"
        title="关闭（收进托盘）"
        onClick={() => void win.close()}
        tabIndex={-1}
      >
        <IconClose />
      </button>
    </div>
  );
}

/**
 * 应用外壳。
 *
 * # 关于"为什么用轮询同时还要监听事件"
 *
 * 只用事件：如果后端在前端挂载**之前**就绪，`shell://ready` 会被完全错过，
 * 前端就永远停在"启动中"——这类"时序性卡死"正是参考项目最难查的一类问题。
 * 只用轮询：状态变化会有最多 1 秒延迟，点按钮后的反馈显得迟钝。
 *
 * 因此两者都用：事件负责**即时性**，轮询负责**兜底与自恢复**。
 * 轮询是这里的"真相来源"，即使事件全丢也不会卡死。
 */
export default function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [diagOpen, setDiagOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** 操作失败时的提示（例如接管被安全闸门拦下） */
  const [notice, setNotice] = useState<string | null>(null);
  /**
   * DSH 版本检查结果。
   *
   * 由后端通过 `shell://update` 事件推来 —— 检查要走网络，
   * 做成同步命令会把调用方挂住好几秒。
   */
  const [update, setUpdate] = useState<UpdateStatus | null>(null);
  /** 壳自身的版本检查结果（设置面板手动触发） */
  const [shellUpdate, setShellUpdate] = useState<ShellUpdateStatus | null>(null);
  /** 「复制升级命令」的短暂回执 */
  const [copied, setCopied] = useState(false);
  /** 「复制访问地址」的短暂回执 */
  const [urlCopied, setUrlCopied] = useState(false);

  const hostRef = useRef<HTMLDivElement>(null);
  /** 已经加载到聊天视图里的 URL，避免重复导航 */
  const loadedUrl = useRef<string | null>(null);
  /**
   * DSH 页面是否已完成加载（Rust 的 on_page_load Finished 发事件告知）。
   * 未完成期间隐藏原生子 WebView、显示加载层——原生 WebView 永远盖在
   * DOM 之上，不隐藏的话加载层根本看不见。
   */
  const [chatPageReady, setChatPageReady] = useState(false);

  // ---- 快照刷新（轮询降频） ----------------------------------------------
  //
  // 全量快照 = 克隆 + 序列化 + IPC。本程序的定位是"常驻托盘跑几天"，
  // 窗口藏起来时用同一频率跑就是纯浪费——把节奏放缓到 5 秒，
  // 可见时仍是 1 秒（兜底语义不变）。
  const refresh = useCallback(async () => {
    try {
      setSnap(await invoke<Snapshot>("get_snapshot"));
    } catch {
      // 启动极早期命令可能尚未注册，忽略即可（下一轮会成功）
    }
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    let unlisten: (() => void) | undefined;
    let unlistenPanel: (() => void) | undefined;
    let unlistenUpdate: (() => void) | undefined;
    let unlistenShellUpdate: (() => void) | undefined;

    const schedule = () => {
      // document.hidden 覆盖"窗口藏进托盘 / 最小化"两种形态
      const delay = document.hidden ? 5000 : 1000;
      timer = window.setTimeout(async () => {
        await refresh();
        schedule();
      }, delay);
    };
    void refresh();
    schedule();

    const onVisibility = () => {
      // 可见性切换时立刻拉一次快照并重新排队，
      // 否则要等上一轮的长计时器走完
      window.clearTimeout(timer);
      void refresh();
      schedule();
    };
    document.addEventListener("visibilitychange", onVisibility);

    void listen("shell://state", () => void refresh()).then((fn) => {
      unlisten = fn;
    });

    // 托盘菜单要求打开某个面板。
    // 面板的开关状态归 React 管，后端只发意图，不直接操作界面。
    void listen<string>("shell://open-panel", (e) => {
      if (e.payload === "diagnostics") setDiagOpen(true);
      else if (e.payload === "settings") setSettingsOpen(true);
    }).then((fn) => {
      unlistenPanel = fn;
    });

    // DSH 版本检查结果。启动后会自动查一次，托盘的「检查 DSH 更新」
    // 和设置面板里的按钮也走同一条事件 —— 三处共用一个展示逻辑。
    void listen<UpdateStatus>("shell://update", (e) => {
      setUpdate(e.payload);
    }).then((fn) => {
      unlistenUpdate = fn;
    });

    // 聊天页面加载完成（Rust on_page_load Finished）：撤掉加载层
    let unlistenPageLoaded: (() => void) | undefined;
    void listen("shell://chat-page-loaded", () => {
      setChatPageReady(true);
    }).then((fn) => {
      unlistenPageLoaded = fn;
    });

    // 壳自身版本检查结果（设置面板手动触发）
    void listen<ShellUpdateStatus>("shell://shell-update", (e) => {
      setShellUpdate(e.payload);
    }).then((fn) => {
      unlistenShellUpdate = fn;
    });

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      unlisten?.();
      unlistenPanel?.();
      unlistenUpdate?.();
      unlistenShellUpdate?.();
      unlistenPageLoaded?.();
    };
  }, [refresh]);

  // ---- 上报聊天视图应占的矩形 --------------------------------------------
  //
  // 用 ResizeObserver 而不是只监听 window.resize：面板展开/收起、
  // 布局微调都会改变这个容器的尺寸，只监听窗口 resize 会漏掉。
  const reportBounds = useCallback(() => {
    const el = hostRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const bounds: Bounds = {
      x: r.left,
      y: r.top,
      width: r.width,
      height: r.height,
    };
    void invoke("chat_set_bounds", { bounds });
  }, []);

  useEffect(() => {
    reportBounds();
    const el = hostRef.current;
    const ro = new ResizeObserver(reportBounds);
    if (el) ro.observe(el);
    window.addEventListener("resize", reportBounds);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", reportBounds);
    };
  }, [reportBounds]);

  // ---- 就绪后把 DSH 页面装进聊天视图 -------------------------------------
  const readyUrl = snap?.readyUrl ?? null;

  useEffect(() => {
    if (!readyUrl) {
      // 后端退回了未就绪（失败或重启中）：把旧页面销毁，
      // 否则会残留一个连着已经死掉的后端的陈旧页面
      if (loadedUrl.current) {
        loadedUrl.current = null;
        void invoke("chat_destroy");
      }
      setChatPageReady(false);
      return;
    }
    if (loadedUrl.current === readyUrl) return;
    loadedUrl.current = readyUrl;
    // 重新导航即视为"页面未就绪"：加载层出现，等 Finished 事件撤掉。
    // 15 秒兜底：万一事件丢失（比如走了极端的降级路径），不至于卡死加载层。
    setChatPageReady(false);
    const fallback = window.setTimeout(() => setChatPageReady(true), 15_000);
    reportBounds();
    void invoke("chat_load", { url: readyUrl }).finally(() => {
      window.clearTimeout(fallback);
    });
    return () => window.clearTimeout(fallback);
  }, [readyUrl, reportBounds]);

  // ---- 打开面板或页面未加载完时隐藏原生视图 -------------------------------
  //
  // 原生子 WebView 永远绘制在 DOM 之上，CSS 的 z-index 对它无效：
  // 抽屉要显示、加载层要显示，都必须先把原生视图藏起来。
  const overlayOpen = diagOpen || settingsOpen;
  useEffect(() => {
    void invoke(overlayOpen || !chatPageReady ? "chat_hide" : "chat_show");
  }, [overlayOpen, chatPageReady]);

  // ---- 操作 --------------------------------------------------------------
  const restart = useCallback(() => {
    void invoke("start_backend", { restart: true }).then(refresh);
  }, [refresh]);

  /** 首次启动（idle 态）：不是"重启"，只是开始 */
  const startFresh = useCallback(() => {
    void invoke("start_backend", { restart: false }).then(refresh);
  }, [refresh]);

  const stop = useCallback(() => {
    void invoke("stop_backend").then(refresh);
  }, [refresh]);

  const reloadChat = useCallback(() => {
    void invoke("chat_reload").catch((e) => setNotice(String(e)));
  }, []);

  /**
   * 接管端口上已有的那个 DSH 实例。
   *
   * 失败时必须让用户看到原因（比如"端口上的服务已经不是 DSH 了"），
   * 否则按钮点下去界面毫无变化，用户只会以为程序卡住了。
   */
  const takeover = useCallback(async () => {
    setNotice(null);
    try {
      await invoke("takeover_foreign_dsh");
    } catch (e) {
      setNotice(typeof e === "string" ? e : String(e));
    } finally {
      await refresh();
    }
  }, [refresh]);

  /**
   * 复用端口上已有的 DSH 实例（不杀进程）。
   *
   * 依赖 WebView2 的持久登录态：DSH 的 cookie 签名密钥跨进程存活，
   * 只要登录态有效，导航到不带 token 的首页即可进入。
   * 代价是没有本代 token，任务完成通知在此模式不可用。
   */
  const reuse = useCallback(async () => {
    setNotice(null);
    try {
      await invoke("reuse_foreign_dsh");
    } catch (e) {
      setNotice(typeof e === "string" ? e : String(e));
    } finally {
      await refresh();
    }
  }, [refresh]);

  /** 失败面板直达：直接换端口并保存（自动触发重启） */
  const changePort = useCallback(
    async (port: number) => {
      if (!snap) return;
      setNotice(null);
      try {
        await invoke("update_settings", { next: { ...snap.settings, port } });
      } catch (e) {
        setNotice(typeof e === "string" ? e : String(e));
      } finally {
        await refresh();
      }
    },
    [snap, refresh],
  );

  /** 失败面板直达：开启 npx 兜底并保存（自动触发重启） */
  const enableNpx = useCallback(async () => {
    if (!snap) return;
    setNotice(null);
    try {
      await invoke("update_settings", {
        next: { ...snap.settings, allowNpx: true },
      });
    } catch (e) {
      setNotice(typeof e === "string" ? e : String(e));
    } finally {
      await refresh();
    }
  }, [snap, refresh]);

  const state = snap?.state;
  const isReady = state?.status === "ready";
  const busy = state?.status === "starting" || state?.status === "healing";

  // ---- 键盘快捷键 ---------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Esc：先关设置，再关诊断（两个抽屉理论上可同时开）
      if (e.key === "Escape") {
        if (settingsOpen) setSettingsOpen(false);
        else if (diagOpen) setDiagOpen(false);
        return;
      }
      // Ctrl+,：打开设置（桌面应用的通行约定）
      if (e.ctrlKey && e.key === ",") {
        e.preventDefault();
        setSettingsOpen(true);
        return;
      }
      // Ctrl+Shift+D：诊断
      if (e.ctrlKey && e.shiftKey && (e.key === "D" || e.key === "d")) {
        e.preventDefault();
        setDiagOpen(true);
        return;
      }
      // F5 / Ctrl+R：重载 DSH 页面（不是刷新控制台——
      // 控制台被刷新会丢运行状态，用户要的几乎总是"页面挂了刷一下"）
      if (isReady && (e.key === "F5" || (e.ctrlKey && (e.key === "r" || e.key === "R")))) {
        e.preventDefault();
        reloadChat();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isReady, reloadChat, settingsOpen, diagOpen]);

  /**
   * 复制升级命令到剪贴板。
   *
   * 刻意**只复制、不自动执行**：各人的 DSH 安装方式不同
   * （全局 npm / pnpm / 项目内 / npx 缓存），对应的升级命令也不同，
   * 猜错了会悄悄改坏 node 环境。这个代价远高于"用户自己粘贴一次"的麻烦。
   */
  const copyCommand = useCallback(async (command: string) => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice("复制失败，请手动选中命令复制");
    }
  }, []);

  const copyUrl = useCallback(async () => {
    if (!readyUrl) return;
    // 复制的是地址本身；带 token 的 URL 等于钥匙，不进剪贴板
    const bare = new URL(readyUrl);
    bare.search = "";
    try {
      await navigator.clipboard.writeText(bare.toString());
      setUrlCopied(true);
      window.setTimeout(() => setUrlCopied(false), 1500);
    } catch {
      setNotice("复制失败");
    }
  }, [readyUrl]);

  return (
    <div className="app">
      {/* 自绘标题栏：data-tauri-drag-region 标注的区域可拖动窗口、
          双击切换最大化；交互控件（按钮/徽章）不拖拽。
          窗口控制按钮集中最右，系统标题栏已被 decorations:false 移除。 */}
      <header className="header" data-tauri-drag-region>
        <span className="brand" data-tauri-drag-region>
          <img className="brand-logo" src={whaleUrl} alt="" draggable={false} />
          DSH
        </span>
        <StatusBadge state={state} />

        {isReady && (
          <button
            className="addr"
            onClick={() => void copyUrl()}
            title="复制本机访问地址（不含凭证；给其它工具接 DSH 时用）"
          >
            <IconCopy />
            {urlCopied ? "已复制" : `127.0.0.1:${snap?.settings.port ?? ""}`}
          </button>
        )}

        <span className="spacer" data-tauri-drag-region />

        {isReady && (
          <>
            <button
              className="ghost tool"
              onClick={reloadChat}
              title="重新加载 DSH 页面（F5 / Ctrl+R）"
            >
              <IconRefresh />
            </button>
            <button
              className="ghost tool"
              onClick={() => void invoke("open_in_browser")}
              title="用系统默认浏览器打开同一个页面"
            >
              <IconExternal />
            </button>
            <span className="header-sep" aria-hidden="true" />
          </>
        )}
        <button
          className="ghost tool"
          onClick={restart}
          disabled={busy}
          title={busy ? "正在启动中…" : "重启后端进程"}
        >
          {busy ? <span className="tool-spin" /> : <IconRestart />}
        </button>
        <button
          className="ghost tool danger"
          onClick={stop}
          disabled={busy || !isReady}
          title="停止本程序托管的 DSH 进程"
        >
          <IconStop />
        </button>

        <span className="header-sep" aria-hidden="true" />

        <button
          className="ghost labeled"
          onClick={() => setDiagOpen(true)}
          title="诊断信息（Ctrl+Shift+D）"
        >
          <IconDiagnostics />
          诊断
        </button>
        <button
          className="ghost labeled"
          onClick={() => setSettingsOpen(true)}
          title="设置（Ctrl+,）"
        >
          <IconSettings />
          设置
        </button>

        <WindowControls />
      </header>

      {/* 横幅放在 header 与 main **之间**，而不是 main 内部——
          聊天页就绪后原生子 WebView 会盖满 main（原生控件永远绘制在
          DOM 之上），横幅放里面就永远看不见。这是 bug 修复，不是布局偏好。 */}
      {(notice ||
        update?.status === "available" ||
        shellUpdate?.status === "available") && (
        <div className="notices">
          {notice && (
            <div className="notice" role="alert">
              <span>{notice}</span>
              <span className="spacer" />
              <button className="ghost" onClick={() => setNotice(null)}>
                知道了
              </button>
            </div>
          )}

          {update?.status === "available" && (
            <div className="notice info" role="status">
              <span>
                DSH 有新版本：v{update.current} → <strong>v{update.latest}</strong>
              </span>
              <span className="spacer" />
              <button
                className="ghost"
                onClick={() => void copyCommand(update.command)}
                title="复制升级命令，在终端里自行执行"
              >
                {copied ? "已复制" : "复制升级命令"}
              </button>
              <button className="ghost" onClick={() => setUpdate(null)}>
                忽略
              </button>
            </div>
          )}

          {shellUpdate?.status === "available" && (
            <div className="notice info" role="status">
              <span>
                DSH Shell 有新版本：v{shellUpdate.current} →{" "}
                <strong>v{shellUpdate.latest}</strong>
              </span>
              <span className="spacer" />
              <button
                className="ghost"
                onClick={() => void invoke("open_shell_releases")}
                title="到 Releases 页手动下载新版本"
              >
                前往下载
              </button>
              <button className="ghost" onClick={() => setShellUpdate(null)}>
                忽略
              </button>
            </div>
          )}
        </div>
      )}

      <div className="main">
        {/* 原生子 WebView 覆盖在这块区域上；这里只负责提供尺寸 */}
        <div className="chat-host" ref={hostRef} />

        {/* 页面加载层：原生 WebView 已被 chat_hide 隐藏，这里才看得见。
            出现时机 = 每次导航 DSH 页面；撤掉时机 = Rust 的
            on_page_load Finished 事件（或 15 秒兜底）。 */}
        {isReady && readyUrl && !chatPageReady && (
          <div className="chat-loading">
            <span className="chat-loading-spin" aria-hidden="true" />
            <span>正在加载 DSH 页面…</span>
            <span className="chat-loading-hint">
              首次加载可能较慢；若长时间停留在此，可点「诊断」查看后端输出
            </span>
          </div>
        )}

        {!isReady && (
          <div className="overlay">
            {state?.status === "starting" && (
              <PhasePanel phase={state.phase} method={state.method} />
            )}
            {state?.status === "healing" && (
              <HealingPanel
                attempt={state.attempt}
                maxAttempts={state.maxAttempts}
                lastError={state.lastError}
              />
            )}
            {state?.status === "failed" && (
              <FailurePanel
                reason={state.reason}
                onRetry={restart}
                onDiagnostics={() => setDiagOpen(true)}
                onSettings={() => setSettingsOpen(true)}
                onTakeover={takeover}
                onReuse={reuse}
                onChangePort={changePort}
                onEnableNpx={enableNpx}
              />
            )}
            {(!state || state.status === "idle") && (
              <div className="panel">
                <h2>{snap ? "尚未启动" : "正在初始化…"}</h2>
                <p className="lead">
                  {snap
                    ? "点下面的按钮启动 DSH 服务，过程无需人工干预。"
                    : "正在读取本程序的后端状态。"}
                </p>
                {snap && (
                  <div className="actions">
                    <button className="primary" onClick={startFresh}>
                      启动 DSH
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {diagOpen && snap && (
          <DiagnosticsPanel
            snapshot={snap}
            onClose={() => setDiagOpen(false)}
            onRetry={restart}
            onSettings={() => setSettingsOpen(true)}
            onTakeover={takeover}
            onReuse={reuse}
            onChangePort={changePort}
            onEnableNpx={enableNpx}
          />
        )}
        {settingsOpen && snap && (
          <SettingsPanel
            settings={snap.settings}
            update={update}
            shellUpdate={shellUpdate}
            version={snap.version}
            dataDir={snap.dataDir}
            onCheckUpdate={() => void invoke("check_dsh_update")}
            onCheckShellUpdate={() => void invoke("check_shell_update")}
            onClose={() => setSettingsOpen(false)}
            onSaved={() => void refresh()}
          />
        )}
      </div>
    </div>
  );
}

/** 顶栏状态徽章：把状态机的 5 个状态映射成一眼可懂的标签 */
function StatusBadge({ state }: { state: BackendState | undefined }) {
  if (!state) {
    return (
      <span className="badge idle">
        <span className="dot" />
        连接中
      </span>
    );
  }
  switch (state.status) {
    case "idle":
      return (
        <span className="badge idle">
          <span className="dot" />
          未启动
        </span>
      );
    case "starting":
      return (
        <span className="badge warn">
          <span className="dot" />
          启动中
        </span>
      );
    case "ready":
      // 复用外部实例模式必须让用户看得见：此模式下任务完成通知不可用、
      // 登录态过期会 401，两者都与"托管"体验不同
      return (
        <span
          className={state.owned ? "badge ok" : "badge warn"}
          title={
            state.owned
              ? "后端由本程序托管"
              : "正在复用你自己启动的 DSH 实例：任务完成通知不可用；登录态过期时用「重启后端」接管"
          }
        >
          <span className="dot" />
          {state.owned ? "已就绪" : "已就绪 · 复用实例"}
        </span>
      );
    case "healing":
      return (
        <span className="badge warn">
          <span className="dot" />
          自动恢复中 {state.attempt}/{state.maxAttempts}
        </span>
      );
    case "failed":
      return (
        <span className="badge err">
          <span className="dot" />
          启动失败
        </span>
      );
  }
}
