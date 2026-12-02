// 관리자에서 바꾼 장비 아이콘 반영본(관리자 내보내기 → tools/import-admin-export.py가 만든다). 손으로 고치지 않는다.
// 장비 ID → 배포 경로(public/assets/items/custom/<id>.png, 128px 투명 PNG)·원본 크기·해시. 비어 있으면 기본 아이콘을 쓴다.
import type { BakedItemIcon } from './item-icons.ts';

export const bakedItemIcons: Readonly<Record<string, BakedItemIcon>> = {};
