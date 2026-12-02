// 장비 아이콘 그림 등록표(v0.29.0). 그림이 있는 장비는 그림을, 없는 장비는 art/items.js의 SVG 모양을 그린다.
// 1. 관리자 반영본(item-icons.generated.ts): 관리자에서 바꾼 아이콘. 있으면 가장 먼저 쓴다.
// 2. 기본 장비 시안(AUTOCHESS_BASIC_ITEM_ICONS_CODEX, 2026-12): 장비와 그림이 맞는 5종만.
//    IB04 생명의 수정(시안은 푸른 물방울로 마나와 헷갈림)·IB06 마나 결정·IB08 바람의 깃털(시안 없음, 벨트·망토는 다른 장비)은 SVG 그대로.
// 원본 투명 PNG는 assets-src/images/items/, 배포본은 슬롯 최대 크기(56px)의 2배인 128px 투명 PNG(tools/convert-images.py 'icon').
// 완성 장비 36종은 재료 모양을 겹친 SVG를 그대로 쓴다(관리자에서 그림을 넣은 장비만 그림).
import { bakedItemIcons } from './item-icons.generated.ts';

export interface BakedItemIcon {
  src: string; // 배포 경로(캐시를 피하려고 ?v=해시 포함)
  width: number; // 올린 원본 크기
  height: number;
  /** 같은 그림 판정용: [브라우저 원본, 보낸 파일, 배포본] */
  sha256: string[];
}

/** 기본 장비 시안 아이콘(장비와 맞는 것만) */
export const packagedItemIcons: Readonly<Record<string, { src: string; source: string }>> = {
  IB01: { src: 'assets/items/ib01.png', source: 'icon_sword.png' },
  IB02: { src: 'assets/items/ib02.png', source: 'icon_staff.png' },
  IB03: { src: 'assets/items/ib03.png', source: 'icon_bow.png' },
  IB05: { src: 'assets/items/ib05.png', source: 'icon_chestplate.png' },
  IB07: { src: 'assets/items/ib07.png', source: 'icon_glove.png' },
};

/** 장비 아이콘 그림 경로(없으면 null → SVG 모양) */
export const itemIconSrc = (id: string): string | null =>
  bakedItemIcons[id]?.src ?? packagedItemIcons[id]?.src ?? null;

export const bakedItemIcon = (id: string): BakedItemIcon | undefined => bakedItemIcons[id];
