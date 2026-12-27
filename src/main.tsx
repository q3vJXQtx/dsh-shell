import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import ErrorBoundary from "./ErrorBoundary";
import "./styles/app.css";

const root = document.getElementById("root");
if (!root) {
  // 这种情况只可能是 index.html 被改坏了，直接抛出让问题显式化，
  // 而不是静默白屏
  throw new Error("找不到 #root 挂载点");
}

// 移除 index.html 里的启动占位（它只负责 JS 加载完成前的观感，
// 暗色模式下避免白闪）
document.getElementById("boot")?.remove();

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    {/* 外层包错误边界：任一组件渲染抛错也不能让诊断入口跟着消失 */}
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
