// 장비 관리자 설정(v0.29.0)의 순수 규칙: 장비 기본 능력치 편집 검사와 아이콘 그림 안내. 저장(IndexedDB)은 ui/itemAssetStore.ts.
// 바꿀 수 있는 것은 장비마다 기본 능력치(stats)와 아이콘 그림뿐이다. ID·이름·조합식·고유 효과(effect·uniqueStats)·저장 형식은 바꾸지 않는다.
// 능력치 단위는 items.js 그대로(ADPercent 10 = AD +10%, GD 10 = 방어력 +10, CTC 10 = 치명타 확률 +10%p).
import I from './items.js';
import type { CardImageFormat, StoredImage } from './card-settings.ts';

export type ItemStatKey =
  | 'ADPercent'
  | 'APPercent'
  | 'ASPercent'
  | 'HPPercent'
  | 'GD'
  | 'MPGainPercent'
  | 'CTC'
  | 'DOD'
  | 'CTH';
export type ItemStats = Partial<Record<ItemStatKey, number>>;

export interface ItemStatField {
  key: ItemStatKey;
  label: string;
  suffix: string;
}

type ItemDef = {
  id: string;
  kind: 'base' | 'complete';
  name: string;
  stats: ItemStats;
  sourceStats: ItemStats;
  statsText: string;
  recipe?: [string, string];
  effect: string;
};

export const itemStatFields = I.statFields as readonly ItemStatField[];
export const itemStatKeys = I.statKeys as readonly ItemStatKey[];
const def = (id: string) => I.byId(id) as ItemDef | undefined;

export const isItemId = (id: string) => !!def(id);
/** 지금 게임이 쓰는 장비 능력치(원본 + 반영본) */
export const gameItemStats = (id: string): ItemStats | undefined => {
  const d = def(id);
  return d ? { ...d.stats } : undefined;
};
/** 반영본을 합치기 전 원본 능력치 */
export const sourceItemStats = (id: string): ItemStats | undefined => {
  const d = def(id);
  return d ? { ...d.sourceStats } : undefined;
};
export const itemStatsText = (stats: ItemStats): string => I.statsText(stats);

/** 검사: 모르는 키, 숫자가 아님, 음수. 키 → 안내 문구(없으면 통과). 0은 '없음'으로 받아들인다 */
export function checkItemStats(stats: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(stats)) {
    if (!itemStatKeys.includes(k as ItemStatKey)) out[k] = '모르는 능력치';
    else if (typeof v !== 'number' || !Number.isFinite(v)) out[k] = '숫자를 넣어 주세요';
    else if (v < 0) out[k] = '0 이상이어야 합니다';
  }
  return out;
}

/** 0인 키를 빼고 표시 순서로 정리 */
export function normalizeItemStats(stats: ItemStats): ItemStats {
  const out: ItemStats = {};
  for (const k of itemStatKeys) if (stats[k]) out[k] = stats[k];
  return out;
}

const same = (a: ItemStats, b: ItemStats) =>
  JSON.stringify(normalizeItemStats(a)) === JSON.stringify(normalizeItemStats(b));

/** 원본과 다르면 정리한 능력치 전체, 같으면 null(반영본에 넣지 않음) */
export function itemStatsDiff(id: string, stats: ItemStats): ItemStats | null {
  const source = sourceItemStats(id);
  if (!source) return null;
  return same(source, stats) ? null : normalizeItemStats(stats);
}
export const sameItemStats = same;

export interface ItemSettings {
  itemId: string;
  /** null = 지금 게임 값 그대로 */
  stats: ItemStats | null;
  /** null = 지금 게임 아이콘 그대로 */
  iconImage: StoredImage | null;
  /** 관리자에서 반영한 아이콘을 지우고 기본 아이콘(시안 그림 또는 SVG)으로 되돌린다 */
  resetIcon?: boolean;
  updatedAt: number;
}

export const emptyItemSettings = (itemId: string): ItemSettings => ({
  itemId,
  stats: null,
  iconImage: null,
  resetIcon: false,
  updatedAt: 0,
});
export const isEmptyItemSettings = (s: ItemSettings) => !s.stats && !s.iconImage && !s.resetIcon;

/** 아이콘 그림 안내(저장은 막지 않음): 정사각형이 아님, 작음, 투명 배경 없음 */
export function iconWarnings(info: {
  format: CardImageFormat;
  width: number;
  height: number;
  opaqueEdges?: boolean;
}): string[] {
  const out: string[] = [];
  if (Math.abs(info.width / info.height - 1) > 0.02)
    out.push(
      `정사각형이 아닙니다(${info.width}×${info.height}). 칸 가운데에 비율 그대로 들어갑니다.`,
    );
  if (Math.min(info.width, info.height) < 128)
    out.push('128px보다 작아 고해상도 화면에서 흐릴 수 있습니다(128px 이상 권장).');
  if (info.format === 'jpeg' || info.opaqueEdges)
    out.push('배경이 투명하지 않습니다. 슬롯 안에 네모 배경이 보입니다(투명 PNG 권장).');
  return out;
}

export default {
  itemStatFields,
  itemStatKeys,
  isItemId,
  gameItemStats,
  sourceItemStats,
  itemStatsText,
  checkItemStats,
  normalizeItemStats,
  itemStatsDiff,
  sameItemStats,
  emptyItemSettings,
  isEmptyItemSettings,
  iconWarnings,
};
