import { readFileSync } from 'node:fs';
import { actions, replay } from '../src/replay.mjs';
import { grade, suite } from '../src/grade.mjs';
import { audit } from '../src/checkpoints.mjs';

const args = process.argv.slice(2);
const show = obj => console.log(JSON.stringify(obj,null,2));
const load = p => JSON.parse(readFileSync(p === '-' ? 0 : p,'utf8'));
const usage = [
  'node tools/inspect.mjs 01A [--steps]',
  'node tools/inspect.mjs --file events.json [--steps]',
  'node tools/inspect.mjs --suite',
  'node tools/inspect.mjs --grade predictions.json',
  'node tools/inspect.mjs --audit observations.json',
  'Use - for standard input. No trace leaves this process.'
].join('\n');

function run() {
  const [mode, path] = args;
  if (!mode || mode === '--help') return console.log(usage);
  if (mode === '--suite' && args.length === 1) return show(suite());
  if (mode === '--grade' && path && args.length === 2) {
    const result = grade(load(path));
    show(result);
    if (result.missed.length) process.exitCode = 1;
    return;
  }
  if (mode === '--audit' && path && args.length === 2) {
    const result = audit(load(path));
    show(result);
    if (result.differences.length) process.exitCode = 1;
    return;
  }
  const file = mode === '--file';
  const rest = args.slice(file ? 2 : 1);
  if (rest.length > 1 || (rest.length && rest[0] !== '--steps')) throw new Error(usage);
  const events = file && path ? load(path) : suite().find(c => c.id === mode.toUpperCase())?.events;
  if (!events) throw new Error(usage);
  const views = replay(events);
  const last = views.at(-1);
  show({action:last.action, description:actions[last.action], rev:last.rev,
    terms:last.terms, sent:last.request, ignored:last.ignored,
    ...(rest.length === 1 && {steps:views})});
}
try { run(); }
catch (error) {
  console.error('Could not check input — ' + error.message);
  process.exitCode = 2;
}
