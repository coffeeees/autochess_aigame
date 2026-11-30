const contexts = new WeakMap();
const sequences = new WeakMap();
function stamp(battle) {
  const sequence = (sequences.get(battle) || 0) + 1;
  sequences.set(battle, sequence);
  return { id: battle.time + ':' + sequence, atMs: Date.now() };
}
/**
 * 상태이상 연출 정보: 로그 문구('이름 · 라벨')의 라벨로 방금 걸리거나 늘어난 상태를 찾아 키와 남은 시간(초)을 남긴다.
 * Battle.addStatus는 상태를 넣은 직후 로그를 남기므로, 같은 라벨 중 가장 늦게 끝나는 것이 방금 것이다. 전투 상태는 읽기만 한다.
 */
function statusVisual(battle, message, extra) {
  const target = battle.units.find((unit) => unit.uid === extra.target);
  const label = String(message).split(' · ').at(-1);
  let status = null;
  for (const s of target?.statuses || [])
    if (s.label === label && (!status || s.expires > status.expires)) status = s;
  return {
    ...stamp(battle),
    ...(target ? { targetPos: target.pos } : {}),
    key: status?.key,
    label,
    duration: status ? Math.max(0, status.expires - battle.time) : 0,
  };
}

/** Battle hooks for vfx-events (see combat/hooks.js for ordering). */
const extension = {
  name: 'vfx-events',
  order: 90,
  around: {
    deal(inner, source, target, amount, type, options = {}) {
      const previous = contexts.get(this);
      contexts.set(this, {
        source,
        target,
        sourcePos: source?.pos,
        targetPos: target?.pos,
        kind: options.kind || 'skill',
        skillVisual: options.skillVisual,
      });
      try {
        return inner(source, target, amount, type, options);
      } finally {
        if (previous) contexts.set(this, previous);
        else contexts.delete(this);
      }
    },
    log(inner, kind, message, extra = {}) {
      if (kind === 'status')
        return inner(kind, message, { ...extra, visual: statusVisual(this, message, extra) });
      if (kind !== 'damage' && kind !== 'evade') {
        const visual = ['heal', 'shield', 'skill', 'summon', 'death', 'chainLightning'].includes(
          kind,
        );
        // 시전은 시전 당시 칸을 남긴다(돌진 스킬은 시전 뒤 바로 움직인다)
        const caster = kind === 'skill' && this.units.find((unit) => unit.uid === extra.source);
        return inner(
          kind,
          message,
          visual
            ? { ...extra, visual: { ...stamp(this), ...(caster ? { sourcePos: caster.pos } : {}) } }
            : extra,
        );
      }
      const context = contexts.get(this);
      const source = this.units.find((unit) => unit.uid === extra.source) || context?.source;
      const target = this.units.find((unit) => unit.uid === extra.target) || context?.target;
      if (!source || !target) return inner(kind, message, extra);
      const sourcePos = context?.source === source ? context.sourcePos : source.pos;
      const targetPos = context?.target === target ? context.targetPos : target.pos;
      const columns = this.config.board.columns;
      const distance =
        Math.abs((sourcePos % columns) - (targetPos % columns)) +
        Math.abs(Math.floor(sourcePos / columns) - Math.floor(targetPos / columns));
      return inner(kind, message, {
        ...extra,
        visual: {
          ...stamp(this),
          source: source.uid,
          sourceId: source.id,
          sourceSummon: !!source.summon,
          sourcePos,
          targetPos,
          skillVisual: context?.skillVisual,
          attackKind: extra.attackKind || context?.kind || 'skill',
          ranged: source.stats.RNG > 1 || distance > 1,
        },
      });
    },
  },
};
/** Register on a Battle class (kept for callers of the old API). */
function install(Battle) {
  Battle.use(extension);
}
const api = {
  extension,
  install,
};

export default api;
