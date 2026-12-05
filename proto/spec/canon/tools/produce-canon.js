// TASK 10.16-A2 — TS-visible wrapper re-exporting the ESM producer (node ESM .mjs stays the real CLI entry).
import { produce } from './produce-canon.mjs';
export { produce };