import { useState } from "react";

import { failureView, type FailureReason } from "../types";

/**
 * 失败引导面板。
 *
 * 参考项目的做法是把一坨多行技术文本塞进灰色 `<div>`，
 * 用户看得到却看不懂、也无从下手。这里把结构化的失败原因
 * 翻译成「发生了什么 + 你可以做什么」，操作建议按顺序排列。
 *
 * # 关于「接管并启动」为什么要二次确认
 *
 * 那是个**破坏性操作**：会杀掉端口上另一个 DSH 进程（连同它的子进程）。
 * 它可能是用户正在用的会话，所以不能一次点击就执行。
 * 这里用组件内的两步确认、而不是 `window.confirm()`——
 * 原生对话框在部分 WebView 环境下会被静默忽略，
 * 那会导致"点了没反应"，比没有确认更糟。
 *
 * # 直达修复
 *
 * 两类最常见失败各带一个一键修复入口（此前都要绕道设置面板改完再回来重试）：
 * - `portOccupied` → 面板内直接填新端口、保存并自动重启；
 * - `dshNotFound` → 一键开启 npx 兜底并自动重启。
 */
export default function FailurePanel({
  reason,
  onRetry,
  onDiagnostics,
  onSettings,
  onTakeover,
  onReuse,
  onChangePort,
  onEnableNpx,
  compact = false,
}: {
  reason: FailureReason;
  onRetry: () => void;
  onDiagnostics: () => void;
  onSettings: () => void;
  /** 仅「端口上已有别的 DSH」时需要；返回的 Promise 便于展示进行中状态 */
  onTakeover?: () => Promise<void>;
  /** 仅「端口上已有别的 DSH」时需要：不动对方进程，借持久登录态直接进入 */
  onReuse?: () => Promise<void>;
  /** 仅「端口被占用」时需要：换端口并保存（后端自动重启） */
  onChangePort?: (port: number) => Promise<void>;
  /** 仅「没找到 DSH」时需要：开启 npx 兜底并保存（后端自动重启） */
  onEnableNpx?: () => Promise<void>;
  /** 诊断面板内嵌时的紧凑模式：不加「打开诊断」按钮（自己就在诊断里） */
  compact?: boolean;
}) {
  const view = failureView(reason);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  /** 直达修复的本地状态 */
  const [newPort, setNewPort] = useState<string>("");
  const [directMsg, setDirectMsg] = useState<string | null>(null);

  const canTakeover = reason.kind === "foreignDshRunning" && !!onTakeover;
  const canReuse = reason.kind === "foreignDshRunning" && !!onReuse;
  const canChangePort = reason.kind === "portOccupied" && !!onChangePort;
  const canEnableNpx = reason.kind === "dshNotFound" && !!onEnableNpx;

  const doTakeover = async () => {
    if (!onTakeover) return;
    setBusy(true);
    try {
      await onTakeover();
    } finally {
      // 无论成败都复位：失败时面板会换成新的状态，
      // 若被再次渲染出来，按钮必须是可点的
      setBusy(false);
      setConfirming(false);
    }
  };

  const doReuse = async () => {
    if (!onReuse) return;
    setBusy(true);
    try {
      await onReuse();
    } finally {
      setBusy(false);
    }
  };

  const doChangePort = async () => {
    if (!onChangePort) return;
    const port = Number(newPort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      setDirectMsg("请填 1~65535 之间的端口");
      return;
    }
    setBusy(true);
    setDirectMsg(null);
    try {
      await onChangePort(port);
    } finally {
      setBusy(false);
    }
  };

  const doEnableNpx = async () => {
    if (!onEnableNpx) return;
    setBusy(true);
    setDirectMsg(null);
    try {
      await onEnableNpx();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <div className="failure">
        <h2>{view.title}</h2>
        <p className="detail">{view.detail}</p>

        {reason.kind === "dshNotFound" && reason.searched.length > 0 && (
          <ul>
            {reason.searched
              .flatMap((s) => s.split("\n"))
              .filter((s) => s.trim())
              .map((s, i) => (
                <li key={i}>{s}</li>
              ))}
          </ul>
        )}

        {reason.kind === "crashLoop" && reason.tail.trim() && (
          <p className="detail">{reason.tail.trim().split("\n").slice(-8).join("\n")}</p>
        )}
      </div>

      <h2>可以这样处理</h2>
      <ul>
        {view.actions.map((a, i) => (
          <li key={i}>{a}</li>
        ))}
      </ul>

      {/* 直达修复区：最常见失败不必绕道设置面板 */}
      {canChangePort && (
        <div className="direct-fix">
          <input
            type="number"
            min={1}
            max={65535}
            placeholder="新端口（如 3081）"
            value={newPort}
            onChange={(e) => setNewPort(e.target.value)}
            style={{ maxWidth: 160 }}
          />
          <button className="primary" onClick={() => void doChangePort()} disabled={busy}>
            {busy ? "正在换端口…" : "换端口并重试"}
          </button>
        </div>
      )}
      {canEnableNpx && (
        <div className="direct-fix">
          <button className="primary" onClick={() => void doEnableNpx()} disabled={busy}>
            {busy ? "正在开启…" : "开启 npx 兜底并重试"}
          </button>
          <span className="confirm-hint">
            本机没有任何 dsh 安装时，用 npx 临时下载运行（首次较慢）
          </span>
        </div>
      )}
      {directMsg && <div className="note">{directMsg}</div>}

      <div className="actions">
        {/* 复用是非破坏性操作，无需二次确认，排在接管之前作为首选 */}
        {canReuse && (
          <button className="primary" onClick={() => void doReuse()} disabled={busy}>
            {busy ? "正在进入…" : "复用实例（不重启）"}
          </button>
        )}

        {canTakeover && !confirming && (
          <button onClick={() => setConfirming(true)} disabled={busy}>
            接管并启动
          </button>
        )}

        {canTakeover && confirming && (
          <>
            <span className="confirm-hint">
              会终止 PID {reason.kind === "foreignDshRunning" && reason.pid ? reason.pid : "未知"} 的进程，
              确认吗？
            </span>
            <button className="primary danger" onClick={() => void doTakeover()} disabled={busy}>
              {busy ? "正在接管…" : "确认接管"}
            </button>
            <button onClick={() => setConfirming(false)} disabled={busy}>
              取消
            </button>
          </>
        )}

        {!confirming && (
          <>
            <button className={canTakeover || canChangePort || canEnableNpx ? undefined : "primary"} onClick={onRetry}>
              重试
            </button>
            {!compact && <button onClick={onDiagnostics}>打开诊断</button>}
            <button onClick={onSettings}>打开设置</button>
          </>
        )}
      </div>
    </div>
  );
}
