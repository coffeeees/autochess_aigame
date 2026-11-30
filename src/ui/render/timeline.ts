// 전투 연출의 시간축 모델. 연출 명령(plan.ts)을 받아 시간에 따라 변하는 그릴 것 목록을 만든다.
// 그리는 방법(PixiJS)과 분리해서, 브라우저 없이 테스트할 수 있다.
// v0.15.18 battle-view.js(숫자·고리·투사체·사망)와 pixel-vfx.js(픽셀 탄·폭발·연쇄 번개)의 동작을 옮겼다.
// 이 모듈은 전투 상태를 바꾸지 않는다. 무작위도 연출 전용 생성기만 쓴다(게임 RNG와 무관).
import {
  type Command,
  type PixelTheme,
  durations,
  effectStyle,
  flightMs,
  numberText,
  pixelLimits,
  pixelMapping,
  pixelThemes,
} from './plan.ts';
import { type VfxId, vfxDuration, vfxSheets } from '../art/vfx.ts';
import { type VfxTint, skillVfx, statusVfx, vfxColors } from './skill-vfx.ts';

/** 화면 좌표의 칸 중심과 칸 크기 */
export interface Point {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ConsumeContext {
  /** uid의 현재 위치(없으면 pos 칸 위치) */
  point(uid: number | undefined, pos: number | undefined): Point;
  /** pos 칸의 위치(픽셀 VFX는 이벤트 당시 칸을 쓴다) */
  cell(pos: number | undefined): Point | undefined;
  speed: number;
  /** 연출 시계(ms, performance.now 기준) */
  now: number;
  /** 벽시계(ms, Date.now). 500ms보다 오래된 이벤트는 그리지 않는다 */
  wallNow: number;
}

interface FloatingNumber {
  text: string;
  tag?: string;
  tone: string;
  x: number;
  y: number;
  lane: number;
  born: number;
  life: number;
}
interface Ring {
  x: number;
  y: number;
  size: number;
  color: string;
  kind: string;
  born: number;
  life: number;
}
interface Glow {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  born: number;
  life: number;
}
interface Bolt {
  from: Point;
  to: Point;
  color: string;
  magic: boolean;
  item: boolean;
  born: number;
  life: number;
}
interface Burst {
  x: number;
  y: number;
  theme: PixelTheme;
  born: number;
  life: number;
  radius: number;
  count: number;
}
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  glow: string;
  born: number;
  life: number;
  tempo: number;
  burst: Burst;
}
interface Shot {
  source: Point;
  target: Point;
  theme: PixelTheme;
  hit: boolean;
  born: number;
  duration: number;
  speed: number;
  onImpact?: () => void;
}
interface Chain {
  source: Point;
  primary: Point;
  targets: Point[];
  landed: boolean;
  born: number;
  flight: number;
  tempo: number;
  speed: number;
  main: boolean;
  hits: boolean[];
  life: number;
}
/** 스프라이트 시트 연출(art/vfx.ts: 근접 불꽃·사망 연기) */
interface SheetFx {
  id: VfxId;
  x: number;
  y: number;
  /** 칸 폭(그릴 배율 기준) */
  size: number;
  flip: boolean;
  /** 색 입히기(회색 시트) */
  tint?: string;
  born: number;
  life: number;
  /** 재생 속도(배속의 제곱근) */
  tempo: number;
  /** 투사체: (x, y)에서 여기까지 life 동안 날아가며 방향으로 회전 */
  to?: { x: number; y: number };
  /** 상태이상: 이 캐릭터를 따라간다 */
  uid?: number;
}
interface SheetOptions {
  flip?: boolean;
  tint?: string;
  to?: Point;
  life?: number;
  uid?: number;
}
interface Job {
  at: number;
  run: () => void;
}

