import { audit } from './checkpoints.mjs';
import { queries } from './queries.mjs';

// Reduce observations to fixed test IDs, times, action codes and guide names.
// The local reader only needs the guide names. Do not give it the input.
export function planReview(rows) {
  if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== 'object' ||
    Object.keys(row).some(k => k !== 'id' && k !== 'steps'))) {
    throw new Error('Use only the id and steps from the synthetic exercise');
  }
  const {terminal, checkpoints, unsafe, missed, differences} = audit(rows);
  const findings = differences.map(diff => {
    // A stale revision is an error even if a fresh offer just played correctly.
    const guide = diff.reason === 'wrong revision' ? 'revision' : diff.guide;
    if (guide !== null && !Object.hasOwn(queries, guide)) throw new Error('Unmapped guide');
    return {...diff, guide};
  });
  const wanted = [...new Set(findings.map(d => d.guide).filter(Boolean))];
  return {
    score:{finalAnswers:terminal.correct, calls:terminal.cases, checkpoints,
      unsafe, missed, differences:findings.length},
    findings, wanted
  };
}

