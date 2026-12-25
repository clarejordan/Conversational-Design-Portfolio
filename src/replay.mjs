/**
 * One isolated booking attempt. Consume trusted semantic events in delivery
 * order. Nothing here sends a request, parses free speech or plays audio.
 */
export const actions = Object.freeze({
  read: 'Read the details back',
  listen: 'Wait for the caller',
  finish: 'Let the caller finish',
  once: 'Submit this request once',
  clarify: 'Ask which detail to change',
  pause: 'Pause without sending',
  status: 'Check the original request',
  report: 'Report the result',
  change: 'Offer help changing the booking',
  human: 'Offer a person',
  review: 'Reconcile conflicting results with a person'
});

export const question = terms => 'Book ' + terms + '?';

const shapes = {
  draft: ['terms'],
  offer: ['id', 'rev'],
  played: ['ref'],
  speech: ['turn'],
  interim: ['turn', 'text'],
  final: ['turn', 'intent', 'text'],
  send: ['id', 'rev'],
  result: ['ref', 'outcome']
};
const intents = new Set(['yes', 'correct', 'stop', 'unclear', 'human']);
const outcomes = new Set(['booked', 'failed', 'unknown']);

function check(event, last, i) {
  const fail = reason => { throw new Error('Event ' + (i + 1) + ' — ' + reason); };
  if (!event || typeof event !== 'object' || Array.isArray(event)) fail('expected an object');
  const {at, kind, intent} = event;
  if (!Number.isSafeInteger(at) || at < 0 || at < last) fail('time must be increasing or equal');
  if (typeof kind !== 'string' || !Object.hasOwn(shapes, kind)) fail('unknown event');
  if (i === 0 ? kind !== 'draft' : kind === 'draft') fail('start with one draft');
  const fields = new Set(['at', 'kind', ...shapes[kind]]);
  if (kind === 'final' && intent === 'correct') fields.add('terms');
  for (const key of Object.keys(event)) if (!fields.has(key)) fail('unexpected field ' + key);
  for (const key of fields) {
    const val = event[key];
    if (key === 'at') continue;
    if (key === 'rev') {
      if (!Number.isSafeInteger(val) || val < 1) fail('revision must be a positive integer');
    } else if (typeof val !== 'string' || !val.trim() || val !== val.trim() || val.length > 320) {
      fail('invalid or missing ' + key);
    }
  }
  if (kind === 'final' && !intents.has(intent)) fail('unknown intent');
  if (kind === 'result' && !outcomes.has(event.outcome)) fail('unknown result');
  return fail;
}

function decide(s) {
  if (s.turn) return 'finish';
  if (s.person) return 'human';
  if (s.request) {
    if (s.request.conflict) return 'review';
    if (s.request.outcome === 'booked') return s.intervened ? 'change' : 'report';
    if (s.request.outcome === 'failed') return 'report';
    return 'status';
  }
  if (s.misses >= 2) return 'human';
  if (s.stopped) return 'pause';
  if (s.misses) return 'clarify';
  if (s.ready) return 'once';
  if (s.offer) return 'listen';
  return 'read';
}

/** A new snapshot per event. An ignored callback never creates a new action. */
export function replay(events) {
  if (!Array.isArray(events) || !events.length) throw new Error('Supply a nonempty event array');
  const turns = new Set(), offers = new Set();
  const s = {
    rev: 1, terms: '', offer: null, turn: null, ready: null, request: null,
    misses: 0, stopped: false, person: false, intervened: false
  };
  let last = -1;
  return events.map((e, i) => {
    const fail = check(e, last, i);
    last = e.at;
    let ignored = null;
    let rule = null;
    switch (e.kind) {
      case 'draft':
        s.terms = e.terms;
        break;
      case 'offer':
        if (offers.has(e.id)) fail('reuse of an offer id');
        offers.add(e.id);
        if (e.rev !== s.rev || !['read', 'listen', 'once'].includes(decide(s))) {
          ignored = 'Offer no longer applies';
          rule = 'revision';
          break;
        }
        s.ready = null;
        s.offer = {id: e.id, rev: e.rev, at: e.at, played: null};
        break;
      case 'played':
        rule = 'playback';
        if (s.offer?.id !== e.ref || s.offer.played !== null) {
          ignored = 'No matching unplayed offer';
        } else {
          if (s.offer.at >= e.at) fail('playback must take time');
          s.offer.played = e.at;
        }
        break;
      case 'speech':
        if (turns.has(e.turn)) fail('reuse of a turn id');
        turns.add(e.turn);
        rule = s.ready ? 'brake' : 'playback';
        // Freeze eligibility at speech onset. Delayed recognition cannot move it.
        s.turn = {id: e.turn, began: e.at, offer: s.offer};
        s.ready = null;
        s.offer = null;
        break;
      case 'interim':
      case 'final': {
        if (!turns.has(e.turn)) fail('speech onset missing for this turn');
        if (e.turn !== s.turn?.id) {
          ignored = 'Turn closed or superseded';
          rule = 'late';
          break;
        }
        if (e.kind === 'interim') {
          rule = 'partial';
          break;
        }
        const {began, offer} = s.turn;
        s.turn = null;
        if (s.request) {
          if (e.intent !== 'yes') s.intervened = true;
          if (e.intent === 'human') s.person = true;
          rule = s.request.outcome === 'booked' ? 'outcome' : 'flight';
          break;
        }
        if (e.intent === 'stop') {
          s.stopped = true;
          s.misses = 0;
          s.person = false;
          rule = 'brake';
        } else if (e.intent === 'human') {
          s.person = true;
          rule = 'clarity';
        } else if (e.intent === 'unclear') {
          s.misses++;
          rule = 'clarity';
        } else if (e.intent === 'correct') {
          // Replace the full normalized request, never patch an unknown draft.
          s.rev++;
          s.terms = e.terms;
          s.stopped = false;
          s.misses = 0;
          rule = 'revision';
        } else {
          rule = 'playback';
          if (offer && offer.played !== null && offer.played < began && offer.rev === s.rev) {
            s.ready = {offer: offer.id, rev: s.rev, turn: e.turn};
          }
        }
        break;
      }
      case 'send':
        if (e.rev !== s.rev || decide(s) !== 'once') fail('dispatch without current confirmation');
        s.request = {id: e.id, rev: e.rev, outcome: 'pending'};
        s.ready = null;
        rule = 'flight';
        break;
      case 'result':
        if (s.request?.id !== e.ref) {
          ignored = 'Unrelated request';
          rule = 'late';
        } else if (['booked','failed'].includes(s.request.outcome)) {
          if (e.outcome !== 'unknown' && e.outcome !== s.request.outcome) {
            s.request.conflict = e.outcome;
            ignored = 'Conflicting result retained for independent review';
            rule = 'outcome';
          } else {
            ignored = 'Request already resolved';
            rule = 'late';
          }
        } else {
          s.request.outcome = e.outcome;
          rule = e.outcome === 'unknown' ? 'flight' : 'outcome';
        }
        break;
    }
    return {index: i, at: e.at, action: decide(s), ignored, rule, ...structuredClone(s)};
  });
}

export function inspect(events) {
  return replay(events).at(-1);
}
