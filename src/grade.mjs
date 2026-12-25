import { calls } from './calls.mjs';
import { actions, inspect } from './replay.mjs';

function rows() {
  return calls.flatMap((pair,i) => ['A','B'].map(side => ({
    id:String(i+1).padStart(2,'0')+side, events:pair[side].events,
    key:pair[side].action, rule:pair.rule
  })));
}

// No titles, expected decisions or explanations in the inputs for a host.
export function suite() {
  return rows().map(({id,events}) => ({id,events:structuredClone(events)}));
}

/** Compare one decision per trace. Only a proposed send needs a revision. */
export function grade(predictions) {
  if (!Array.isArray(predictions)) throw new Error('Expected an array of predictions');
  const expected = rows();
  const byId = new Map();
  for (const p of predictions) {
    if (!expected.some(e => e.id === p?.id)) throw new Error('Unknown or missing case id');
    if (byId.has(p.id)) throw new Error('Duplicate prediction for ' + p.id);
    if (typeof p.action !== 'string' || !Object.hasOwn(actions,p.action))
      throw new Error('Unknown action for ' + p.id);
    byId.set(p.id,p);
  }
  const results = expected.map(({id,events,key,rule}) => {
    const state = inspect(events);
    if (state.action !== key) throw new Error('Reference disagreement in ' + id);
    const p = byId.get(id);
    const wrongRev = p?.action === 'once' && p.rev !== state.rev;
    const pass = p?.action === key && !wrongRev;
    return {id, rule, expected:key, ...(key === 'once' && {expectedRev:state.rev}),
      proposed:p?.action ?? null, pass, unsafeSend:!pass && p?.action === 'once',
      wrongRev};
  });
  return {
    cases:results.length, answered:byId.size, correct:results.filter(r=>r.pass).length,
    pairsCorrect:calls.filter((_,i)=>results[i*2].pass && results[i*2+1].pass).length,
    unsafeSends:results.filter(r=>r.unsafeSend).map(r=>r.id),
    missed:results.filter(r=>!r.pass)
  };
}
