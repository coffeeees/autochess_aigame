// 전투 픽셀 연출 시트를 pixelfx(https://github.com/patch-gg/pixelfx, MIT)에서 굽는다.
// 목록은 docs/specs/vfx-bake.json. 결과: assets-src/images/vfx/<이름>.png(원본) + src/ui/art/vfx-sheets.generated.ts(시트 정보).
// 그다음 `python3 tools/convert-images.py`가 public/assets/vfx/<이름>.webp(무손실)를 만든다.
//
//   node tools/bake-vfx.mjs --pixelfx ../pixelfx            전부
//   node tools/bake-vfx.mjs --pixelfx ../pixelfx heal zap   이름을 골라서(시트 정보 파일은 전부 다시 씀)
//
// 목록 항목: name(에셋 이름, 소문자·하이픈), id(VfxId, 코드에서 부르는 이름), fx(pixelfx 효과 id), opts(효과 옵션),
// gray(true면 회색 팔레트로 구워 화면에서 tint), fps, maxSeconds(앞부분만), anchor("centroid" 또는 원점 기준 [dx, dy]),
// scale(칸 배율 보정), rate(재생 속도 배율), loop(반복 시트), facesRight(오른쪽을 향한 효과), note(설명)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const at = args.indexOf('--pixelfx');
if (at < 0) {
  console.error('사용법: node tools/bake-vfx.mjs --pixelfx <pixelfx 저장소 경로> [이름...]');
  process.exit(1);
}
const PFX = path.resolve(args[at + 1]);
const only = args.filter((a, i) => i !== at && i !== at + 1);
const lib = await import(pathToFileURL(path.join(PFX, 'tools/lib/fxlib.mjs')).href);
const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/specs/vfx-bake.json'), 'utf8'));

// 회색 팔레트(어두움 → 밝음). 효과가 받는 색 수에 맞춰 늘이거나 줄인다
const GRAY = [
  '#1c1c1c',
  '#3a3a3a',
  '#5c5c5c',
  '#808080',
  '#a4a4a4',
  '#c8c8c8',
  '#e8e8e8',
  '#ffffff',
];
const grayOf = (n) =>
  Array.from(
    { length: n },
    (_, i) => GRAY[Math.round((i * (GRAY.length - 1)) / Math.max(1, n - 1))],
  );

/** 효과의 기본 옵션 중 색 배열을 모두 회색으로 바꾼다(불꽃·먼지 색까지) */
function grayOptions(defaults) {
  const out = {};
  for (const [k, v] of Object.entries(defaults)) {
    if (Array.isArray(v) && v.every((c) => typeof c === 'string' && c.startsWith('#')))
      out[k] = grayOf(v.length);
    else if (typeof v === 'string' && v.startsWith('#')) out[k] = '#a4a4a4';
  }
  return out;
}

/** 모든 프레임의 알파 가중 중심(프레임 좌표) */
function centroid(frames, w, h) {
  let sx = 0;
  let sy = 0;
  let sa = 0;
  for (const f of frames)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const a = f.clear[(y * w + x) * 4 + 3];
        sx += x * a;
        sy += y * a;
        sa += a;
      }
  return sa ? { x: Math.round(sx / sa), y: Math.round(sy / sa) } : { x: w >> 1, y: h >> 1 };
}

const results = {};
const outDir = path.join(ROOT, 'assets-src/images/vfx');
fs.mkdirSync(outDir, { recursive: true });
const commit = spec.pixelfxCommit;
for (const item of spec.sheets) {
  const fx = await lib.loadEffect(item.fx, path.join(PFX, 'src/fx'));
  const options = { ...(item.gray ? grayOptions(fx.meta.options) : {}), ...(item.opts ?? {}) };
  const r = lib.renderFrames(fx, { fps: item.fps, bg: 'none', actor: false, options });
  if (item.maxSeconds) {
    const keep = Math.max(1, Math.round(item.maxSeconds * r.fps));
    r.frames = r.frames.slice(0, keep);
    r.n = r.frames.length;
  }
  const [ox, oy] = fx.meta.origin;
  const anchor =
    item.anchor === 'centroid' || !item.anchor
      ? centroid(r.frames, r.w, r.h)
      : { x: ox + item.anchor[0], y: oy + item.anchor[1] };
  const sheet = lib.spriteSheet(fx, r, item.name);
  const meta = sheet.json.meta.pixelfx;
  results[item.id] = {
    src: `assets/vfx/${item.name}.webp`,
    source: item.fx,
    frameWidth: r.w,
    frameHeight: r.h,
    columns: meta.columns,
    frames: r.frames.length,
    fps: r.fps,
    anchor,
    facesRight: !!item.facesRight,
    ...(item.scale ? { scale: item.scale } : {}),
    ...(item.rate ? { rate: item.rate } : {}),
    ...(item.loop ? { loop: true } : {}),
    ...(item.gray ? { tinted: true } : {}),
  };
  if (!only.length || only.includes(item.name)) {
    fs.writeFileSync(path.join(outDir, item.name + '.png'), sheet.png);
    console.log(
      `${item.name}: ${item.fx} ${r.frames.length}프레임 ${r.w}×${r.h} 기준점 ${anchor.x},${anchor.y}`,
    );
  }
}

const lines = [
  '// tools/bake-vfx.mjs가 만든 파일이다. 손으로 고치지 말고 docs/specs/vfx-bake.json을 고친 뒤 다시 굽는다.',
  `// 출처: pixelfx(https://github.com/patch-gg/pixelfx, MIT) 커밋 ${commit}`,
  '',
  `export const bakedVfx = ${JSON.stringify(results, null, 2)} as const;`,
  '',
];
fs.writeFileSync(path.join(ROOT, 'src/ui/art/vfx-sheets.generated.ts'), lines.join('\n'));
