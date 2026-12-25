// Joins everything in src/ and the Excel library into one page: docs/index.html.
// Also writes THIRD-PARTY-NOTICES.txt. Run with: npm run build

import { buildSync } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = import.meta.dirname;
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');

// ExcelJS and the packages it brings along. Their licences must travel with every copy.
const OPEN_SOURCE_PARTS = [
  'exceljs',
  'jszip',
  'pako',
  'lie',
  'immediate',
  'setimmediate',
  'saxes',
  'xmlchars',
  'fast-csv',
  '@fast-csv/format',
  '@fast-csv/parse',
  'lodash.escaperegexp',
  'lodash.groupby',
  'lodash.isboolean',
  'lodash.isequal',
  'lodash.isfunction',
  'lodash.isnil',
  'lodash.isundefined',
  'lodash.uniq',
  'dayjs',
  'uuid',
  'readable-stream',
  'string_decoder',
  'safe-buffer',
  'inherits',
  'util-deprecate',
  'core-util-is',
  'process-nextick-args',
  'buffer',
  'base64-js',
  'ieee754',
];
const ISC_LICENCE =
  'Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.\n\nTHE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.';
function licenceNotice(name) {
  const dir = path.join(root, 'node_modules', name),
    pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const file = fs.readdirSync(dir).find((f) => /^licen[sc]e/i.test(f)),
    who = pkg.author?.name || pkg.author || '';
  let text;
  if (file) text = fs.readFileSync(path.join(dir, file), 'utf8').trim();
  else if (pkg.license === 'ISC') text = 'Copyright (c) ' + who + '\n\n' + ISC_LICENCE;
  else text = pkg.license + ' licence. Copyright (c) ' + who + '. The package ships no licence file.';
  return `=== ${name} ${pkg.version} (${pkg.license}) ===\n${text}`;
}
const notices =
  'Rowmend includes ExcelJS and the open-source packages below.\n\n' +
  OPEN_SOURCE_PARTS.map(licenceNotice).join('\n\n') +
  '\n';
fs.writeFileSync(path.join(root, 'THIRD-PARTY-NOTICES.txt'), notices);

// The page may not connect to anything, so files dropped into it can't be sent anywhere.
const securityPolicy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'">`;

const asComment = (text) => `/*!\n${text.replace(/\*\//g, '* /')}*/\n`;
// "</script" inside code would end the script early.
const asScript = (code) => `<script>${code.replace(/<\/script/gi, '<\\/script')}</script>`;

const appCode = buildSync({
  entryPoints: [path.join(root, 'src/page/main.js')],
  bundle: true,
  charset: 'utf8',
  format: 'iife',
  write: false,
}).outputFiles[0].text;
const excelLibrary = read('node_modules/exceljs/dist/exceljs.min.js');

/** Swaps a tag in src/index.html, and stops if the tag is not there. */
function swap(html, tag, replacement) {
  if (!html.includes(tag)) throw new Error(`src/index.html has no ${tag}`);
  return html.replace(tag, () => replacement);
}

let html = read('src/index.html');
html = swap(
  html,
  '<link rel="stylesheet" href="styles.css" />',
  `${securityPolicy}\n<style>\n${read('src/styles.css')}</style>`,
);
html = swap(
  html,
  '<script type="module" src="page/main.js"></script>',
  [
    asScript(asComment(notices) + excelLibrary),
    asScript(asComment(`Rowmend\n${read('LICENSE')}`) + appCode),
  ].join('\n'),
);

fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs/index.html'), html);
console.log('Built docs/index.html');
