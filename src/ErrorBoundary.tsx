import { Component, type ErrorInfo, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";

/**
 * 全局错误边界。
 *
 * # 为什么必须有它
 *
 * 此前任一组件渲染抛错会让**整个控制台白屏**——而诊断入口恰好在
 * 控制台里。项目的设计哲学是"诊断入口永不消失"（见 DiagnosticsPanel
 * 的文档），错误边界就是这条哲学在 React 侧的最后一道闸：
 * 兜不住渲染错误，这条哲学就只是口号。
 *
 * # 为什么不用 window.alert 报告保存路径
 *
 * 原生对话框在部分 WebView 环境下会被静默忽略（见 FailurePanel
 * 的同类教训）。这里用面板内的状态行展示结果。
 */
interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
  savedPath: string | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, savedPath: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // 控制台留一份给开发者；用户侧的出口是下面的导出按钮
    console.error("控制台渲染出错", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        style={{
          height: "100%",
          display: "grid",
          placeItems: "center",
          padding: 32,
        }}
      >
        <div style={{ maxWidth: 520 }}>
          <h2 style={{ fontSize: 15, marginBottom: 8 }}>界面渲染出错</h2>
          <p
            style={{
              fontFamily: "ui-monospace, monospace",
              fontSize: 12,
              color: "var(--text-dim, #666)",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              userSelect: "text",
              maxHeight: 200,
              overflow: "auto",
              border: "1px solid var(--border, #ccc)",
              borderRadius: 8,
              padding: 12,
            }}
          >
            {String(this.state.error?.message ?? this.state.error)}
          </p>
          {this.state.savedPath && (
            <p style={{ fontSize: 12, userSelect: "text", marginTop: 8 }}>
              诊断报告已保存到：{this.state.savedPath}
            </p>
          )}
          <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
            <button onClick={() => void this.exportDiagnostics()}>
              导出诊断
            </button>
            <button onClick={() => window.location.reload()}>重载页面</button>
          </div>
        </div>
      </div>
    );
  }

  private async exportDiagnostics() {
    try {
      const path = await invoke<string>("save_diagnostics");
      this.setState({ savedPath: path });
    } catch (e) {
      this.setState({ savedPath: `保存失败：${String(e)}` });
    }
  }
}
