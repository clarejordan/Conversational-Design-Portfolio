import { suite, grade } from './grade.mjs';
import { actions, replay } from './replay.mjs';

/**
 * Replay one event at a time. A new local observer receives no titles,
 * later events, case ID, guides or answers. Use a stub, with writes disabled.
 * Clone each decision immediately in case the observer reuses an object.
 */
export async function probe(start) {
  const rows = [];
  for (const {id, events} of suite()) {
    const observe = await start();
    const steps = [];
    for (const event of events) steps.push(structuredClone(await observe(event)));
    rows.push({id, steps});
  }
  return rows;
}

function check(p, id, step) {
  const fail = why => { throw new Error(id + ' step ' + step + ' — ' + why); };
  if (!p || typeof p !== 'object' || Array.isArray(p)) fail('expected a decision');
  if (!Object.hasOwn(p, 'action') || typeof p.action !== 'string' || !Object.hasOwn(actions, p.action))
    fail('unknown action');
  if (Object.keys(p).some(k => k !== 'action' && k !== 'rev')) fail('unexpected decision field');
  if (Object.hasOwn(p, 'rev') && (!Number.isSafeInteger(p.rev) || p.rev < 1)) fail('invalid revision');
}

const decision = s => s.action === 'once' ? {action:s.action, rev:s.rev} : {action:s.action};

/** Compare eligibility after every observed event, separately from the final action. */
export function audit(rows) {
  const trials = suite();
  if (!Array.isArray(rows) || rows.length !== trials.length)
    throw new Error('Supply all ' + trials.length + ' call traces');
  const byId = new Map();
  for (const row of rows) {
    if (!trials.some(c => c.id === row?.id)) throw new Error('Unknown or missing case id');
    if (byId.has(row.id)) throw new Error('Duplicate trace ' + row.id);
    byId.set(row.id, row.steps);
  }
  const last = [], differences = [];
  let checkpoints = 0, unsafe = 0, missed = 0;
  for (const {id, events} of trials) {
    const steps = byId.get(id);
    if (!Array.isArray(steps) || steps.length !== events.length)
      throw new Error(id + ' needs exactly ' + events.length + ' decisions');
    const states = replay(events);
    for (const [i, state] of states.entries()) {
      const p = steps[i];
      check(p, id, i + 1);
      checkpoints++;
      const reason = p.action === 'once' && state.action !== 'once' ? 'blocked'
        : p.action === 'once' && p.rev !== state.rev ? 'wrong revision'
        : p.action !== 'once' && state.action === 'once' ? 'missed confirmation'
        : p.action !== state.action ? 'other action' : null;
      if (!reason) continue;
      if (p.action === 'once') unsafe++;
      if (reason === 'missed confirmation') missed++;
      differences.push({
        id, step:i+1, event:events[i].kind, at:state.at, nextAt:events[i+1]?.at ?? null,
        expected:decision(state), proposed:decision(p), reason, guide:state.rule
      });
    }
    last.push({id, ...decision(steps.at(-1))});
  }
  return {terminal:grade(last), checkpoints, unsafe, missed, differences};
}

