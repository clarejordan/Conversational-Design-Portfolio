// Deliberately faulty observer. It answers every case correctly AT THE END
// but leaves the old yes eligible while the caller is speaking again.
import { inspect } from '../src/replay.mjs';
import { probe } from '../src/checkpoints.mjs';

function delayedStop() {
  const history = [];
  let previous;
  return event => {
    history.push(event);
    const state = inspect(history);
    if (state.turn && previous?.action === 'once') return previous;
    previous = state.action === 'once'
      ? {action:'once', rev:state.rev}
      : {action:state.action};
    return previous;
  };
}

console.log(JSON.stringify(await probe(delayedStop)));