/** 한 프레임에 그릴 것(모두 화면 좌표, 투명도 0~1) */
export interface Frame {
  numbers: {
    text: string;
    tag?: string;
    tone: string;
    x: number;
    y: number;
    alpha: number;
    scale: number;
  }[];
  rings: { x: number; y: number; size: number; color: string; alpha: number }[];
  glows: { x: number; y: number; w: number; h: number; color: string; alpha: number }[];
  bolts: { x: number; y: number; angle: number; color: string; magic: boolean; item: boolean }[];
  /** 픽셀 탄(회색·노랑): 막대 + 심 */
  shots: { x: number; y: number; angle: number; scale: number; bar: string; core: string }[];
  /** 연쇄 번개 비행체 */
  chainBolts: { x: number; y: number; angle: number }[];
  /** 연쇄 번개 줄기(계단 모양 꺾은선) */
  lightning: { points: { x: number; y: number }[] }[];
  /** 부드러운 빛(더하기 혼합) */
  lights: { x: number; y: number; radius: number; color: string; alpha: number }[];
  /** 불투명한 네모 픽셀 */
  pixels: { x: number; y: number; size: number; color: string }[];
  /** 스프라이트 시트 연출: 기준점(x, y), 지금 프레임 번호, 칸 폭, 좌우 반전 */
  sheets: {
    id: VfxId;
    x: number;
    y: number;
    frame: number;
    size: number;
    flip: boolean;
    tint?: string;
    /** 회전(라디안, 투사체) */
    rotation: number;
    /** 이 캐릭터의 지금 위치에 그린다(상태이상). 없으면 x, y */
    uid?: number;
  }[];
  /** 캐릭터별 움직임: 피격 흔들림·돌진·사망 */
  units: Map<number, { dx: number; dy: number; scale: number; bright: number; dying?: number }>;
}

export interface TimelineOptions {
  /** 움직임 줄이기 설정(prefers-reduced-motion) */
  reduced?: () => boolean;
  /** 연출 전용 무작위(0~1). 기본값은 xorshift */
  random?: () => number;
  /** 화면 크기(밖으로 나간 픽셀은 그리지 않음) */
  bounds?: () => { width: number; height: number };
}

const NUMBER_OFFSETS = [-9, 10, -2, 15];

