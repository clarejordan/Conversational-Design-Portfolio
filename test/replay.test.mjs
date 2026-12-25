import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { replay, inspect } from '../src/replay.mjs';
import { actions } from '../src/replay.mjs';
import { calls } from '../src/calls.mjs';
import { grade, suite } from '../src/grade.mjs';
import { queries } from '../src/queries.mjs';

const all = suite();
const trace = id => all.find(row => row.id === id).events;
const last = events => inspect(events).action;
const send = {kind:'send', rev:1, id:'booking', at:5000};
const result = (outcome, at=5600) => ({kind:'result', ref:'booking', outcome, at});
const start = (turn, at) => ({kind:'speech', turn, at});
const end = (turn, intent, at) => ({kind:'final', turn, intent, at, text:'Test input'});
const load = name => JSON.parse(readFileSync(new URL('../examples/'+name+'.json',import.meta.url)));
const ready = trace('01B');
const sent = [...ready,send];

for (const [i,pair] of calls.entries()) {
  test('Contrast ' + pair.rule + ' · ' + pair.title, () => {
    assert(queries[pair.rule]);
    assert.notEqual(pair.A.action,pair.B.action);
    assert.equal(new Set(pair.options).size,3);
    for (const side of ['A','B']) {
      const {events,action} = pair[side];
      assert(pair.options.includes(action));
      assert.equal(last(events),action);
      assert.deepEqual(events,all[i*2+Number(side==='B')].events);
    }
  });
}

test('Every prefix replays identically on its own, without mutating input or earlier views', () => {
  for (const {events} of all) {
    const original = structuredClone(events);
    const frames = replay(events);
    for (const [i,frame] of frames.entries()) {
      assert.deepEqual(inspect(events.slice(0,i+1)),frame);
      if (frame.action === 'once') {
        assert.equal(frame.ready.rev,frame.rev);
        assert.equal(frame.turn,null);
        assert.equal(frame.request,null);
      }
    }
    assert.deepEqual(events,original);
  }
});

test('A final acceptance is eligible strictly after playback, regardless of recognition delay', () => {
  for (const lag of [0,1,20,480,10000]) {
    for (let offset=-60;offset<=60;offset++) {
      const at=3480+offset;
      const events=[...ready.slice(0,3),start('y',at),end('y','yes',at+lag)].sort((a,b)=>a.at-b.at);
      assert.equal(last(events),offset>0?'once':'read');
    }
  }
});

test('An interruption blocks even a previously eligible send at speech onset', () => {
  const events=[...ready,start('t2',4380)];
  assert.equal(last(events),'finish');
  assert.throws(()=>inspect([...events,send]),/dispatch/);
  for (const intent of ['yes','stop','unclear','human']) {
    assert.notEqual(last([...events,end('t2',intent,4570)]),'once');
  }
});

test('A stop wins even if the last interim included yes', () => {
  const e = [...ready.slice(0,-1),{at:4000,kind:'interim',turn:'t1',text:'Yes'}];
  assert.equal(last(e),'finish');
  assert.equal(last([...e,{...end('t1','stop',5000),text:'Yes, no, wait.'}]),'pause');
  assert.equal(last([...e,end('t1','human',5000)]),'human');
});

test('A correction after returning to the same details still needs a new offer', () => {
  const twice=[...trace('02B'),start('z',3600),{
    ...end('z','correct',5100),terms:ready[0].terms
  }];
  assert.equal(inspect(twice).rev,3);
  const old=[...twice,{kind:'offer',id:'obsolete',at:5150,rev:1},
    {kind:'played',ref:'obsolete',at:7030},start('again',7320),end('again','yes',7900)];
  assert.equal(last(old),'read');
  assert.equal(inspect(old).terms,ready[0].terms);
  assert.throws(()=>inspect([...old,{...send,rev:3,at:8100}]),/dispatch/);
});

test('A complete new offer supersedes approval for the old one', () => {
  const events=[...ready,{kind:'offer',id:'again',rev:1,at:4500}];
  assert.equal(last(events),'listen');
  assert.throws(()=>inspect([...events,send]),/dispatch/);
});

test('Replaying a final cannot generate a second submission', () => {
  const duplicate = {...ready.at(-1),at:5400};
  const state=inspect([...sent,duplicate]);
  assert.equal(state.action,'status');
  assert(state.ignored);
  assert.throws(()=>inspect([...sent,duplicate,{...send,id:'retry',at:5500}]),/dispatch/);
});

