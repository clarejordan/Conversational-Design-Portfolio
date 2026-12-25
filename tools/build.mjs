// Bake an offline copy. No CDN, remote fonts, module loader or server.
import { Script } from 'node:vm';
import { readFileSync, writeFileSync } from 'node:fs';
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const articles = Object.fromEntries(Object.keys(JSON.parse(read('proof/checks.json'))).map(id =>
  [id,read('skills/'+id+'/SKILL.md').trim()]));
const proof = JSON.parse(read('proof/checks.json'));
const code = 'const articles = '+JSON.stringify(articles)+';\nconst proof = '+JSON.stringify(proof)+';\n'+
  ['src/replay.mjs','src/calls.mjs','src/queries.mjs','web/lab.js']
  .map(name => name === 'web/lab.js' ? '\n;(() => {\n'+read(name)+'\n})();' : read(name).replace(/^export /gm,'')).join('\n');
new Script(code);
const html = read('web/lab.html')
  .replace('/*style*/', () => read('web/style.css'))
  .replace('/*code*/', () => code);
writeFileSync(new URL('../lab.html', import.meta.url), html);
