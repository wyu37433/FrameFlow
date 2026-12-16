// The client previews the same algorithm that the server runs under its admission lock.
export function plan(accounts, tasks) {
  const pool = accounts
    .filter((a) => a.state === "ready")
    .map((a) => ({
      id: a.id,
      voices: a.voices,
      load: a.pending ?? 0,
      turn: a.turn ?? 0,
    }));
  const allowed = (a, t) =>
    !t.speaker ||
    a.voices?.some((v) => v.key === t.speaker.key && v.name === t.speaker.name);
  const byId = new Map(pool.map((a) => [a.id, a]));
  let turn = Math.max(0, ...pool.map((a) => a.turn));
  // Reserve all pins first. A later pin must count when assigning earlier auto shots.
  for (const t of tasks) {
    const fixed = byId.get(t.account);
    if (fixed && allowed(fixed, t)) fixed.load++;
  }
  return tasks.map((t, i) => {
    let target = byId.get(t.account);
    if (target && !allowed(target, t)) return null;
    if (!t.account) {
      for (let k = 0; k < pool.length; k++) {
        const a = pool[((t.index ?? i) + k) % pool.length];
        if (!allowed(a, t)) continue;
        if (
          !target ||
          a.load < target.load ||
          (a.load === target.load && a.turn < target.turn)
        )
          target = a;
      }
      if (target) target.load++;
    }
    if (!target) return null;
    target.turn = ++turn;
    return target.id;
  });
}
