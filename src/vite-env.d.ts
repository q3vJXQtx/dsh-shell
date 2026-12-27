/// Vite 静态资源导入的类型声明（如 `import whale from "./assets/whale.png"`）。
/// 没有它，tsc 对图片导入会报"找不到模块"。
declare module "*.png" {
  const src: string;
  export default src;
}

declare module "*.svg" {
  const src: string;
  export default src;
}
