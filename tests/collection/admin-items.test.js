// v0.29.0 기본 장비 아이콘(시안 투명 PNG 5종)과 관리자 「아이템」: 능력치 반영본·편집 규칙·내보내기 v5·가져오기 도구.
// 장비 ID·능력치 원본·조합식·저장 형식은 바뀌지 않아야 한다. 실제 가져오기는 브라우저·로컬에서 확인했다(패치노트 기록).
import { test } from 'vitest';
import a from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import I from '../../src/core/items.js';
import IS from '../../src/core/item-settings.ts';
import { itemIconSvg } from '../../src/ui/art/items.js';
import { itemIconSrc, packagedItemIcons } from '../../src/ui/art/item-icons.ts';
import { bakedItemIcons } from '../../src/ui/art/item-icons.generated.ts';
import itemOverrides from '../../src/core/data/item-stat-overrides.generated.js';
import { buildExportParts } from '../../src/ui/adminExport.ts';
import { adminModules } from '../../src/ui/components/admin/modules.ts';

const pngSize = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20), buf[25]];

test('기본 장비 아이콘: 그림과 맞는 5종만 투명 PNG(128px), 생명의 수정·마나 결정·바람의 깃털과 완성 장비는 SVG 그대로', () => {
  a.deepEqual(Object.keys(packagedItemIcons).sort(), ['IB01', 'IB02', 'IB03', 'IB05', 'IB07']);
  const images = JSON.parse(fs.readFileSync('docs/specs/images.json', 'utf8'));
  for (const [id, icon] of Object.entries(packagedItemIcons)) {
    const file = 'public/' + icon.src;
    a(fs.existsSync(file), file);
    a.deepEqual(pngSize(fs.readFileSync(file)), [128, 128, 6], `${id} 128px RGBA PNG`);
    const record = images[icon.src.replace('assets/', '')];
    a.equal(record.mode, 'icon');
    const source = fs.readFileSync(record.source);
    a.equal(createHash('sha256').update(source).digest('hex'), record.sourceSha256);
    a.equal(pngSize(source)[2], 6, `${id} 원본도 투명 RGBA`);
    // 모든 화면이 쓰는 SVG 틀 안에 그림을 비율 그대로 가운데 맞춰 넣는다
    const svg = itemIconSvg(id);
    a(svg.startsWith('<svg class="item-icon" viewBox="0 0 32 32"'), id);
    a(svg.includes(`<image href="${icon.src}"`) && svg.includes('xMidYMid meet'), id);
  }
  for (const id of ['IB04', 'IB06', 'IB08', ...I.complete.map((c) => c.id)]) {
    if (bakedItemIcons[id]) continue;
    a.equal(itemIconSrc(id), null, id);
    a(!itemIconSvg(id).includes('<image'), `${id} SVG 모양`);
  }
});

test('장비 능력치 반영본: 원본은 sourceStats(열거 안 됨), 바뀐 장비만 stats·statsText가 바뀌고 ID·조합식·고유 효과는 그대로', () => {
  // 표시 문구 규칙은 지금 44종의 문구를 그대로 만든다
  for (const it of I.items)
    a.equal(
      I.statsText(it.sourceStats),
      it.sourceStats === it.stats ? it.statsText : I.statsText(it.sourceStats),
    );
  for (const it of I.items)
    if (!itemOverrides[it.id]) a.equal(I.statsText(it.stats), it.statsText, it.id);
  a(!Object.keys(I.byId('IB01')).includes('sourceStats'), '열거되지 않음(저장·직렬화 모양 그대로)');
  const list = [
    { id: 'IB04', stats: { HPPercent: 15 }, statsText: '최대 HP +15%', effect: '' },
    {
      id: 'IC01',
      stats: { ADPercent: 40 },
      statsText: 'AD +40%',
      effect: '기본 공격 피해 +20%',
      recipe: ['IB01', 'IB01'],
    },
  ];
  I.applyStatOverrides(list, { IB04: { HPPercent: 20, GD: 5, XX: 3, CTC: -1, DOD: '7' } });
  a.deepEqual(list[0].stats, { HPPercent: 20, GD: 5 }, '모르는 키·음수·숫자가 아닌 값은 무시');
  a.equal(list[0].statsText, '최대 HP +20%, GD +5');
  a.deepEqual(list[0].sourceStats, { HPPercent: 15 });
  a.deepEqual(list[1].stats, { ADPercent: 40 }, '다른 장비는 그대로');
  a.deepEqual(list[1].recipe, ['IB01', 'IB01']);
  a.equal(list[1].effect, '기본 공격 피해 +20%');
  // 지금 반영본은 모두 검사를 통과하고 원본과 다르다
  for (const [id, st] of Object.entries(itemOverrides)) {
    a(IS.isItemId(id), id);
    a.deepEqual(IS.checkItemStats(st), {}, id);
    a.notEqual(IS.itemStatsDiff(id, st), null, id);
  }
});

