// 스킬·상태이상별 픽셀 연출 등록표(순수). 무엇을 그릴지만 정하고, 언제·어디에 그릴지는 timeline.ts가 정한다.
// 스킬은 캐릭터 ID(전투 이벤트의 sourceId)로 찾는다. 소환수의 공격과 기본 공격은 여기를 쓰지 않는다.
// 색: 'trait'이면 시전자 특성 색(plan.ts effectStyle), 문자열이면 그 색, 없으면 시트 원래 색.
import type { VfxId } from '../art/vfx.ts';

export type VfxTint = 'trait' | string;

export interface SkillVfx {
  /** 스킬 피해가 맞은 칸의 적중 연출 */
  hit?: VfxId;
  hitTint?: VfxTint;
  /**
   * 원거리 스킬 피해의 투사체. 없으면 물리는 화살, 마법은 특성 색 마법 탄.
   * null이면 날아가지 않고 바로 맞는다(연쇄·범위 스킬)
   */
  projectile?: VfxId | null;
  projectileTint?: VfxTint;
  /** 시전 연출(없으면 특성 색 마나 폭발) */
  cast?: VfxId;
  castTint?: VfxTint;
  /** 돌진 스킬: 시전 칸(출발 칸)에 반짝임을 남긴다 */
  dash?: boolean;
}

/** 캐릭터별 스킬 연출. 회복·보호막·소환 스킬은 공통 연출(회복 반짝임·보호막·소환 반짝임)을 쓰므로 적지 않는다 */
export const skillVfx: Readonly<Record<string, SkillVfx>> = {
  C01: { projectile: 'arrow', hit: 'fireBurst' }, // 불씨 화살
  C03: { hit: 'doubleSlash', hitTint: 'trait' }, // 그림자 베기
  C04: { hit: 'thrust', hitTint: 'trait' }, // 섬광 찌르기
  C06: { hit: 'slash', hitTint: 'trait' }, // 바람 가르기(2회)
  C08: { projectile: 'magicBolt', projectileTint: '#55baff', hit: 'splash' }, // 심연의 물구슬
  C09: { dash: true, hit: 'bluntHit' }, // 용의 돌진
  C13: { hit: 'snowBurst' }, // 빙결 폭발(대상·인접)
  C14: { hit: 'flurry', hitTint: 'trait' }, // 화염 연타(3회)
  C17: { hit: 'heavyCleave', hitTint: 'trait' }, // 핏빛 참격
  C19: { projectile: 'iceLance', hit: 'snowBurst' }, // 서리 속박
  C21: { hit: 'smite' }, // 타락한 광휘
  C22: { hit: 'bluntHit' }, // 지각 강타
  C25: { projectile: null, hit: 'zap' }, // 연쇄 뇌격
  C26: { hit: 'heavyCleave', hitTint: 'trait' }, // 냉기의 처형
  C27: { projectile: 'arrow', hit: 'acid' }, // 독비 화살
  C28: { dash: true, hit: 'doubleSlash', hitTint: 'trait' }, // 그림자 급습
  C29: { projectile: 'arrow', hit: 'bluntHit' }, // 파쇄 사격
  C31: { dash: true, hit: 'fireBurst' }, // 작열 도약
  C32: { projectile: null, hit: 'tornado' }, // 회오리 폭발
  C33: { projectile: 'magicBolt', projectileTint: 'trait', hit: 'fireBurst' }, // 화염 저주
  C34: { cast: 'healAoe' }, // 생명의 샘(아군 전체 회복)
  C35: { projectile: null, hit: 'acid' }, // 맹독 폭풍
  C36: { hit: 'heavyCleave', hitTint: 'trait' }, // 지맥 절단
  C37: { projectile: null, hit: 'claw', hitTint: 'trait' }, // 붉은 성광
  C40: { hit: 'flurry', hitTint: 'trait' }, // 그림자 연격(4회)
  C41: { projectile: null, hit: 'lightningStrike' }, // 폭뢰 참격
  C42: { projectile: null, hit: 'tornado' }, // 태풍의 문장(적 전체)
  C43: { projectile: null, hit: 'zap' }, // 천둥 백격(6회)
  C44: { dash: true, hit: 'heavyCleave', hitTint: 'trait' }, // 영점 처형
  C45: { projectile: 'arrow', hit: 'tendrils' }, // 멸망의 화살
};

/** 공통 연출 색 */
export const vfxColors = {
  heal: '#8dd5ac',
  shield: '#8ebbea',
  spawn: '#d7c18d',
  burn: '#ff8457',
  curse: '#b18aff',
} as const;

/** 걸린 동안 캐릭터 위에 되풀이해 그리는 상태이상 연출. 능력치 증감(GD −20% 등)은 그리지 않는다 */
export function statusVfx(key: string, label: string): { id: VfxId; tint?: string } | null {
  if (key === 'stun') return { id: 'stunned' };
  if (key === 'root') return { id: 'blizzard' };
  if (key === 'bloodFrenzy') return { id: 'rage' };
  if (key === 'flameCurse' || key === 'doomArrow') return { id: 'flames', tint: vfxColors.curse };
  if (label === '화상') return { id: 'flames', tint: vfxColors.burn };
  if (label === '독' || label === '중독' || label === '맹독 폭풍') return { id: 'toxic' };
  if (label.startsWith('AS −')) return { id: 'slowed' };
  return null;
}
