// TASK 10.16-A2: ambient module declaration for the canon ESM producer (node ESM .mjs, no .d.ts shipped).
declare module '../spec/canon/tools/produce-canon.mjs' {
  export function produce(): void;
}