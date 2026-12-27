import { useEffect, useMemo, useRef, useState } from "react";
import type { Snapshot } from "../types";
import { invoke } from "@tauri-apps/api/core";

import { PHASE_LABEL, failureView, type LogEntry } from "../types";
import FailurePanel from "./FailurePanel";

/** 诊断面板的三个 tab */
type DiagTab = "overview" | "logs" | "backend";
const TABS: { key: DiagTab; label: string }[] = [
  { key: "overview", label: "概览" },
  { key: "logs", label: "日志" },
  { key: "backend", label: "后端输出" },
];

type LevelFilter = "all" | "info" | "warn" | "error";

/**
 * 诊断面板 —— 概览 / 日志 / 后端输出 三个 tab。
 *
 * # 为什么它必须"永不消失"
 *
 * 参考项目把主 WebView 直接导航到 DSH 页面，一旦导航 React 应用就被卸载，
 * 诊断/日志/重试入口全部消失——用户在最需要它们的时候（白屏、404）一个都点不到。
 * 本项目里 React 所在的 WebView 从不导航，所以这个面板**任何状态下都打得开**。
 *
 * # 为什么 tab 化
 *
 * 日志与后端输出都是"往下翻"的长内容，和状态概览混在一张长页里互相挤；
 * tab 化后各占各的空间，日志区也终于有稳定的可视高度。
 */