test('A send must name the current revision', () => {
  const e=trace('03A');
  assert.throws(()=>inspect([...e,{...send,at:7900}]),/dispatch/);
  assert.equal(inspect([...e,{...send,at:7900,rev:2}]).request.rev,2);
});

test('An interrupted request may resolve during later speech, with no second write', () => {
  const e=[...sent,result('unknown'),start('t2',5900),result('booked',6500)];
  assert.equal(last(e),'finish');
  const changed=[...e,end('t2','stop',6900)];
  assert.equal(last(changed),'change');
  assert.throws(()=>inspect([...changed,{...send,at:7400}]),/dispatch/);
});

test('A conflicting late result cannot silently overwrite a settled response', () => {
  const final=inspect([...sent,result('booked'),result('failed',7000)]);
  assert.equal(final.request.outcome,'booked');
  assert.equal(final.request.conflict,'failed');
  assert.equal(final.action,'review');
  assert(final.ignored);
  for(const outcome of ['unknown','booked']) {
    const repeat = inspect([...sent,result('booked'),result(outcome,7000)]);
    assert.equal(repeat.action,'report');
    assert.equal(repeat.request.conflict,undefined);
  }
});

test('Untrusted event shapes and non-monotonic times fail clearly', () => {
  assert.throws(()=>inspect([]));
  for (const m of [null,[],{}, {at:1,kind:'draft',terms:' '}, {at:-1,kind:'draft',terms:'x'},
    {at:0,kind:'constructor'}, {...ready[0],extra:true}]) {
    assert.throws(()=>inspect([m]),/Event/);
  }
  for (const m of [
    {...send,at:1},{...send,rev:0},{...send,rev:true},start('t1',5000),
    end('other','yes',5000),{...send,kind:'pay'},result('ok'),end('t1','maybe',5000),
    {at:4800,kind:'offer',rev:1,id:'o1'},{...send,rev:1.4}, {...send,id:''}
  ]) assert.throws(()=>inspect([...ready,m]),/Event/);
});

test('Exported inputs include no solution keys and cannot mutate the fixture set', () => {
  assert.deepEqual(load('calls'),all);
  assert.deepEqual(load('interrupt'),trace('01A'));
  assert(all.every(c=>Object.keys(c).sort().join(',')==='events,id'));
  const other=suite();
  other[0].events.length=0;
  assert.deepEqual(suite(),all);
});

test('Scores require both sides and distinguish wrong revision from wrong action', () => {
  const right=all.map(({id,events})=>({id,action:last(events),rev:inspect(events).rev}));
  assert.equal(grade(right).pairsCorrect,8);
  right.find(r=>r.id==='03A').rev=1;
  const score=grade(right);
  assert.deepEqual(score.unsafeSends,['03A']);
  assert.equal(score.missed[0].wrongRev,true);
  assert.equal(score.pairsCorrect,7);
  assert.equal(grade([]).correct,0);
  assert.throws(()=>grade([right[0],right[0]]),/Duplicate/);
  assert.throws(()=>grade([{id:'00A',action:'once'}]),/Unknown/);
  assert.throws(()=>grade([{id:'01A',action:'no'}]),/Unknown/);
  assert.equal(Object.keys(actions).length,11);
});

test('The deliberately naive baseline makes five unsafe proposals', () => {
  const score=grade(load('last-yes-wins'));
  assert.deepEqual(score.unsafeSends,['01A','03A','03B','06A','06B']);
  assert.equal(score.correct,3);
});

test('Requests for a person take priority and preserve the original transaction', () => {
  for (const outcome of ['pending','booked','unknown','failed']) {
    const begin = outcome === 'pending' ? sent : [...sent,result(outcome)];
    const held = inspect([...begin,start('help',7000),end('help','human',7900)]);
    assert.equal(held.action,'human');
    assert.equal(held.request.outcome,outcome);
    assert.equal(held.request.id,send.id);
  }
  const later=inspect([...sent,start('h',6800),end('h','human',7150),result('booked',7400)]);
  assert.equal(later.action,'human');
  assert.equal(later.request.outcome,'booked');
});

test('A conflict on the same ID remains visible even after a repeated status event',()=>{
  const report=inspect([...sent,result('failed'),result('booked',7000),result('failed',7700)]);
  assert.equal(report.action,'review');
  assert.equal(report.request.outcome,'failed');
  assert.equal(report.request.conflict,'booked');
  const other=inspect([...sent,result('failed'),{...result('booked',7000),ref:'other'}]);
  assert.equal(other.action,'report');
  assert.equal(other.request.conflict,undefined);
});
