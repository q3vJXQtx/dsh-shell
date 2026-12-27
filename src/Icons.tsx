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
