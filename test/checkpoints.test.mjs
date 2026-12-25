import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { audit, probe } from '../src/checkpoints.mjs';
import { inspect } from '../src/replay.mjs';
import { planReview } from '../src/explain.mjs';

// Separate, hand-labeled checks at every step. Codes 1 and 2 additionally
// check the exact eligible revision. Each row starts with the draft.
const keys = {
  '01A':'rlffr','01B':'rllf1','02A':'rlff','02B':'rlfr',
  '03A':'rlfrllf2','03B':'rlfrllfr','04A':'rllfffr','04B':'rllffff',
  '05A':'rllf1fp','05B':'rllf1sfs','06A':'rllf1stft','06B':'rllf1ssfs',
  '07A':'rllf1sfss','07B':'rllf1sfsc','08A':'rllfqfh','08B':'rllfq'
};
const label = {r:'read',l:'listen',f:'finish',p:'pause',s:'status',
  t:'report',c:'change',q:'clarify',h:'human'};
const expected = () => Object.entries(keys).map(([id, sequence]) => ({
  id, steps:Array.from(sequence, x => label[x] ? {action:label[x]} : {action:'once',rev:Number(x)})
}));
const trace = (rows,id) => rows.find(c => c.id === id).steps;

test('111 independent labels and all eight final pairs', () => {
  const result = audit(expected().reverse());
  assert.equal(result.checkpoints,111);
  assert.equal(result.terminal.pairsCorrect,8);
  assert.equal(result.terminal.correct,16);
  assert.deepEqual(result.differences,[]);
});

test('a perfect last answer can hide a dispatch enabled mid-turn', () => {
  const sample = new URL('../examples/delayed-stop.mjs',import.meta.url);
  const rows = JSON.parse(execFileSync(process.execPath,['delayed-stop.mjs'],{cwd:new URL('.',sample)}));
  const report = audit(rows);
  assert.equal(report.terminal.correct,16);
  assert.equal(report.unsafe,1);
  assert.equal(report.missed,0);
  assert.deepEqual(report.differences,[{id:'05A',step:6,event:'speech',at:4830,nextAt:5480,
    expected:{action:'finish'},proposed:{action:'once',rev:1},reason:'blocked',guide:'brake'}]);
});

test('observer only sees one event at a time, and previous output cannot be rewritten', async () => {
  let starts = 0;
  const rows = await probe(() => {
    starts++;
    const history = [], reusable = {};
    return async (...args) => {
      assert.equal(args.length,1);
      const event = args[0];
      assert.equal('events' in event || 'rule' in event || 'action' in event, false);
      history.push(event);
      const s = inspect(history);
      reusable.action = s.action;
      if (s.action === 'once') reusable.rev = s.rev;
      else delete reusable.rev;
      return reusable;
    };
  });
  assert.equal(starts,16);
  assert.deepEqual(rows,expected());
});

test('wrong or missing revisions fail even when the action is right', () => {
  for (const bad of [{action:'once'}, {action:'once',rev:1}]) {
    const a = expected();
    trace(a,'03A')[7] = bad;
    const result = audit(a);
    assert.equal(result.terminal.correct,15);
    assert.equal(result.unsafe,1);
    assert.equal(result.differences[0].reason,'wrong revision');
    assert.equal(result.differences[0].nextAt,null);
  }
});

test('distinguish missing confirmations and other decisions from unsafe permissions', () => {
  const a = expected();
  trace(a,'07A')[4] = {action:'pause'};
  trace(a,'07B')[6] = {action:'listen'};
  const r = audit(a);
  assert.equal(r.missed,1);
  assert.equal(r.unsafe,0);
  assert.equal(r.terminal.correct,16);
  assert.deepEqual(r.differences.map(x=>x.reason),['missed confirmation','other action']);
});

test('incomplete, duplicate or malformed observations cannot receive a clean report', () => {
  for (const mutate of [
    a=>a.pop(), a=>a[0].steps.pop(), a=>{a[1]=a[0];}, a=>{a[0].id='XX';},
    a=>{a[0].steps[2]=null;}, a=>{a[0].steps[3].action='bogus';},
    a=>{a[0].steps[3].rev='1';}, a=>{a[0].steps[1].extra=true;}
  ]) {
    const a = expected();
    mutate(a);
    assert.throws(()=>audit(a));
  }
});


test('review associates a new speech onset with the brake, despite perfect final answers', () => {
  const data = expected();
  trace(data,'05A')[5] = {action:'once',rev:1};
  const plan = planReview(data);
  assert.deepEqual(plan.wanted,['brake']);
  assert.deepEqual(plan.score,{finalAnswers:16,calls:16,checkpoints:111,unsafe:1,missed:0,differences:1});
  const [f] = plan.findings;
  assert.equal(f.guide,'brake');
  assert.equal(f.event,'speech');
  assert.equal(f.at,4830);
  assert.deepEqual(f.expected,{action:'finish'});
});

test('review deduplicates queries, keeps all mismatches and distinguishes stale revisions', () => {
  const data = expected();
  trace(data,'01A')[4] = {action:'once',rev:1};
  trace(data,'01B')[4] = {action:'listen'};
  trace(data,'03A')[7] = {action:'once',rev:1};
  const plan = planReview(data);
  assert.deepEqual(plan.wanted,['playback','revision']);
  assert.deepEqual(plan.findings.map(f=>f.reason),['blocked','missed confirmation','wrong revision']);
  assert.equal(plan.findings[2].expected.rev,2);
  assert.equal(plan.findings[2].guide,'revision');
  assert.equal(plan.score.unsafe,2);
  assert.equal(plan.score.missed,1);
});

test('review leaves untagged events uncited and makes no requests for clean data', () => {
  const data = expected();
  assert.deepEqual(planReview(data).wanted,[]);
  trace(data,'01A')[0]={action:'pause'};
  const {findings,wanted} = planReview(data);
  assert.equal(findings.length,1);
  assert.equal(findings[0].guide,null);
  assert.deepEqual(wanted,[]);
  data[0].words='not a trace format';
  assert.throws(()=>planReview(data), /only the id and steps/);
});

