// TASK 10.16-A3 — OS-independent canonical SHA-256 for canon provenance.
// Formula (documented in reports/project-design/78-...md §2): sha256 of the file's UTF-8
// content AFTER (1) stripping an optional UTF-8 BOM (EF BB BF) at offset 0, and
// (2) normalising CRLF -> LF (and lone CR -> LF). This equals the git blob content when
// git stores LF (core.autocrlf=true Windows working trees carry CRLF), so the hash is
// identical on Windows/Linux checkouts and across git blob vs working-tree bytes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const ROOT = path.resolve(import.meta.dirname, '../../../..');

export function canonText(raw) {
  let s = raw;
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  s = s.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return s;
}

export function canonShaText(raw) {
  const h = crypto.createHash('sha256');
  h.update(Buffer.from(canonText(raw), 'utf8'));
  return h.digest('hex');
}

export function canonShaFile(rel) {
  const raw = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  return canonShaText(raw);
}

export function canonSize(rel) {
  const raw = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  return Buffer.byteLength(canonText(raw), 'utf8');
}

export function canonSha16(rel) { return canonShaFile(rel).slice(0, 16); }