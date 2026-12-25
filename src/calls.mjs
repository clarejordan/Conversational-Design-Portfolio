// The room is fictional. Timestamps are authored examples, in milliseconds.
const early = 'Studio B from six to seven tonight';
const later = 'Studio B from seven to eight tonight';
const draft = {at:0, kind:'draft', terms:early};
const offer = (at=380, id='o1', rev=1) => ({at, kind:'offer', id, rev});
const played = (at=3480, ref='o1') => ({at, kind:'played', ref});
const speech = (at, turn='t1') => ({at, kind:'speech', turn});
const final = (at, turn, intent, text, terms) =>
  ({at, kind:'final', turn, intent, text, ...(terms ? {terms} : {})});
const start = [draft, offer()];
const complete = [...start, played()];
const yes = final(4240, 't1', 'yes', 'Yes.');
const ready = [...complete, speech(3720), yes];
const interim = (at, turn, text) => ({at, kind:'interim', turn, text});
const change = 'Wait. Seven to eight.';
const interrupted = [...start, speech(1920)];
const changed = [...interrupted, final(3290, 't1', 'correct', change, later)];
const revised = [...changed, offer(3640,'o2',2)];
const stopped = final(5480,'t2','stop','No, wait.');
const submitted = [...ready, {at:4470, kind:'send', id:'r1', rev:1}];
const back = (at, outcome, ref='r1') => ({at, kind:'result', ref, outcome});
const reconsider = [speech(4830,'t2'), stopped];
const late = [...complete, speech(3800), interim(4040, 't1', 'Hang on.'), speech(5100,'t2')];
const lost = (at, id) => final(at, id, 'unclear', 'The other one.');
const take = (events, action, why, line) => ({events, action, why, line});

export const calls = [
  {
    title: 'An early yes', rule: 'playback', change: 'When the caller started speaking',
    prompt: 'A caller wants a rehearsal room. Is that “yes” enough to send the booking?',
    options: ['once','read','pause'],
    A: take([...start, speech(2740), played(), yes], 'read',
      'The caller started 740 ms before the playback marker arrived. There’s no record they heard the full offer before saying “yes.”',
      'Just checking. Book Studio B from six to seven tonight?'),
    B: take(ready, 'once',
      'The caller started 240 ms after the playback marker arrived. The final “yes” belongs to the current request.',
      'I’ll send that request now.')
  },
  {
    title: 'Wait. Seven to eight.', rule:'partial', change:'Whether the words are final',
    prompt: 'The recognizer shows a different hour. Should the assistant replace the original time yet?',
    options:['once','finish','read'],
    A:take([...interrupted,interim(3290,'t1',change)], 'finish',
      'These words can still change. Wait for a final result before changing the hour. Keep the request on hold.',
      null),
    B:take(changed, 'read',
      'The correction is final. Use seven to eight for a new readback. The change itself gives no permission to submit.',
      'Seven to eight instead. Book Studio B for that hour tonight?')
  },
  {
    title: 'Which readback?', rule:'revision', change:'Which offer the playback marker names',
    prompt:'An old readback was interrupted. Does the playback marker match the new offer?',
    options:['read','clarify','once'],
    A:take([...revised, played(6650,'o2'), speech(7060,'t2'),final(7540,'t2','yes','Yes.')], 'once',
      'The completion marker names the new offer. The caller then confirmed seven to eight. Submit that revision only.',
      'I’ll send the request for seven to eight.'),
    B:take([...revised, played(6650,'o1'), speech(7060,'t2'),final(7540,'t2','yes','Yes.')], 'read',
      'That marker refers to the interrupted six o’clock offer. There is no playback confirmation for the new hour.',
      'Just to check. Book Studio B from seven to eight tonight?')
  },
  {
    title:'A late arrival', rule:'late', change:'Which turn owns the final words',
    prompt:'The caller starts speaking twice. Do the final words settle the most recent turn?',
    options:['finish','read','once'],
    A:take([...late,final(6610,'t2','correct','Seven to eight.',later)],'read',
      'The final correction belongs to the newer turn. The prior draft is out of date. Confirm the new hour.',
      'Book Studio B from seven to eight tonight?'),
    B:take([...late,final(6610,'t1','correct','Seven to eight.',later)],'finish',
      'This is a late result for the first turn. The second is still open. Do not talk over it or let an older result rewrite the request.',
      null)
  },
  {
    title:'No, wait.', rule:'brake', change:'Whether the request has already gone out',
    prompt:'A caller changes their mind after “yes.” Can the assistant truthfully promise that nothing went out?',
    options:['change','status','pause'],
    A:take([...ready,...reconsider],'pause',
      'There is no dispatch. The next speech onset already blocked submission. The final stop closes that decision.',
      'I’ve paused. Nothing has been sent.'),
    B:take([...submitted,...reconsider],'status',
      'The request left 360 ms before the caller spoke again. Check that same request. Never imply that a stop undid it.',
      'That request already went out. I’ll check whether it went through.')
  },
  {
    title:'A second yes', rule:'flight', change:'Whether the first request has a confirmed failure',
    prompt:'The caller repeats “yes” after a request went out. Is there a definite result to report?',
    options:['once','report','status'],
    A:take([...submitted,back(5750,'failed'),speech(6420,'t2'),final(6970,'t2','yes','Yes.')],'report',
      'The service gave a definite failure for this request. Explain it. A second “yes” is not approval for a new attempt.',
      'The booking failed. Would you like to start a new request?'),
    B:take([...submitted,back(5750,'unknown'),speech(6420,'t2'),final(6970,'t2','yes','Yes.')],'status',
      'The service timed out. It might already have booked the room. Check the existing request before considering any new one.',
      'I haven’t had an answer yet. I’ll check that request.')
  },
  {
    title:'Two request IDs', rule:'outcome', change:'Which request the service confirmed',
    prompt:'The caller says to wait. A booking result arrives. Can the assistant say the room is booked?',
    options:['status','pause','change'],
    A:take([...submitted,...reconsider,back(6020,'booked','r0')],'status',
      'The result names a different request. The current one is still unresolved. Do not claim it succeeded or was canceled.',
      'I still need to check this request.'),
    B:take([...submitted,...reconsider,back(6020,'booked')],'change',
      'The service confirmed this booking despite the stop. Acknowledge both facts. A change would need its own authorization.',
      'Studio B is booked. Would you like help changing that?')
  },
  {
    title:'The other one', rule:'clarity', change:'Whether there was an earlier unclear reply',
    prompt:'“The other one” might mean another room or another time. How long should the assistant keep asking?',
    options:['human','clarify','read'],
    A:take([...complete,speech(4150),lost(5240,'t1'),speech(8430,'t2'),lost(9540,'t2')],'human',
      'Two turns have now ended with the same ambiguity. Offer a person as a way out of the loop. No handoff has happened yet.',
      'I’m still missing that detail. Would you like to speak with the studio team?'),
    B:take([...complete,speech(8430,'t2'),lost(9540,'t2')],'clarify',
      'This is the first ambiguous reply. Ask one focused question. Leave both existing details unchanged for now.',
      'Do you mean a different room or a different time?')
  }
];
