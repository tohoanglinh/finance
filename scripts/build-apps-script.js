#!/usr/bin/env node
'use strict';

// Compose the existing Apps Script project without transpiling or changing
// global function visibility. The checked-in root files are generated output.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
const OUTPUTS = ['Code.gs', 'Index.html'];
const STYLES = '<!-- FINANCE_STYLES -->\n';
const SCRIPTS = '<!-- FINANCE_SCRIPTS -->\n';

function sourceInventory(root, dir = 'src') {
  const files = [];
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const name = dir + '/' + entry.name;
    if (entry.isDirectory()) files.push(...sourceInventory(root, name));
    else if (entry.isFile()) files.push(name);
    else throw new Error('Unexpected non-file source entry: ' + name);
  }
  return files;
}

function assemble(root = ROOT) {
  const read = p => fs.readFileSync(path.join(root, p), 'utf8');
  const layout = JSON.parse(read('src/build-layout.json'));
  function validList(list, pattern) {
    return Array.isArray(list) && list.length > 0 &&
      list.every(p => typeof p === 'string' && pattern.test(p));
  }
  if (!validList(layout.server, /^src\/backend\/[a-z0-9-]+\.js$/) ||
      !validList(layout.client, /^src\/frontend\/[a-z0-9-]+\.js$/) ||
      layout.stylesheet !== 'src/frontend/styles.css' ||
      layout.template !== 'src/frontend/index.template.html') {
    throw new Error('Invalid build layout.');
  }
  const expected = ['src/build-layout.json', ...layout.server, ...layout.client,
    layout.stylesheet, layout.template];
  if (new Set(expected).size !== expected.length) throw new Error('Duplicate source in build layout.');
  const actual = sourceInventory(root);
  const extra = actual.filter(p => !expected.includes(p));
  const missing = expected.filter(p => !actual.includes(p));
  if (extra.length || missing.length) {
    throw new Error('Source inventory mismatch. Unlisted: ' + extra.join(', ') +
      '; missing: ' + missing.join(', '));
  }
  const join = list => list.map(read).join('');
  const template = read(layout.template);
  for (const marker of [STYLES, SCRIPTS]) {
    if (template.split(marker).length !== 2) throw new Error('Expected exactly one template marker: ' + marker.trim());
  }
  // Functions avoid interpreting dollar-sign patterns in replacement strings.
  return {
    'Code.gs': join(layout.server),
    'Index.html': template.replace(STYLES, () => read(layout.stylesheet))
      .replace(SCRIPTS, () => join(layout.client))
  };
}

function checkOutputs(root = ROOT) {
  const outputs = assemble(root);
  const stale = OUTPUTS.filter(p => !fs.existsSync(path.join(root, p)) ||
    !fs.readFileSync(path.join(root, p)).equals(Buffer.from(outputs[p], 'utf8')));
  if (stale.length) throw new Error('Generated files are stale: ' + stale.join(', ') +
    '. Run node scripts/build-apps-script.js and commit the generated outputs.');
}

function writeOutputs(root = ROOT) {
  const outputs = assemble(root);
  for (const p of OUTPUTS) fs.writeFileSync(path.join(root, p), outputs[p], 'utf8');
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    if (args.length === 0) { writeOutputs(); console.log('Generated Code.gs and Index.html.'); }
    else if (args.length === 1 && args[0] === '--check') {
      checkOutputs();
      console.log('Generated Apps Script files match modular sources.');
    } else throw new Error('Usage: node scripts/build-apps-script.js [--check]');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { assemble, checkOutputs, writeOutputs };
