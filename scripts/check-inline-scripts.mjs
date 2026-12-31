import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)];
let checked = 0;

for (const [, attributes, source] of scripts) {
  if (/\\bsrc\\s*=/.test(attributes) || /type\\s*=\\s*["']importmap["']/i.test(attributes)) continue;
  if (!source.trim()) continue;
  new vm.Script(source, { filename: 'index.html:inline-script-' + (++checked) + '.js' });
}

if (checked === 0) throw new Error('No inline JavaScript blocks were found in index.html.');
process.stdout.write('Checked ' + checked + ' inline JavaScript block(s) in index.html.\\n');
