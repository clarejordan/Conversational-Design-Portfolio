/**
 * Local receiver for a pinned skills image. No registry, credentials or
 * private scopes. Uses the published CLI rather than duplicating its checks.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { queries } from '../src/queries.mjs';
import { calls } from '../src/calls.mjs';
import { inspect } from '../src/replay.mjs';
import { planReview } from '../src/explain.mjs';
import { withReader } from './mcp.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const [mode = 'verify', arg, output] = process.argv.slice(2);
assert(['make','verify','replay','sample','explain'].includes(mode), 'Use make, verify, replay, sample or explain');
if (mode === 'make') assert(arg, 'Give a new output directory for the example image');
const base = mode === 'make' ? resolve(arg) : join(root, 'proof');
const paths = names => Object.fromEntries(names.map(name => [name,join(base, name)]));
const files = paths(['skills.v5','policy.json','pin.json','checks.json']);
const reader = 'box:reader';
const text = path => readFileSync(path, 'utf8').trim();
const json = path => JSON.parse(text(path));
const save = (file, obj) => writeFileSync(file, JSON.stringify(obj,null,2)+'\n', {flag:'wx'});
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const image = files['skills.v5'];
const bundle = name => join(base, name + '.receipt.json');
const source = name => join(root,'skills',name,'SKILL.md');
const bin = (pkg,tool) => join(root,'node_modules','@knolo',pkg,'bin',tool+'.mjs');
const mcp = bin('mcp','knolo-mcp');
const scratch = mkdtempSync(join(tmpdir(),'repair-lab-'));
function folder(...parts) {
  const dir = join(...parts);
  mkdirSync(dir,{recursive:true});
  return dir;
}
const pub = folder(scratch,'publisher'), receiver = folder(scratch,'receiver');
function options(home) {
  const env = {HOME:home, USERPROFILE:home, XDG_CONFIG_HOME:home,
    TMPDIR:home, TMP:home, TEMP:home, PATH:dirname(process.execPath)};
  if (process.platform === 'win32') env.SystemRoot = process.env.SystemRoot;
  return {cwd:home, env, windowsHide:true};
}
function binary(home, path, args) {
  return JSON.parse(execFileSync(process.execPath, [path,...args], {
    ...options(home), encoding:'utf8', timeout:60000
  }));
}
const cli = (...args) => binary(receiver,bin('cli','knolo'),args);

// Copy only the eight named files. Absolute mount paths stay in scratch.
function build() {
  mkdirSync(base);
  const skills = folder(pub,'skills');
  for (const id of Object.keys(queries)) {
    copyFileSync(source(id), join(folder(skills,id),'SKILL.md'));
  }
  const config = join(pub,'box.json');
  const box = (verb, ...args) => binary(pub,bin('box','knolo-box'),
    [verb,'--config',config,...args]);
  box('init','--skills',skills,'--managed-skills',folder(pub,'empty'),'--agent','publisher');
  box('build');
  const out = folder(pub,'export');
  const exported = box('export','--out',out,'--license','Apache-2.0');
  assert.equal(exported.ok,true);
  assert.deepEqual(exported.findings,[]);
  assert.deepEqual(exported.overrides,[]);
  assert.deepEqual(exported.images.map(x => x.scope),['skills']);
  const origin = join(pub,'.knolo','box');
  const {sha256,stateRoot} = json(join(origin,'pins.json')).scopes.skills;
  copyFileSync(join(out,'skills.v5'),image);
  assert.equal(digest(image),sha256);
  copyFileSync(join(origin,'policy.json'),files['policy.json']);
  save(files['pin.json'],{sha256,stateRoot});
}

function checkImage() {
  const pin = json(files['pin.json']);
  assert.equal(digest(image),pin.sha256);
  const check = cli('verify',image);
  assert.equal(check.verified,true);
  assert.equal(check.stateRoot,pin.stateRoot);
  assert.equal(check.version,5);
  return pin;
}

function checkReceipt(name, pin, file = bundle(name)) {
  const verify = cli('receipt','verify',file,'--pack',image);
  const cite = cli('receipt','cite',file,'--pack',image);
  assert.equal(verify.ok,true);
  assert.equal(verify.decision,'allow');
  assert.equal(verify.principal,reader);
  assert.equal(verify.integrity,'record-and-replay');
  assert.equal(cite.pack.byteSha256,pin.sha256);
  assert.equal(cite.pack.stateRoot,pin.stateRoot);
  assert.equal(cite.bundleSha256,'sha256-'+digest(file));
  const {receipt} = json(file);
  assert.equal(receipt.query, queries[name]);
  assert.equal(receipt.match,'all');
  assert.equal(receipt.receiptId, verify.receiptId);
  assert.equal(receipt.returned.length,1);
  return {verify,cite};
}

async function mount(pin, names = Object.keys(queries)) {
  const guides = {};
  if (!names.length) return guides;
  const config = join(receiver,'mount.json');
  const result = cli('mount','add','sha256:'+pin.sha256,'--path',image,
    '--policy',files['policy.json'],'--config',config,'--id','skills',
    '--agent','receiver','--audit-dir',folder(receiver,'audit'));
  assert.equal(result.principal, reader);
  assert.equal(result.stateRoot, pin.stateRoot);
  await withReader(mcp,config,options(receiver), async call => {
    for (const name of names) {
      const query = queries[name];
      const answer = await call('knolo_search',{imageIds:['skills'], query, limit:1});
      const {hits} = answer.structuredContent;
      assert.equal(hits.length,1, name);
      const {objectId,imageId,stateRoot,receiptId,match} = hits[0];
      assert.equal(match,'all', name);
      assert.equal(imageId,'skills');
      assert.equal(stateRoot,pin.stateRoot);
      const item = await call('knolo_get',{objectId,imageId,stateRoot});
      const {content} = item.structuredContent;
      assert(content.startsWith('source: skills/' + name + '/SKILL.md\n'),name);
      const passage = content.slice(content.indexOf('\n\n')+2).trim();
      assert.equal(passage,text(source(name)));
      const file = mode === 'make' ? bundle(name) : join(receiver,name+'.json');
      const exported = cli('receipt','export',receiptId,'--config',config,'--out',file);
      assert.equal(exported.ok,true);
      assert.equal(json(file).receipt.returned[0].objectId, objectId);
      if (mode !== 'make') {
        assert.equal(json(bundle(name)).receipt.returned[0].objectId, objectId);
        const {verify,cite} = checkReceipt(name,pin,file);
        assert.equal(verify.receiptId,receiptId);
        if (mode === 'explain') {
          guides[name] = {query, objectId, passage, verify, cite};
          continue;
        }
      }
      console.log(name.padEnd(10),query,'→',receiptId);
    }
  });
  return guides;
}

function pairFor(id) {
  const pair = calls.find(c => c.rule === id);
  const pass = ['A','B'].map(side => {
    const test = pair[side];
    const result = inspect(test.events);
    assert.equal(result.action,test.action);
    return result.action;
  });
  assert.notEqual(pass[0],pass[1]);
  return pass;
}

function reviewInput() {
  if (!arg || process.argv.length > 5) {
    throw new Error('Use explain observations.json [new-directory] or explain -');
  }
  let rows;
  try { rows = json(arg === '-' ? 0 : arg); }
  catch { throw new Error('Expected a readable JSON observation array'); }
  return planReview(rows);
}

async function explain() {
  const {wanted, score, findings} = reviewInput();
  const pin = checkImage();
  const guides = await mount(pin,wanted);
  const report = {
    scope:'Receipts verify guide retrieval only. The local evaluator scores the proposed actions.',
    score, findings, pin, guides
  };
  if (output) {
    // Only create a new directory. Keep the receiver's journal in scratch.
    const dir = resolve(output);
    mkdirSync(dir);
    copyFileSync(image,join(dir,'skills.v5'));
    for (const id of wanted) {
      copyFileSync(join(receiver,id+'.json'),join(dir,id+'.receipt.json'));
    }
    save(join(dir,'report.json'),report);
  }
  console.log(JSON.stringify(report,null,2));
}

async function verifyExamples() {
  if (mode === 'make') build();
  const pin = checkImage();
  console.log('Image checked',pin);
  if (mode === 'make' || mode === 'replay') await mount(pin);
  const keys = mode === 'sample' ? [arg || 'playback'] : Object.keys(queries);
  const checks = {};
  for (const id of keys) {
    assert(Object.hasOwn(queries,id),'Unknown example');
    checks[id] = checkReceipt(id,pin);
    if (mode !== 'make') assert.deepEqual(checks[id],json(files['checks.json'])[id]);
    console.log('Receipt OK',id.padEnd(10),' ·  reference decisions',...pairFor(id));
    if (mode === 'sample') console.log(JSON.stringify(checks[id],null,2));
  }
  if (mode === 'make') save(files['checks.json'],checks);
  console.log('Receipts verify retrieval. The examples test the reference decisions separately.');
}

try {
  if (mode === 'explain') await explain();
  else await verifyExamples();
} catch (error) {
  if (mode !== 'explain') throw error;
  console.error('Could not write a verified report — ' + error.message);
  process.exitCode = 2;
} finally {
  rmSync(scratch,{recursive:true,force:true});
}
