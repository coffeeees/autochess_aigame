// 전투 픽셀 연출 시트 등록표.
// pixelfx(https://github.com/patch-gg/pixelfx, MIT)의 효과를 스프라이트 시트로 구워 쓴다. 라이선스 사본은 public/assets/vfx/license-pixelfx.txt.
// 목록은 docs/specs/vfx-bake.json, 굽기는 `node tools/bake-vfx.mjs --pixelfx <pixelfx 경로>` → `python3 tools/convert-images.py`.
// 시트 정보(프레임 크기·수·기준점)는 굽기 도구가 vfx-sheets.generated.ts에 쓴다.
// 시트는 왼쪽 위부터 가로로 프레임을 채운 격자다. anchor는 화면의 기준점(맞은 칸 중심 등)에 놓을 프레임 안 픽셀이다.
import { bakedVfx } from './vfx-sheets.generated.ts';

export type VfxId = keyof typeof bakedVfx;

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
  anchor: { readonly x: number; readonly y: number };
  /** 오른쪽을 향해 그린 효과인지(왼쪽으로 칠 때 좌우 반전, 투사체는 날아가는 방향으로 회전) */
  facesRight: boolean;
  /** 크기 보정(기본 1). 칸 폭 배율에 곱한 뒤 정수로 반올림한다 */
  scale?: number;
  /** 재생 속도 배율(기본 1). 긴 효과를 오토체스 템포에 맞춘다 */
  rate?: number;
  /** 반복 시트(투사체·상태이상). 정해진 시간 동안 되풀이한다 */
  loop?: boolean;
  /** 회색으로 구워 화면에서 색을 입히는 시트인지 */
  tinted?: boolean;
}

export const vfxSheets: Readonly<Record<VfxId, VfxSheet>> = bakedVfx;

/** 시트 한 번 재생 시간(ms, 1배속, 재생 속도 배율 반영) */
export const vfxDuration = (id: VfxId) =>
  ((vfxSheets[id].frames / vfxSheets[id].fps) * 1000) / (vfxSheets[id].rate ?? 1);

/** 칸 폭(화면 px)에 맞춘 정수 배율. 시트 한 픽셀을 화면 몇 픽셀로 그릴지(도트를 선명하게) */
export const vfxPixelScale = (cellWidth: number, factor = 1) =>
  Math.max(1, Math.round((cellWidth / 45) * factor));
