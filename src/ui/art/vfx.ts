// 전투 픽셀 연출 시트 등록표.
// pixelfx(https://github.com/patch-gg/pixelfx, MIT, 커밋 5294518)의 효과를 스프라이트 시트로 구워 쓴다.
// 다시 굽기: pixelfx 저장소에서 `node tools/render.mjs <효과 id> --sheet` → PNG를 assets-src/images/vfx/에 두고
// `python3 tools/convert-images.py`(무손실 WebP → public/assets/vfx/). 라이선스 사본은 public/assets/vfx/license-pixelfx.txt.
// 시트는 왼쪽 위부터 가로로 프레임을 채운 격자다. anchor는 화면의 기준점(맞은 칸 중심 등)에 놓을 프레임 안 픽셀이다.

export type VfxId = 'hitSpark' | 'poof' | 'critHit' | 'manaBurst';

export interface VfxSheet {
  src: string;
  /** pixelfx 효과 id(출처) */
  source: string;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  frames: number;
  fps: number;
  /** 기준점에 놓을 프레임 안 위치(픽셀) */
  anchor: { x: number; y: number };
  /** 오른쪽을 향해 그린 효과인지(왼쪽으로 칠 때 좌우 반전) */
  facesRight: boolean;
  /** 크기 보정(기본 1). 칸 폭 배율에 곱한 뒤 정수로 반올림한다 */
  scale?: number;
  /** 회색으로 구워 화면에서 색을 입히는 시트인지(시전: 특성 색) */
  tinted?: boolean;
}

export const vfxSheets: Readonly<Record<VfxId, VfxSheet>> = {
  // 근접 기본 공격 적중: 십자 섬광 + 불꽃 튐(0.5초). 맞는 점은 원점에서 20px 위(height 옵션)
  hitSpark: {
    src: 'assets/vfx/hit-spark.webp',
    source: 'impacts/hit-spark',
    frameWidth: 136,
    frameHeight: 80,
    columns: 4,
    frames: 16,
    fps: 30,
    anchor: { x: 44, y: 44 },
    facesRight: true,
  },
  // 사망: 흰 섬광 → 연기 뭉치 → 흩어짐(1.6초). 구름 중심은 원점에서 17px 위
  poof: {
    src: 'assets/vfx/poof.webp',
    source: 'spawn/poof',
    frameWidth: 112,
    frameHeight: 92,
    columns: 7,
    frames: 49,
    fps: 30,
    anchor: { x: 56, y: 63 },
    facesRight: false,
  },
  // 치명타 적중: 톱니 별 섬광 → 고리가 부서지며 불꽃·파편(0.9초). 맞는 점은 원점에서 26px 위
  critHit: {
    src: 'assets/vfx/crit-hit.webp',
    source: 'impacts/crit-hit',
    frameWidth: 216,
    frameHeight: 136,
    columns: 5,
    frames: 28,
    fps: 30,
    anchor: { x: 84, y: 80 },
    facesRight: true,
  },
  // 스킬 시전: 빛이 모였다 터지며 고리와 룬이 퍼짐(1.8초). 회색 팔레트로 구워 특성 색을 입힌다.
  // 고리가 커서 반 크기로 그린다. 중심은 원점에서 28px 위
  manaBurst: {
    src: 'assets/vfx/mana-burst.webp',
    source: 'arcane/mana-burst',
    frameWidth: 208,
    frameHeight: 150,
    columns: 7,
    frames: 55,
    fps: 30,
    anchor: { x: 104, y: 96 },
    facesRight: false,
    scale: 0.5,
    tinted: true,
  },
};

/** 시트 재생 시간(ms, 1배속) */
export const vfxDuration = (id: VfxId) => (vfxSheets[id].frames / vfxSheets[id].fps) * 1000;

/** 칸 폭(화면 px)에 맞춘 정수 배율. 시트 한 픽셀을 화면 몇 픽셀로 그릴지(도트를 선명하게) */
export const vfxPixelScale = (cellWidth: number, factor = 1) =>
  Math.max(1, Math.round((cellWidth / 45) * factor));
