/**
 * 内联 SVG 图标集（stroke: currentColor，继承文字色，无需图标资源文件）。
 *
 * 只收录顶栏实际用到的 9 个：统一 16×16 viewBox、1.6 线宽、圆角端点，
 * 视觉密度与 12px 中文文字对齐。新增图标请沿用同一套参数。
 */

const base = {
  width: 14,
  height: 14,
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

/** 刷新：环形箭头 */
export function IconRefresh() {
  return (
    <svg {...base}>
      <path d="M13.3 8a5.3 5.3 0 1 1-1.56-3.75" />
      <path d="M13.4 1.9v2.6h-2.6" />
    </svg>
  );
}

/** 外链（用浏览器打开）：方框 + 右上箭头 */
export function IconExternal() {
  return (
    <svg {...base}>
      <path d="M6.5 3.5H3.2A1.2 1.2 0 0 0 2 4.7v8.1A1.2 1.2 0 0 0 3.2 14h8.1a1.2 1.2 0 0 0 1.2-1.2V9.5" />
      <path d="M9.5 2H14v4.5" />
      <path d="M14 2 8.5 7.5" />
    </svg>
  );
}

/** 重启：双箭头循环 */
export function IconRestart() {
  return (
    <svg {...base}>
      <path d="M2.7 8a5.3 5.3 0 0 1 9-3.8" />
      <path d="M11.9 1.7v2.7H9.2" />
      <path d="M13.3 8a5.3 5.3 0 0 1-9 3.8" />
      <path d="M4.1 14.3v-2.7h2.7" />
    </svg>
  );
}

/** 停止：实心方块 */
export function IconStop() {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" aria-hidden>
      <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor" />
    </svg>
  );
}

/** 诊断：听诊式波形 */
export function IconDiagnostics() {
  return (
    <svg {...base}>
      <path d="M1.5 8.5h2.6l1.6-4.2 2.4 7.4 1.8-5 1 1.8h3.6" />
    </svg>
  );
}

/** 设置：齿轮 */
export function IconSettings() {
  return (
    <svg {...base}>
      <circle cx="8" cy="8" r="2.1" />
      <path d="M8 1.8v1.9M8 12.3v1.9M13 5.3l-1.7 1M4.7 9.7l-1.7 1M13 10.7l-1.7-1M4.7 6.3l-1.7-1M2.6 8h1.9M11.5 8h1.9" />
    </svg>
  );
}

/** 最小化：横线 */
export function IconMinimize() {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" aria-hidden>
      <path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

/** 最大化：方框（窗口非最大化时） */
export function IconMaximize() {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" aria-hidden>
      <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.3" fill="none" />
    </svg>
  );
}

/** 还原：双框（窗口最大化时） */
export function IconRestore() {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" aria-hidden>
      <rect x="5.5" y="5.5" width="7" height="7" rx="1.2" stroke="currentColor" strokeWidth="1.3" fill="none" />
      <path d="M3.2 10.2h-.4A1.3 1.3 0 0 1 1.5 8.9V4.2a1.3 1.3 0 0 1 1.3-1.3h4.7a1.3 1.3 0 0 1 1.3 1.3v.4" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** 关闭：× */
export function IconClose() {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" aria-hidden>
      <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

/** 复制：双纸片 */
export function IconCopy() {
  return (
    <svg {...base}>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.2" />
      <path d="M3.5 10.5h-.7A1.3 1.3 0 0 1 1.5 9.2V3.8a1.3 1.3 0 0 1 1.3-1.3h5.4a1.3 1.3 0 0 1 1.3 1.3v.7" />
    </svg>
  );
}

/* ---------- 设置导航图标（统一 16 viewBox 线性风格） ---------- */

/** 启动：电源符号 */
export function IconPower() {
  return (
    <svg {...base}>
      <path d="M8 2v5" />
      <path d="M4.6 4.2a5 5 0 1 0 6.8 0" />
    </svg>
  );
}

/** 行为：调节滑杆 */
export function IconSliders() {
  return (
    <svg {...base}>
      <path d="M2 4.5h12M2 8h12M2 11.5h12" />
      <circle cx="5.5" cy="4.5" r="1.6" fill="var(--bg-subtle, #fff)" />
      <circle cx="10.5" cy="8" r="1.6" fill="var(--bg-subtle, #fff)" />
      <circle cx="6.5" cy="11.5" r="1.6" fill="var(--bg-subtle, #fff)" />
    </svg>
  );
}

/** 网络：地球 */
export function IconGlobe() {
  return (
    <svg {...base}>
      <circle cx="8" cy="8" r="6" />
      <path d="M2 8h12M8 2c1.8 1.7 2.7 3.7 2.7 6S9.8 12.3 8 14c-1.8-1.7-2.7-3.7-2.7-6S6.2 3.7 8 2Z" />
    </svg>
  );
}

/** 数据：数据库圆柱 */
export function IconDatabase() {
  return (
    <svg {...base}>
      <ellipse cx="8" cy="3.8" rx="5.5" ry="2.1" />
      <path d="M2.5 3.8v8.4c0 1.16 2.46 2.1 5.5 2.1s5.5-.94 5.5-2.1V3.8" />
      <path d="M2.5 8c0 1.16 2.46 2.1 5.5 2.1s5.5-.94 5.5-2.1" />
    </svg>
  );
}

/** 关于：圆 + i */
export function IconInfo() {
  return (
    <svg {...base}>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 7.2v3.6" />
      <circle cx="8" cy="5" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** 打开文件/文件夹 */
export function IconFolderOpen() {
  return (
    <svg {...base}>
      <path d="M1.8 12.5V3.4c0-.5.4-.9.9-.9h3.6l1.5 1.8h5.4c.5 0 .9.4.9.9v1.3" />
      <path d="M1.8 12.5l1.9-4.6c.15-.36.5-.6.9-.6h9c.66 0 1.13.63.95 1.26l-1.06 3.94H1.8Z" />
    </svg>
  );
}

/** 日志文档 */
export function IconFileText() {
  return (
    <svg {...base}>
      <path d="M9.5 1.8H4.3c-.5 0-.9.4-.9.9v10.6c0 .5.4.9.9.9h7.4c.5 0 .9-.4.9-.9V4.9l-3.1-3.1Z" />
      <path d="M9.3 1.9v3.2h3.2M5.7 8.2h4.6M5.7 10.6h4.6" />
    </svg>
  );
}

/** 网络连通性测试：信号点 */
export function IconSignal() {
  return (
    <svg {...base}>
      <path d="M2 10.5a8.5 8.5 0 0 1 12 0" opacity="0.9" />
      <path d="M4.5 12.7a5 5 0 0 1 7 0" />
      <circle cx="8" cy="14" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}
