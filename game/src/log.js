// Nebula Drift — the mission log: every discovery, trade, wound and wonder,
// written down as it happens with the mission cycle it happened in. The log
// is one of the four things the screenshots must show, and it is how a
// voyage becomes a story instead of a high score.
export function createLog() {
  const entries = [];
  return {
    entries,
    add(text, kind = 'dim') {
      entries.push({ cycle: 0, text, kind });
      if (entries.length > 60) entries.shift();
    },
    stamp(cycle) {
      for (const entry of entries) {
        if (entry.cycle === 0) entry.cycle = Math.max(1, Math.round(cycle));
      }
    },
    clear() {
      entries.length = 0;
    },
  };
}
