// TS-visible shim re-exporting the ESM canonical-sha helper (node ESM .mjs has no .d.ts).
import { canonShaFile, canonShaText, canonSize, canonSha16 } from './_canon-sha.mjs';
export { canonShaFile, canonShaText, canonSize, canonSha16 };