function xorshift(seed: number) {
  let s = seed | 0 || 17;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** 구간 키프레임 보간(offset 오름차순) */
function keyframes(t: number, frames: [number, number][]) {
  for (let i = 1; i < frames.length; i++) {
    const [o1, v1] = frames[i];
    const [o0, v0] = frames[i - 1];
    if (t <= o1) return v0 + (v1 - v0) * ((t - o0) / (o1 - o0 || 1));
  }
  return frames.at(-1)![1];
}

export function createTimeline(options: TimelineOptions = {}) {
  const reduced = options.reduced ?? (() => false);
  const random = options.random ?? xorshift(Date.now());
  const bounds = options.bounds ?? (() => ({ width: Infinity, height: Infinity }));
  let numbers: FloatingNumber[] = [];
  let rings: Ring[] = [];
  let glows: Glow[] = [];
  let bolts: Bolt[] = [];
  let bursts: Burst[] = [];
  let particles: Particle[] = [];
  let shots: Shot[] = [];
  let chains: Chain[] = [];
  let jobs: Job[] = [];
  let sheets: SheetFx[] = [];
  /** 걸려 있는 상태이상 연출(uid:시트) */
  const statuses = new Map<string, SheetFx>();
  const hits = new Map<number, { born: number; life: number }>();
  const lunges = new Map<number, { born: number; life: number; dx: number; dy: number }>();
  const deaths = new Map<number, { at: number; life: number }>();
  const lanes = new Map<number, number>();
  const seen = new Set<string>();
  let speed = 1;

  function accept(c: Command, wallNow: number) {
    if (c.eventId !== undefined) {
      if (seen.has(c.eventId)) return false;
      seen.add(c.eventId);
      if (seen.size > 2048) seen.delete(seen.values().next().value!);
    }
    return c.eventAt === undefined || wallNow - c.eventAt <= 500;
  }

  function burst(p: Point, theme: PixelTheme, kind: 'impact' | 'launch', now: number, sp: number) {
    const impact = kind === 'impact';
    const palette = pixelThemes[theme];
    const count = theme === 'electric' ? (impact ? 28 : 19) : impact ? 22 : 14;
    const scale = Math.max(0.65, Math.min(1.2, (p.w || 90) / 100));
    const tempo = Math.sqrt(sp);
    if (bursts.length >= pixelLimits.bursts) bursts.shift();
    const b: Burst = {
      x: p.x,
      y: p.y,
      theme,
      born: now,
      life: (impact ? 360 : 270) / tempo,
      radius: (impact ? 56 : 40) * scale,
      count,
    };
    bursts.push(b);
    for (let i = 0; i < count; i++) {
      if (particles.length >= pixelLimits.particles) break;
      const angle = random() * Math.PI * 2;
      const velocity = (impact ? 80 : 55) + random() * (impact ? 135 : 95);
      particles.push({
        x: p.x,
        y: p.y,
        vx: Math.cos(angle) * velocity * scale,
        vy: Math.sin(angle) * velocity * scale,
        size: Math.max(2, Math.round((2 + random() * (impact ? 3 : 4)) * scale)),
        color: palette.particles[Math.floor(random() * palette.particles.length)],
        glow: palette.glow,
        born: now,
        life: ((impact ? 145 : 135) + random() * (impact ? 215 : 135)) / tempo,
        tempo,
        burst: b,
      });
    }
  }

  function figure(c: Command & { text?: string; amount?: number }, p: Point, now: number) {
    if (c.target === undefined || !('text' in c)) return;
    const lane = (lanes.get(c.target) || 0) % 4;
    lanes.set(c.target, lane + 1);
    const { width } = bounds();
    const special = (c.critical && (c.amount ?? 0) > 0) || c.kind === 'shield';
    numbers.push({
      text: special
        ? (c.kind === 'shield' ? '+' : '−') + numberText(c.amount ?? 0)
        : (c.text as string),
      tag: special ? (c.kind === 'shield' ? '보호막' : '치명타') : undefined,
      tone: (c as { tone: string }).tone,
      x: Math.max(27, Math.min(width - 27, p.x + NUMBER_OFFSETS[lane])),
      y: Math.max(18, p.y - p.h * 0.48 - lane * 11),
      lane,
      born: now,
      life: durations.number(speed, reduced()),
    });
  }

  function pulse(p: Point, kind: string, color: string, now: number) {
    rings.push({
      x: p.x,
      y: p.y,
      size: p.w * (kind === 'cast' ? 1.4 : 1.1),
      color,
      kind,
      born: now,
      life: durations.ring(speed),
    });
  }

  function impact(c: Command, ctx: ConsumeContext, now: number) {
    if (c.target !== undefined && !deaths.has(c.target) && !reduced())
      hits.set(c.target, { born: now, life: durations.hit(speed) });
    const p = ctx.point(c.target, c.targetPos);
    figure(c, p, now);
    // 치명타: 톱니 별 섬광(crit-hit, 치는 방향으로). 움직임 줄이기에서는 예전 금색 고리
    if (c.critical && (!reduced() || !pixelMapping(c))) {
      if (reduced()) pulse(p, 'critical', '#f4ce71', now);
      else {
        const from = ctx.point(c.source, c.sourcePos);
        sheet('critHit', p, now, { flip: c.source !== c.target && from.x > p.x });
      }
    }
  }

  function skillEffect(c: Command, ctx: ConsumeContext, now: number) {
    const style = effectStyle(c.sourceTrait);
    const p = ctx.point(c.source, c.sourcePos);
    // 시전: 스킬 등록표의 시전 연출, 없으면 특성 색 마나 폭발. 움직임 줄이기에서는 예전 고리
    const skill = c.sourceSummon ? undefined : skillVfx[c.sourceId ?? ''];
    if (reduced()) pulse(p, 'cast', style.color, now);
    else {
      if (skill?.cast) sheet(skill.cast, p, now, { tint: tintOf(skill.castTint, c) });
      else sheet('manaBurst', p, now, { tint: style.color });
      // 돌진 스킬은 출발 칸(시전 당시 칸)에 반짝임
      if (skill?.dash) sheet('sparkle', ctx.cell(c.sourcePos) ?? p, now, { tint: style.color });
    }
    glows.push({
      ...p,
      w: p.w * 1.7,
      h: p.h * 1.7,
      color: style.color,
      born: now,
      life: durations.castGlow(speed),
    });
  }

  function playPixel(
    c: Command,
    source: Point,
    target: Point,
    duration: number,
    now: number,
    onImpact?: () => void,
  ) {
    const mode = pixelMapping(c);
    if (!mode) return;
    if (!mode.flight) {
      burst(target, mode.theme, 'impact', now, speed);
      onImpact?.();
      return;
    }
    burst(source, mode.theme, 'launch', now, speed);
    if (reduced() || shots.length >= pixelLimits.shots) {
      if (mode.hit) {
        burst(target, mode.theme, 'impact', now, speed);
        onImpact?.();
      }
      return;
    }
    shots.push({
      source: { ...source },
      target: { ...target },
      theme: mode.theme,
      hit: mode.hit,
      born: now,
      duration: Math.max(1, duration),
      speed,
      onImpact,
    });
  }

  /** 색 지정 → 실제 색('trait'은 시전자 특성 색) */
  function tintOf(tint: VfxTint | undefined, c: Command) {
    return tint === 'trait' ? effectStyle(c.sourceTrait).color : tint;
  }

  function makeSheet(id: VfxId, p: Point, at: number, o: SheetOptions = {}): SheetFx {
    const tempo = Math.sqrt(speed);
    return {
      id,
      x: p.x,
      y: p.y,
      size: p.w,
      flip: !!o.flip,
      tint: o.tint,
      born: at,
      life: o.life ?? vfxDuration(id) / tempo,
      tempo,
      to: o.to && { x: o.to.x, y: o.to.y },
      uid: o.uid,
    };
  }

  /** 시트 연출 하나(재생 속도는 픽셀 폭발처럼 배속의 제곱근) */
  function sheet(id: VfxId, p: Point, at: number, o: SheetOptions = {}) {
    if (sheets.length >= pixelLimits.sheets) sheets.shift();
    sheets.push(makeSheet(id, p, at, o));
  }

  /** 상태이상이 걸림: 같은 캐릭터·같은 연출이면 끝나는 시간만 늘린다. 전투 시간(초)은 배속으로 나눠 화면 시간으로 */
  function statusEffect(
    c: Command & { key: string; label: string; duration: number },
    ctx: ConsumeContext,
    now: number,
  ) {
    const fx = statusVfx(c.key, c.label);
    if (!fx || c.target === undefined || deaths.has(c.target) || !(c.duration > 0)) return;
    const life = (c.duration * 1000) / speed;
    const key = c.target + ':' + fx.id + ':' + (fx.tint ?? '');
    const old = statuses.get(key);
    if (old) {
      old.life = Math.max(old.life, now - old.born + life);
      return;
    }
    if (statuses.size >= pixelLimits.statuses) return;
    statuses.set(
      key,
      makeSheet(fx.id, ctx.point(c.target, c.targetPos), now, {
        tint: fx.tint,
        life,
        uid: c.target,
      }),
    );
  }

  /** 피해(움직임 줄이기가 아닐 때): 투사체·적중 시트, 돌진, 숫자 */
  function damageEffect(
    c: Extract<Command, { kind: 'damage' }>,
    ctx: ConsumeContext,
    now: number,
    delays: Map<number, number>,
    attacked: Set<number>,
  ) {
    const isAttack = c.attackKind !== 'dot' && c.source !== c.target;
    const skill =
      isAttack && c.attackKind === 'skill' && !c.sourceSummon
        ? skillVfx[c.sourceId ?? '']
        : undefined;
    const basicRanged = isAttack && c.attackKind === 'basic' && c.ranged;
    let to = ctx.point(c.target, c.targetPos);
    let from = ctx.point(c.source, c.sourcePos);
    // 원거리 기본 공격·스킬은 이벤트 당시 칸에서 날아간다(나중에 움직여도 유지)
    if ((basicRanged || skill) && c.eventAt !== undefined) {
      from = ctx.cell(c.sourcePos) ?? from;
      to = ctx.cell(c.targetPos) ?? to;
    }
    const projectile: VfxId | null =
      !isAttack || !c.ranged
        ? null
        : skill && skill.projectile !== undefined
          ? skill.projectile
          : !basicRanged && c.damageType === 'magic'
            ? 'magicBolt'
            : 'arrow';
    const delay = projectile ? flightMs(to.x - from.x, to.y - from.y, speed) : 0;
    if (projectile)
      sheet(projectile, from, now, {
        to,
        life: delay,
        tint: tintOf(
          skill?.projectileTint ?? (projectile === 'magicBolt' ? 'trait' : undefined),
          c,
        ),
      });
    if (isAttack && c.source !== undefined && !attacked.has(c.source)) {
      attacked.add(c.source);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const step = c.ranged ? 4 : Math.min(13, from.w * 0.28);
      lunges.set(c.source, {
        born: now,
        life: durations.lunge(speed),
        dx: (dx / len) * step,
        dy: (dy / len) * step,
      });
    }
    // 적중: 스킬 등록표의 적중 연출, 없으면 픽셀 불꽃(hit-spark). 치명타는 impact()의 crit-hit만
    if (isAttack && c.amount > 0) {
      const flip = from.x > to.x;
      if (skill?.hit) sheet(skill.hit, to, now + delay, { flip, tint: tintOf(skill.hitTint, c) });
      else if (!c.critical) sheet('hitSpark', to, now + delay, { flip });
    }
    if (c.target !== undefined) delays.set(c.target, Math.max(delays.get(c.target) || 0, delay));
    if (delay) jobs.push({ at: now + delay, run: () => impact(c, ctx, now + delay) });
    else impact(c, ctx, now);
  }

  /** 피해(움직임 줄이기): 예전 연출 그대로(픽셀 폭발·근접 고리, 비행 없음) */
  function calmDamage(c: Extract<Command, { kind: 'damage' }>, ctx: ConsumeContext, now: number) {
    const isAttack = c.attackKind !== 'dot' && c.source !== c.target;
    const custom = pixelMapping(c);
    let to = ctx.point(c.target, c.targetPos);
    let from = ctx.point(c.source, c.sourcePos);
    if (custom && c.eventAt !== undefined) {
      from = ctx.cell(c.sourcePos) ?? from;
      to = ctx.cell(c.targetPos) ?? to;
    }
    if (!custom && isAttack && !c.ranged && c.amount > 0 && !c.critical)
      pulse(to, 'slash', effectStyle(c.sourceTrait).color, now);
    if (custom) playPixel(c, from, to, 0, now, () => impact(c, ctx, now));
    else impact(c, ctx, now);
  }

  function die(uid: number, delay: number, now: number, p: Point) {
    for (const [key, fx] of statuses) if (fx.uid === uid) statuses.delete(key);
    if (deaths.has(uid)) return;
    deaths.set(uid, { at: now + delay, life: durations.death(speed, reduced()) });
    // 쓰러지기 시작할 때 연기가 터진다(움직임 줄이기에서는 예전처럼 흐려지기만)
    if (!reduced()) sheet('poof', p, now + delay);
  }

  /** 이번 스냅샷의 연출 명령을 받는다(battle-view.js consume). */
  function consume(commands: Command[], ctx: ConsumeContext, dead: Iterable<number> = []) {
    speed = ctx.speed;
    const now = ctx.now;
    const delays = new Map<number, number>();
    const attacked = new Set<number>();
    for (const c of commands) {
      if (!accept(c, ctx.wallNow)) continue;
      if (c.kind === 'chainLightning') {
        if (c.sourceId !== 'C07' || c.sourceSummon) continue;
        const source = ctx.cell(c.sourcePos) ?? ctx.point(c.source, c.sourcePos);
        const primary = ctx.cell(c.primary.pos) ?? ctx.point(c.primary.uid, c.primary.pos);
        const targets = c.chains.map((t) => ctx.cell(t.pos) ?? ctx.point(t.uid, t.pos));
        const tempo = Math.sqrt(speed);
        if (reduced()) burst(source, 'electric', 'launch', now, speed);
        else sheet('sparkle', source, now, { tint: '#ffe45c' });
        if (reduced()) {
          if (c.primary.landed) burst(primary, 'electric', 'impact', now, speed);
          for (const t of targets) burst(t, 'electric', 'impact', now, speed);
          continue;
        }
        if (chains.length >= pixelLimits.chains) chains.shift();
        chains.push({
          source,
          primary,
          targets,
          landed: !!c.primary.landed,
          born: now,
          flight: 160 / tempo,
          tempo,
          speed,
          main: false,
          hits: [],
          life: 650 / tempo,
        });
        continue;
      }
      if (c.kind === 'damage') {
        if (c.sourceId === 'C07' && c.skillVisual) {
          impact(c, ctx, now);
          continue;
        }
        if (reduced()) calmDamage(c, ctx, now);
        else damageEffect(c, ctx, now, delays, attacked);
      } else if (c.kind === 'heal' || c.kind === 'shield' || c.kind === 'evade') {
        if (c.kind === 'evade' && pixelMapping(c)) {
          const from = ctx.cell(c.sourcePos) ?? ctx.point(c.source, c.sourcePos);
          const to = ctx.cell(c.targetPos) ?? ctx.point(c.target, c.targetPos);
          const flight = flightMs(to.x - from.x, to.y - from.y, speed);
          // 빗나간 화살은 날아가기만 하고 적중 연출은 없다
          if (reduced()) playPixel(c, from, to, flight, now);
          else sheet('arrow', from, now, { to, life: flight });
        }
        const p = ctx.point(c.target, c.targetPos);
        figure(c, p, now);
        if (c.kind !== 'evade') {
          // 회복: 초록 반짝임, 보호막: 빛의 방패. 움직임 줄이기에서는 예전 고리
          if (reduced())
            pulse(p, c.kind, c.kind === 'heal' ? vfxColors.heal : vfxColors.shield, now);
          else if (c.kind === 'heal') sheet('sparkle', p, now, { tint: vfxColors.heal });
          else sheet('shield', p, now);
        }
      } else if (c.kind === 'cast') skillEffect(c, ctx, now);
      else if (c.kind === 'status') {
        if (!reduced()) statusEffect(c, ctx, now);
      } else if (c.kind === 'spawn') {
        const p = ctx.point(c.target, c.targetPos);
        if (reduced()) pulse(p, 'spawn', vfxColors.spawn, now);
        else sheet('sparkle', p, now, { tint: vfxColors.spawn });
      } else if (c.kind === 'death' && c.target !== undefined)
        die(c.target, delays.get(c.target) || 0, now, ctx.point(c.target, c.targetPos));
    }
    for (const uid of dead) die(uid, delays.get(uid) || 0, now, ctx.point(uid, undefined));
  }

  function lightningPath(a: Point, b: Point, elapsed: number, tempo: number, i: number) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const phase = Math.floor((elapsed * tempo) / 42);
    const raw = [{ x: a.x, y: a.y }];
    for (let j = 1; j < 10; j++) {
      const f = j / 10;
      const noise = Math.sin(j * 39 + phase * 71 + i * 121) * 9 * Math.sin(Math.PI * f);
      raw.push({
        x: Math.round(a.x + dx * f - (dy / len) * noise),
        y: Math.round(a.y + dy * f + (dx / len) * noise),
      });
    }
    raw.push({ x: b.x, y: b.y });
    // 계단 모양: 가로로 먼저, 그다음 세로로(pixel-vfx.js drawChains)
    const points = [{ x: Math.round(a.x), y: Math.round(a.y) }];
    for (let j = 1; j < raw.length; j++) {
      points.push({ x: Math.round(raw[j].x), y: Math.round(raw[j - 1].y) });
      points.push({ x: Math.round(raw[j].x), y: Math.round(raw[j].y) });
    }
    return points;
  }

  /** now 시점의 그릴 것. 끝난 연출은 여기서 버린다. */
  function frame(now: number): Frame {
    for (const job of jobs.filter((j) => j.at <= now)) job.run();
    jobs = jobs.filter((j) => j.at > now);
    const small = reduced();
    const out: Frame = {
      numbers: [],
      rings: [],
      glows: [],
      bolts: [],
      shots: [],
      chainBolts: [],
      lightning: [],
      lights: [],
      pixels: [],
      sheets: [],
      units: new Map(),
    };
    const unit = (uid: number) => {
      let u = out.units.get(uid);
      if (!u) out.units.set(uid, (u = { dx: 0, dy: 0, scale: 1, bright: 1 }));
      return u;
    };

    // 연쇄 번개(비행 → 주 대상 폭발 → 50ms 간격으로 다음 대상)
    for (const chain of chains) {
      const age = now - chain.born;
      if (age >= chain.life) continue;
      const t = chain.tempo;
      if (age < chain.flight) {
        const p = age / chain.flight;
        const dx = chain.primary.x - chain.source.x;
        const dy = chain.primary.y - chain.source.y;
        out.chainBolts.push({
          x: Math.round(chain.source.x + dx * p),
          y: Math.round(chain.source.y + dy * p),
          angle: Math.atan2(dy, dx),
        });
      } else if (!chain.main) {
        chain.main = true;
        if (chain.landed)
          sheet('zap', chain.primary, chain.born + chain.flight, {
            flip: chain.source.x > chain.primary.x,
          });
      }
      chain.targets.forEach((target, i) => {
        const start = chain.flight + (i * 50) / t;
        const elapsed = age - start;
        if (elapsed < 0) return;
        if (elapsed >= 70 / t && !chain.hits[i]) {
          chain.hits[i] = true;
          sheet('zap', target, chain.born + start + 70 / t, { flip: chain.primary.x > target.x });
        }
        if (elapsed > 190 / t) return;
        out.lightning.push({ points: lightningPath(chain.primary, target, elapsed, t, i) });
        out.lights.push({ x: target.x, y: target.y, radius: 35, color: '#FFD44E', alpha: 0.3 });
      });
    }
    chains = chains.filter((c) => now - c.born < c.life);

    // 픽셀 탄 도착
    for (const shot of [...shots]) {
      if (now - shot.born < shot.duration) continue;
      shots.splice(shots.indexOf(shot), 1);
      if (shot.hit) {
        burst(shot.target, shot.theme, 'impact', now, shot.speed);
        shot.onImpact?.();
      }
    }
    particles = particles.filter((d) => now - d.born < d.life);
    const surviving = new Map<Burst, number>();
    for (const d of particles) surviving.set(d.burst, (surviving.get(d.burst) || 0) + 1);
    bursts = bursts.filter((b) => surviving.has(b) && now - b.born < b.life);
    for (const b of bursts) {
      const progress = (now - b.born) / b.life;
      out.lights.push({
        x: b.x,
        y: b.y,
        radius: b.radius * (0.4 + progress * 0.9),
        color: pixelThemes[b.theme].glow,
        alpha: 0.7 * (1 - progress) * Math.sqrt(surviving.get(b)! / b.count),
      });
    }
    const { width, height } = bounds();
    for (const d of particles) {
      const age = Math.max(0, ((now - d.born) / 1000) * d.tempo);
      const motion = small ? 0.15 : 1;
      const x = Math.round(d.x + d.vx * age * motion);
      const y = Math.round(d.y + d.vy * age * motion);
      if (x < 0 || y < 0 || x > width || y > height) continue;
      out.lights.push({ x, y, radius: d.size * 2.2, color: d.glow, alpha: 0.18 });
      out.pixels.push({ x, y, size: d.size, color: d.color });
    }
    for (const shot of shots) {
      const progress = Math.min(1, (now - shot.born) / shot.duration);
      const dx = shot.target.x - shot.source.x;
      const dy = shot.target.y - shot.source.y;
      out.shots.push({
        x: Math.round(shot.source.x + dx * progress),
        y: Math.round(shot.source.y + dy * progress),
        angle: Math.atan2(dy, dx),
        scale: Math.max(0.65, Math.min(1.2, (shot.source.w || 90) / 100)),
        bar: pixelThemes[shot.theme].bar,
        core: pixelThemes[shot.theme].core,
      });
    }

    // 스프라이트 시트 연출(시작 전인 것은 기다린다). 반복 시트는 시간으로, 한 번 재생은 진행률로 프레임을 고른다
    const pushSheet = (fx: SheetFx) => {
      if (now < fx.born) return;
      const info = vfxSheets[fx.id];
      const age = now - fx.born;
      const progress = Math.min(1, age / fx.life);
      const frame = info.loop
        ? Math.floor((age / 1000) * info.fps * (info.rate ?? 1) * fx.tempo) % info.frames
        : Math.min(info.frames - 1, Math.floor(progress * info.frames));
      const to = fx.to;
      out.sheets.push({
        id: fx.id,
        x: to ? fx.x + (to.x - fx.x) * progress : fx.x,
        y: to ? fx.y + (to.y - fx.y) * progress : fx.y,
        size: fx.size,
        flip: fx.flip,
        tint: fx.tint,
        rotation: to ? Math.atan2(to.y - fx.y, to.x - fx.x) : 0,
        uid: fx.uid,
        frame,
      });
    };
    sheets = sheets.filter((fx) => now - fx.born < fx.life);
    for (const fx of sheets) pushSheet(fx);
    for (const [key, fx] of statuses) {
      if (now - fx.born >= fx.life) statuses.delete(key);
      else pushSheet(fx);
    }

    // 일반 투사체
    bolts = bolts.filter((b) => now - b.born < b.life);
    for (const b of bolts) {
      const p = Math.max(0, (now - b.born) / b.life);
      out.bolts.push({
        x: b.from.x + (b.to.x - b.from.x) * p,
        y: b.from.y + (b.to.y - b.from.y) * p,
        angle: Math.atan2(b.to.y - b.from.y, b.to.x - b.from.x),
        color: b.color,
        magic: b.magic,
        item: b.item,
      });
    }

    // 피해 숫자(나타남 → 위로 떠오름 → 사라짐)
    numbers = numbers.filter((n) => now - n.born < n.life);
    for (const n of numbers) {
      const t = Math.max(0, (now - n.born) / n.life);
      const side = n.lane % 2 ? 1 : -1;
      if (small) {
        out.numbers.push({ ...n, alpha: 1 - t, scale: 1 });
        continue;
      }
      out.numbers.push({
        text: n.text,
        tag: n.tag,
        tone: n.tone,
        x:
          n.x +
          keyframes(t, [
            [0, 0],
            [0.15, 0],
            [0.68, 8 * side],
            [1, 13 * side],
          ]),
        y:
          n.y +
          keyframes(t, [
            [0, 0],
            [0.15, -8],
            [0.68, -27],
            [1, -47],
          ]),
        alpha: keyframes(t, [
          [0, 0],
          [0.15, 1],
          [0.68, 1],
          [1, 0],
        ]),
        scale: keyframes(t, [
          [0, 0.7],
          [0.15, 1.08],
          [0.68, 1],
          [1, 0.96],
        ]),
      });
    }

    rings = rings.filter((r) => now - r.born < r.life);
    for (const r of rings) {
      const t = Math.max(0, (now - r.born) / r.life);
      out.rings.push({
        x: r.x,
        y: r.y,
        color: r.color,
        size: r.size * (small ? 1 : 0.4 + t),
        alpha: (small ? 0.65 : 0.9) * (1 - t),
      });
    }
    glows = glows.filter((g) => now - g.born < g.life);
    for (const g of glows) {
      const t = Math.max(0, (now - g.born) / g.life);
      const s = small
        ? 1
        : keyframes(t, [
            [0, 0.6],
            [0.3, 1],
            [1, 1.25],
          ]);
      out.glows.push({
        x: g.x,
        y: g.y,
        w: g.w * s,
        h: g.h * s,
        color: g.color,
        alpha: small
          ? 0.45 * (1 - t)
          : keyframes(t, [
              [0, 0],
              [0.3, 0.7],
              [1, 0],
            ]),
      });
    }

    // 캐릭터 움직임
    for (const [uid, h] of hits) {
      const t = (now - h.born) / h.life;
      if (t >= 1) {
        hits.delete(uid);
        continue;
      }
      const u = unit(uid);
      u.bright = keyframes(t, [
        [0, 1.8],
        [0.4, 1.25],
        [1, 1],
      ]);
      u.dx += keyframes(t, [
        [0, -2],
        [0.4, 2],
        [1, 0],
      ]);
    }
    for (const [uid, l] of lunges) {
      const t = (now - l.born) / l.life;
      if (t >= 1) {
        lunges.delete(uid);
        continue;
      }
      const k = keyframes(t, [
        [0, 0],
        [0.35, 1],
        [1, 0],
      ]);
      const u = unit(uid);
      u.dx += l.dx * k;
      u.dy += l.dy * k;
      u.scale *= 1 + 0.06 * k;
    }
    for (const [uid, d] of deaths) {
      const u = unit(uid);
      u.dying = now < d.at ? 0 : Math.min(1, (now - d.at) / d.life);
    }
    return out;
  }

  /** 진행 중인 연출을 모두 지운다(일시정지·화면 크기 변경·전투 종료). 사망 표시는 남긴다. */
  function clear() {
    numbers = [];
    rings = [];
    glows = [];
    bolts = [];
    bursts = [];
    particles = [];
    shots = [];
    chains = [];
    jobs = [];
    sheets = [];
    statuses.clear();
    hits.clear();
    lunges.clear();
    for (const [uid, d] of deaths) deaths.set(uid, { at: -Infinity, life: d.life });
  }

  /** 새 전투를 시작할 때 사망 기록까지 비운다. */
  function reset() {
    clear();
    deaths.clear();
    lanes.clear();
    seen.clear();
  }

  return {
    consume,
    frame,
    clear,
    reset,
    /** 그릴 연출이 남아 있는지 */
    get busy() {
      return (
        numbers.length +
          rings.length +
          glows.length +
          bolts.length +
          particles.length +
          shots.length +
          chains.length +
          jobs.length +
          sheets.length +
          statuses.size +
          hits.size +
          lunges.size >
        0
      );
    },
    /** 사망 연출이 끝난 uid인지(그리지 않아도 됨) */
    gone(uid: number, now: number) {
      const d = deaths.get(uid);
      return !!d && now >= d.at + d.life;
    },
  };
}

export type Timeline = ReturnType<typeof createTimeline>;
