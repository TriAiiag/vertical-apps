declare interface ImportMeta {
  env: Record<string, string>;
}
declare module '*.css' {
  const content: Record<string, string>;
  export default content;
}
