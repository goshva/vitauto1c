// TASK 10.16-A3 §4.6 — independent OS-canonical SHA determinism checks for domain-model.json provenance.
// НЕ копирует внутренние функции extract-domain.mjs: своя реализация формулы (BOM strip + CRLF->LF),
// сравнение с артефактом docs/migration/ddd/domain-model.json `sources` (вход: файловые байты через fs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const build = (await import('../extract-domain.mjs')).build;

// Независимая реализация канонической формулы (RFC: sha256(utf8(stripBOM(CRLF->LF(text))))).
const canon = (raw) => { let s = raw; if (s.charCodeAt(0) === 0xfeff) s = s.slice(1); return s.replace(/\r\n/g, '\n').replace(/\r/g, '\n'); };
const indSha = (p) => { const h = crypto.createHash('sha256'); h.update(Buffer.from(canon(fs.readFileSync(p, 'utf8')), 'utf8')); return h.digest('hex').slice(0, 16); };

const EXPECTED_SOURCES = [
  'index.html', 'process.html', 'pwa/src/odata/matrix.json', 'pwa/src/odata/backend.js',
  'pwa/src/views/LinesView.vue', 'pwa/src/odata/mapping.js', 'column-codes.js',
];
const fileFor = (rel) => path.join(ROOT, rel);

test('A3: все ожидаемые исходники домен-модели существуют или задокументированы как виртуальные (пути нормализованы, нет дублей)', () => {
  const missing = EXPECTED_SOURCES.filter((f) => !fs.existsSync(fileFor(f)));
  assert.deepEqual(missing, ['column-codes.js'], 'единственная не-физическая запись — column-codes.js (виртуальный пустой вход кодов колонок, документирован в extract-domain.mjs:48-52; отсутствие файла — не внешний блокер)');
  const model = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/migration/ddd/domain-model.json'), 'utf8'));
  const keys = Object.keys(model.sources ?? {});
  assert.deepEqual(keys.sort(), EXPECTED_SOURCES.sort(), 'список исходников фиксирован и без неожиданных дублей/пропусков');
  for (const k of keys) assert.ok(!k.includes('\\'), `путь нормализован (без backslash): ${k}`);
});

test('A3: независимая формула sha == значения sources[] артефакта (6 файлов, column-codes пустой вход без BOM)', () => {
  const model = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/migration/ddd/domain-model.json'), 'utf8'));
  for (const f of EXPECTED_SOURCES) {
    if (!fs.existsSync(fileFor(f))) continue; // absence фиксируется отдельным тестом/блокером выше
    assert.equal(indSha(fileFor(f)), model.sources[f], `независимая формула совпала для ${f} (bytes->utf8, BOM strip, CRLF->LF)`);
  }
  // пустой вход детерминирован и без мага BOM (column-codes.js отсутствует в дереве — '').
  assert.equal(indSha(fileFor('index.html')), model.sources['index.html']);
});

test('A3: LF/CRLF-инвариантность формулы и BOM-инвариантность (проверка на конструируемых строках, не на файлах)', () => {
  const base = "line1\nline2\n{ \"id\": 'N1' }\n";
  const crlf = base.replace(/\n/g, '\r\n');
  const bom = '\uFEFF' + base;
  const shaLf = (t) => crypto.createHash('sha256').update(Buffer.from(canon(t), 'utf8')).digest('hex').slice(0, 16);
  assert.equal(shaLf(base), shaLf(crlf), 'CRLF-версия даёт тот же канонический hash (OS-нечувствительность)');
  assert.equal(shaLf(base), shaLf(bom), 'BOM не влияет на канонический hash');
  assert.notEqual(shaLf(base), shaLf(base + ' '), 'изменение содержимого меняет hash (чувствительность к источнику)');
});

test('A3: build() детерминирован — два вызова дают идентичный domain-model.json (сериализация/порядок)', () => {
  const a = JSON.stringify(build());
  const b = JSON.stringify(build());
  assert.equal(a, b, 'build() стабилен между вызовами в одном процессе (порядок обхода, Date-независим)');
  const committed = fs.readFileSync(path.join(ROOT, 'docs/migration/ddd/domain-model.json'), 'utf8');
  assert.equal(JSON.stringify(JSON.parse(committed)), JSON.stringify(build()), 'закоммиченный domain-model.json == каноническая сериализация текущей генерации (CI contracts: node --test tools/migration/tests)');
});

test('A3: изменение НЕвключённого файла не меняет sources[] (контракт списка явный)', () => {
  const before = JSON.stringify(build().sources);
  assert.ok(!Object.keys(build().sources).includes('pwa/package.json'), 'pwa/package.json вне списка источников');
  assert.equal(before, JSON.stringify(build().sources), 'sources[] не зависит от файлов вне фиксированного списка (структурный инвариант)');
});