test('장비 편집 규칙: 숫자·0 이상·아는 키만, 0은 없음, 원본과 같으면 반영하지 않음, 아이콘 안내', () => {
  a.deepEqual(IS.checkItemStats({ ADPercent: 12.5, GD: 0 }), {});
  const errors = IS.checkItemStats({ ADPercent: -1, CTC: Number.NaN, MAGIC: 3 });
  a.deepEqual(Object.keys(errors).sort(), ['ADPercent', 'CTC', 'MAGIC']);
  a.deepEqual(IS.normalizeItemStats({ GD: 18, ADPercent: 20, CTC: 0 }), { ADPercent: 20, GD: 18 });
  a.equal(IS.itemStatsDiff('IC05', { GD: 18, ADPercent: 20 }), null, '원본과 같음(순서 무관)');
  a.deepEqual(IS.itemStatsDiff('IC05', { ADPercent: 25, GD: 18 }), { ADPercent: 25, GD: 18 });
  a.equal(IS.itemStatsText({ CTC: 30 }), 'CTC +30%p');
  a.equal(IS.isEmptyItemSettings(IS.emptyItemSettings('IB01')), true);
  a.equal(IS.isEmptyItemSettings({ ...IS.emptyItemSettings('IB01'), resetIcon: true }), false);
  a.deepEqual(IS.iconWarnings({ format: 'png', width: 256, height: 256 }), []);
  a.equal(IS.iconWarnings({ format: 'png', width: 300, height: 200 }).length, 1, '정사각형 아님');
  a.equal(
    IS.iconWarnings({ format: 'jpeg', width: 64, height: 64 }).length,
    2,
    '작고 투명 배경 없음',
  );
  // 관리자 메뉴 「아이템」이 켜져 있다
  a.equal(adminModules.find((m) => m.id === 'items')?.ready, true);
});

test('내보내기 v5: 아이템만 저장해도 만들고, 장비 능력치·아이콘(items/<ID>/icon)·기본 아이콘으로 되돌리기를 담는다', async () => {
  const png = fs.readFileSync('assets-src/images/items/ib02.png');
  const icon = {
    blob: new Blob([png], { type: 'image/png' }),
    format: 'png',
    name: 'staff.png',
    size: png.length,
    width: 1254,
    height: 1254,
  };
  const items = [
    { itemId: 'IC01', stats: null, iconImage: icon, resetIcon: false, updatedAt: 2 },
    {
      itemId: 'IB04',
      stats: { HPPercent: 20, GD: 0 },
      iconImage: null,
      resetIcon: false,
      updatedAt: 1,
    },
    { itemId: 'IB05', stats: null, iconImage: null, resetIcon: true, updatedAt: 3 },
    { itemId: 'IB06', stats: null, iconImage: null, resetIcon: false, updatedAt: 4 },
  ];
  const { parts, manifest } = await buildExportParts([], '0.29.0', { items });
  a.equal(parts.length, 1);
  a.equal(manifest.version, 5);
  a.deepEqual(manifest.modules.characters.cards, []);
  const out = manifest.modules.items.items;
  a.deepEqual(
    out.map((x) => x.itemId),
    ['IB04', 'IB05', 'IC01'],
    'ID 순, 빈 설정(IB06)은 빼고',
  );
  a.deepEqual(out[0].stats, { HPPercent: 20 });
  a.equal(out[1].resetIcon, true);
  a.equal(out[2].iconImage.file, 'items/IC01/icon.png');
  a.equal(out[2].iconImage.sha256, createHash('sha256').update(png).digest('hex'));
  a.equal(out[2].originalName, '광전사의 대검');
  // 잘못된 장비·능력치는 어느 장비·항목인지 알리고 파일을 만들지 않는다
  await a.rejects(
    buildExportParts([], 't', {
      items: [{ itemId: 'IB01', stats: { ADPercent: -5 }, iconImage: null, updatedAt: 0 }],
    }),
    /IB01 ADPercent/,
  );
  await a.rejects(
    buildExportParts([], 't', {
      items: [{ itemId: 'X01', stats: { GD: 1 }, iconImage: null, updatedAt: 0 }],
    }),
  );
});

test('가져오기 도구: v1~v5를 읽고 장비 반영본·아이콘 경로와 같은 검사 규칙을 쓴다', () => {
  const tool = fs.readFileSync('tools/import-admin-export.py', 'utf8');
  for (const s of [
    '(1, 2, 3, 4, 5)',
    'src/core/data/item-stat-overrides.generated.js',
    'src/ui/art/item-icons.generated.ts',
    'src/core/item-settings.ts',
    'assets-src/images/items/custom',
    'public/assets/items/custom',
    'resetIcon',
  ])
    a(tool.includes(s), s);
  for (const [id, icon] of Object.entries(bakedItemIcons)) {
    a(IS.isItemId(id), id);
    a(fs.existsSync('public/' + icon.src.split('?')[0]), icon.src);
  }
});

test('장비 설정 저장소는 카드·원정·메타 저장과 다른 IndexedDB이고, 서버로 보내는 코드가 없으며 게임 화면은 읽지 않는다', () => {
  const src = fs.readFileSync('src/ui/itemAssetStore.ts', 'utf8');
  a(src.includes("DB_NAME = 'autochess-item-assets'"));
  for (const word of ['fetch(', 'XMLHttpRequest', 'localStorage.', 'sessionStorage.'])
    a(!src.includes(word), word);
  // 게임 화면(장비 아이콘·능력치)은 반영본만 쓰고, 이 브라우저의 관리자 저장본은 관리자 화면만 쓴다
  for (const file of ['src/ui/art/items.js', 'src/ui/art/item-icons.ts', 'src/core/items.js'])
    a(!fs.readFileSync(file, 'utf8').includes('itemAssetStore'), file);
});