export default function DiagnosticsPanel({
  snapshot,
  onClose,
  onRetry,
  onSettings,
  onTakeover,
  onReuse,
  onChangePort,
  onEnableNpx,
}: {
  snapshot: Snapshot;
  onClose: () => void;
  onRetry: () => void;
  onSettings: () => void;
  onTakeover: () => Promise<void>;
  onReuse: () => Promise<void>;
  onChangePort: (port: number) => Promise<void>;
  onEnableNpx: () => Promise<void>;
}) {
  const [tab, setTab] = useState<DiagTab>("overview");
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // 失败态时默认直接落在概览（那里有内嵌的操作卡片），其余场景记不住更好
  const logEndRef = useRef<HTMLDivElement>(null);
  const logsRef = useRef<HTMLDivElement>(null);
  const [followTail, setFollowTail] = useState(true);
  const [level, setLevel] = useState<LevelFilter>("all");
  const [keyword, setKeyword] = useState("");
  const [backendLog, setBackendLog] = useState<string[]>([]);

  // 新日志进来时才吸底：用户上翻查旧日志时不该被反复拽回底部
  useEffect(() => {
    if (tab === "logs" && followTail) {
      logEndRef.current?.scrollIntoView({ block: "end" });
    }
  }, [snapshot.logs.length, followTail, tab]);

  // 后端输出：tab 停在后端输出页时才拉取（1s 一次；数据在后端环形缓冲里）
  useEffect(() => {
    if (tab !== "backend") return;
    let timer: number;
    const tick = async () => {
      try {
        setBackendLog(await invoke<string[]>("get_backend_log"));
      } catch {
        // 命令极早期可能未注册，忽略
      }
      timer = window.setTimeout(tick, 1000);
    };
    void tick();
    return () => window.clearTimeout(timer);
  }, [tab]);

  const onLogsScroll = () => {
    const el = logsRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    setFollowTail(atBottom);
  };

  // 级别过滤 + 关键词搜索（对用户文本与技术细节都搜）
  const visibleLogs: LogEntry[] = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return snapshot.logs.filter((l) => {
      if (level !== "all" && l.level !== level) return false;
      if (
        kw &&
        !l.userText.toLowerCase().includes(kw) &&
        !l.detail.toLowerCase().includes(kw)
      )
        return false;
      return true;
    });
  }, [snapshot.logs, level, keyword]);

  async function handleSave() {
    try {
      const path = await invoke<string>("save_diagnostics");
      setSavedPath(path);
    } catch (e) {
      setSavedPath(`保存失败：${String(e)}`);
    }
  }

  async function handleCopy() {
    try {
      const text = await invoke<string>("export_diagnostics");
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const { state } = snapshot;

  return (
    <div className="drawer" role="dialog" aria-modal="true" aria-label="诊断信息">
      <div className="drawer-head">
        <span className="title">诊断信息</span>
        <span className="spacer" style={{ flex: 1 }} />
        <button onClick={handleCopy}>{copied ? "已复制" : "复制报告"}</button>
        <button onClick={handleSave}>导出到文件</button>
        <button className="ghost" onClick={onClose}>
          关闭
        </button>
      </div>

      <div className="drawer-body">
        <div className="diag-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              className={`diag-tab ${tab === t.key ? "on" : ""}`}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "overview" && (
          <>
            <dl className="kv">
              <dt>壳版本</dt>
              <dd>{snapshot.version}</dd>

              <dt>后端状态</dt>
              <dd>{describeState(state)}</dd>

              <dt>监听端口</dt>
              <dd>{snapshot.settings.port}</dd>

              <dt>数据目录</dt>
              <dd>{snapshot.dataDir}</dd>

              <dt>启动方式</dt>
              <dd>
                {state.status === "starting" && state.method
                  ? state.method
                  : state.status === "ready"
                    ? state.owned
                      ? "本程序托管"
                      : "复用外部实例（无凭证，通知不可用）"
                    : "（未确定）"}
              </dd>

              <dt>访问凭证</dt>
              <dd>{snapshot.readyUrl ? "已取得（日志中已打码）" : "未取得"}</dd>
            </dl>

            {savedPath && (
              <div className="note">
                诊断报告已保存到：{savedPath}
                <div style={{ marginTop: 8 }}>
                  <button
                    onClick={() => void invoke("reveal_data_dir")}
                    className="ghost"
                  >
                    打开所在文件夹
                  </button>
                </div>
              </div>
            )}

            {/* 失败态时内嵌同一张失败卡片：从失败面板点进来不该丢失
                失败上下文与操作入口（此前这里只剩一行英文枚举） */}
            {state.status === "failed" && (
              <div style={{ marginBottom: 16 }}>
                <FailurePanel
                  reason={state.reason}
                  onRetry={onRetry}
                  onDiagnostics={() => {}}
                  onSettings={onSettings}
                  onTakeover={onTakeover}
                  onReuse={onReuse}
                  onChangePort={onChangePort}
                  onEnableNpx={onEnableNpx}
                  compact
                />
              </div>
            )}
          </>
        )}

        {tab === "logs" && (
          <>
            <div className="log-toolbar">
              <div className="seg" role="group" aria-label="日志级别">
                {(
                  [
                    { value: "all", label: "全部" },
                    { value: "info", label: "信息" },
                    { value: "warn", label: "警告" },
                    { value: "error", label: "错误" },
                  ] as { value: LevelFilter; label: string }[]
                ).map((o) => (
                  <button
                    key={o.value}
                    className={level === o.value ? "on" : ""}
                    onClick={() => setLevel(o.value)}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                placeholder="搜索日志…"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
              <span className="count">
                {visibleLogs.length}/{snapshot.logs.length} 条
              </span>
            </div>

            <div className="logs fixed-height" ref={logsRef} onScroll={onLogsScroll}>
              {visibleLogs.length === 0 && (
                <div className="empty">
                  {snapshot.logs.length === 0 ? "暂无日志" : "没有匹配的日志"}
                </div>
              )}
              {visibleLogs.map((l, i) => {
                const prev = i > 0 ? visibleLogs[i - 1] : undefined;
                const dayChanged = prev && l.at.slice(0, 10) !== prev.at.slice(0, 10);
                return (
                  <div key={snapshot.logs.indexOf(l)}>
                    {dayChanged && (
                      <div className="log-day">—— {l.at.slice(0, 10)} ——</div>
                    )}
                    <div className={`log-row ${l.level}`} title={l.at}>
                      <span className="at">{l.at.slice(11)}</span>
                      <span className="lvl">{l.level.toUpperCase()}</span>
                      <span className="txt">
                        {l.userText}
                        {l.detail && <span className="det">{l.detail}</span>}
                      </span>
                    </div>
                  </div>
                );
              })}
              <div ref={logEndRef} />
            </div>
            {!followTail && (
              <div style={{ marginTop: 6 }}>
                <button
                  className="ghost"
                  onClick={() => {
                    setFollowTail(true);
                    logEndRef.current?.scrollIntoView({ block: "end" });
                  }}
                >
                  回到最新 ↓
                </button>
              </div>
            )}
          </>
        )}

        {tab === "backend" && (
          <>
            <div className="logs backend">
              {backendLog.length === 0 && (
                <div className="empty">
                  暂无输出（后端未启动或尚未打印内容）
                </div>
              )}
              {backendLog.map((line, i) => (
                <div key={i} className="backend-line">
                  {line}
                </div>
              ))}
            </div>
            <p className="empty" style={{ padding: "6px 2px" }}>
              DSH 子进程 stdout/stderr 的最后 60 行（实时）——
              排查启动失败时最直接的证据。
            </p>
          </>
        )}
      </div>
    </div>
  );
}

/** 把状态机状态压成一行可读文本（用户可读的中文，不甩英文枚举） */
function describeState(s: Snapshot["state"]): string {
  switch (s.status) {
    case "idle":
      return "空闲（尚未启动）";
    case "starting":
      return `启动中（${PHASE_LABEL[s.phase]}）`;
    case "ready":
      return `已就绪${s.pid ? `，PID ${s.pid}` : ""}${
        s.owned ? "" : "，复用外部实例"
      }`;
    case "healing":
      return `自愈中（第 ${s.attempt}/${s.maxAttempts} 次）`;
    case "failed":
      return `失败（${failureView(s.reason).title}）`;
  }
}
