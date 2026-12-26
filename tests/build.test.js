'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { assemble, checkOutputs, writeOutputs } = require('../scripts/build-apps-script.js');
const root = path.resolve(__dirname, '..');
const layout = require('../src/build-layout.json');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finance-build-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.join(root, 'src'), path.join(dir, 'src'), { recursive: true });
  return dir;
}

test('generated Apps Script outputs match the modular source exactly', () => {
  assert.doesNotThrow(() => checkOutputs(root));
  const outputs = assemble(root);
  for (const file of Object.keys(outputs)) {
    assert.deepEqual(Buffer.from(outputs[file]), fs.readFileSync(path.join(root, file)));
  }
});

test('each JavaScript source section and complete generated scripts parse', () => {
  for (const file of [...layout.server, ...layout.client]) {
    new vm.Script(fs.readFileSync(path.join(root, file), 'utf8'), { filename: file });
  }
  const outputs = assemble(root);
  new vm.Script(outputs['Code.gs']);
  const match = outputs['Index.html'].match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match);
  new vm.Script(match[1]);
  assert.equal(outputs['Index.html'].includes('<!-- FINANCE_STYLES -->'), false);
  assert.equal(outputs['Index.html'].includes('<!-- FINANCE_SCRIPTS -->'), false);
});

test('build is deterministic and detects a stale or missing output', t => {
  const dir = fixture(t);
  assert.throws(() => checkOutputs(dir), /stale/);
  writeOutputs(dir);
  checkOutputs(dir);
  const original = fs.readFileSync(path.join(dir, 'Index.html'));
  writeOutputs(dir);
  assert.deepEqual(fs.readFileSync(path.join(dir, 'Index.html')), original);
  fs.appendFileSync(path.join(dir, layout.stylesheet), '\n/* synthetic test */\n');
  assert.throws(() => checkOutputs(dir), /Index.html/);
  writeOutputs(dir);
  checkOutputs(dir);
  assert.ok(fs.readFileSync(path.join(dir, 'Index.html'), 'utf8').includes('synthetic test'));
});

test('unlisted and missing source files fail closed', t => {
  const dir = fixture(t);
  const extra = path.join(dir, 'src/backend/unlisted.js');
  fs.writeFileSync(extra, 'throw new Error("must not be uploaded");');
  assert.throws(() => assemble(dir), /Unlisted: src\/backend\/unlisted.js/);
  fs.unlinkSync(extra);
  fs.unlinkSync(path.join(dir, layout.server[0]));
  assert.throws(() => assemble(dir), /missing: src\/backend\/schema.js/);
});

test('duplicate file entries and repeated template markers fail closed', t => {
  const dir = fixture(t);
  const manifest = path.join(dir, 'src/build-layout.json');
  fs.writeFileSync(manifest, JSON.stringify({...layout, server: [...layout.server, layout.server[0]]}));
  assert.throws(() => assemble(dir), /Duplicate/);
  fs.writeFileSync(manifest, JSON.stringify(layout));
  fs.appendFileSync(path.join(dir, layout.template), '<!-- FINANCE_SCRIPTS -->\n');
  assert.throws(() => assemble(dir), /one template marker/);
});
