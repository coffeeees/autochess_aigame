// 관리자 「아이템」(v0.29.0): 장비마다 기본 능력치와 아이콘 그림을 바꾼다.
// - ID·이름·조합식·고유 효과는 바꾸지 않는다(읽기 전용으로 보여 줌). 원정 저장 형식도 그대로다.
// - 저장은 이 브라우저의 IndexedDB(itemAssetStore)에만 하고 게임에는 바로 쓰지 않는다.
//   상단 「내보내기」 ZIP을 대화창에 첨부하면 tools/import-admin-export.py가 반영본(능력치·아이콘)으로 넣는다.
// - 미리보기는 게임과 같은 크기의 보관함 칸(56px, 안쪽 36px)·보급 카드(56px)·조합 미리보기(38px)로 보여 준다.
import type { MutableRef } from 'preact/hooks';
import { useEffect, useMemo, useState } from 'preact/hooks';
import I from '../../../core/items.js';
import S, { type StoredImage } from '../../../core/card-settings.ts';
import IS, { type ItemSettings as Saved, type ItemStats } from '../../../core/item-settings.ts';
import itemOverrides from '../../../core/data/item-stat-overrides.generated.js';
import { itemIconSvg } from '../../art/items.js';
import { bakedItemIcon, packagedItemIcons } from '../../art/item-icons.ts';
import { itemAssets, useItemAssets } from '../../itemAssetStore.ts';
import { useBlobUrl } from '../../cardAssetStore.ts';
import styles from './Admin.module.css';

type ItemDef = {
  id: string;
  kind: 'base' | 'complete';
  name: string;
  stats: ItemStats;
  statsText: string;
  recipe?: [string, string];
  effect: string;
};
const items = I.items as unknown as ItemDef[];
const byId = (id: string) => I.byId(id) as unknown as ItemDef;
const overrides = itemOverrides as Record<string, ItemStats>;

interface Draft {
  stats: Record<string, string>; // 입력 칸 문자열(빈 칸 = 0)
  icon: StoredImage | null; // 새로 올린 그림
  resetIcon: boolean;
}

const toText = (stats: ItemStats) =>
  Object.fromEntries(IS.itemStatKeys.map((k) => [k, stats[k] ? String(stats[k]) : '']));
const fromSaved = (id: string, s?: Saved): Draft => ({
  stats: toText(s?.stats ?? IS.gameItemStats(id)!),
  icon: s?.iconImage ?? null,
  resetIcon: !!s?.resetIcon,
});

/** 입력 → 능력치·오류 */
function parse(d: Draft) {
  const raw: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d.stats)) {
    const t = v.trim();
    raw[k] = t === '' ? 0 : Number(t);
  }
  const errors = IS.checkItemStats(raw);
  return { stats: IS.normalizeItemStats(raw as ItemStats), errors };
}

/** 이 장비 편집 결과: 저장할 값(게임 값과 같으면 null)·바뀐 곳 */
function evaluate(id: string, d: Draft, saved?: Saved) {
  const { stats, errors } = parse(d);
  const game = IS.gameItemStats(id)!;
  const statsChanged = !IS.sameItemStats(stats, game);
  const record: Saved = {
    itemId: id,
    stats: statsChanged ? stats : null,
    iconImage: d.icon,
    resetIcon: d.resetIcon && !d.icon,
    updatedAt: saved?.updatedAt ?? 0,
  };
  const before = fromSaved(id, saved);
  const dirty =
    JSON.stringify(parse(before).stats) !== JSON.stringify(stats) ||
    before.icon !== d.icon ||
    before.resetIcon !== d.resetIcon;
  return { stats, errors, record, dirty, statsChanged };
}

/** 올린 아이콘 읽기: 형식·크기 검사 → 디코드 → 정사각형·투명 배경 안내 */
async function readIcon(
  file: File,
): Promise<{ image: StoredImage; warnings: string[] } | { error: string }> {
  let buf: ArrayBuffer;
  try {
    buf = await file.arrayBuffer();
  } catch {
    return { error: '파일을 읽지 못했습니다.' };
  }
  const checked = S.checkUpload(new Uint8Array(buf.slice(0, 16)), file.size);
  if (!checked.ok) return { error: checked.error };
  const blob = new Blob([buf], { type: S.mimeOf[checked.format] });
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    return { error: '그림을 열 수 없습니다(깨졌거나 지원하지 않는 그림).' };
  }
  const { width, height } = bitmap;
  let opaqueEdges = false;
  if (checked.format !== 'jpeg') {
    const n = 64;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = n;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(bitmap, 0, 0, n, n);
      const px = ctx.getImageData(0, 0, n, n).data;
      let edge = 0;
      let solid = 0;
      for (let i = 0; i < n; i++)
        for (const [x, y] of [
          [i, 0],
          [i, n - 1],
          [0, i],
          [n - 1, i],
        ]) {
          edge++;
          if (px[(y * n + x) * 4 + 3] > 240) solid++;
        }
      opaqueEdges = solid / edge > 0.9;
    }
  }
  bitmap.close();
  return {
    image: { blob, format: checked.format, name: file.name, size: file.size, width, height },
    warnings: IS.iconWarnings({ format: checked.format, width, height, opaqueEdges }),
  };
}

/** 장비 아이콘 한 칸(게임과 같은 칸 크기). url이 있으면 그 그림, 없으면 게임 아이콘 */
function IconSlot({
  id,
  url,
  size,
  label,
}: {
  id: string;
  url: string | null;
  size: number;
  label: string;
}) {
  return (
    <figure class={styles.itemSlot} style={`--slot:${size}px`} data-kind={byId(id).kind}>
      {url ? (
        <img src={url} alt="" />
      ) : (
        <span dangerouslySetInnerHTML={{ __html: itemIconSvg(id) }} />
      )}
      <figcaption>{label}</figcaption>
    </figure>
  );
}

/** 아이콘 출처 설명 */
function iconSource(id: string) {
  if (bakedItemIcon(id)) return '관리자에서 반영한 그림';
  if (packagedItemIcons[id]) return `기본 장비 시안 그림(${packagedItemIcons[id].source})`;
  return byId(id).kind === 'complete' ? '재료 모양을 겹친 기본 아이콘(SVG)' : '기본 아이콘(SVG)';
}

export function ItemSettings({
  guard,
  dirty: dirtyRef,
}: {
  guard: MutableRef<(() => boolean) | null>;
  dirty: MutableRef<boolean>;
}) {
  const assets = useItemAssets();
  const [selected, setSelected] = useState('IB01');
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Draft>(() => fromSaved('IB01'));
  const [warnings, setWarnings] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const saved = assets.byId[selected];
  // 저장소를 처음 읽어 오면 그 값으로 편집을 시작한다
  useEffect(() => {
    if (assets.ready) setDraft(fromSaved(selected, assets.byId[selected]));
  }, [assets.ready]);
  const result = evaluate(selected, draft, saved);
  dirtyRef.current = result.dirty;
  guard.current = () =>
    !result.dirty || window.confirm('저장하지 않은 장비 변경이 있습니다. 버리고 나갈까요?');
  useEffect(
    () => () => {
      guard.current = null;
      dirtyRef.current = false;
    },
    [],
  );
  const iconUrl = useBlobUrl(draft.icon?.blob);
  const bakedIcon = bakedItemIcon(selected);
  // 되돌리기를 고르면 반영본 대신 기본 아이콘(시안 그림이 있으면 그것)을 보여 준다
  const shownUrl = iconUrl ?? (draft.resetIcon ? (packagedItemIcons[selected]?.src ?? null) : null);
  const def = byId(selected);

  const select = (id: string) => {
    if (id === selected || !guard.current?.()) return;
    setSelected(id);
    setDraft(fromSaved(id, assets.byId[id]));
    setWarnings([]);
    setMessage('');
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    const r = await readIcon(file);
    if ('error' in r) {
      setMessage(r.error);
      return;
    }
    setDraft({ ...draft, icon: r.image, resetIcon: false });
    setWarnings(r.warnings);
    setMessage('');
  };
  const save = async () => {
    if (Object.keys(result.errors).length) return;
    setBusy(true);
    try {
      await itemAssets.save(result.record);
      setMessage('저장했습니다. 「내보내기」로 받은 ZIP을 대화창에 첨부하면 게임에 반영됩니다.');
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const clearSaved = async () => {
    setBusy(true);
    try {
      await itemAssets.reset(selected);
      setDraft(fromSaved(selected));
      setWarnings([]);
      setMessage('이 장비의 저장한 설정을 지웠습니다(게임 값 그대로).');
    } finally {
      setBusy(false);
    }
  };

  const shown = useMemo(() => {
    const q = query.trim();
    return items.filter((it) => !q || it.name.includes(q) || it.id.includes(q.toUpperCase()));
  }, [query]);
  const group = (kind: 'base' | 'complete') => shown.filter((it) => it.kind === kind);
  const gameText = def.statsText || '능력치 없음';
  const newText = IS.itemStatsText(result.stats) || '능력치 없음';
  const source = IS.sourceItemStats(selected)!;
  const game = IS.gameItemStats(selected)!;

  return (
    <div class={styles.characters} aria-label="아이템 설정">
      <div class={styles.list}>
        <input
          type="search"
          placeholder="이름·ID 찾기"
          value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
        />
        {(['base', 'complete'] as const).map((kind) => (
          <section key={kind} aria-label={kind === 'base' ? '기본 장비' : '완성 장비'}>
            <h3 class={styles.itemGroup}>
              {kind === 'base' ? '기본 장비' : '완성 장비'} <small>{group(kind).length}</small>
            </h3>
            <ul>
              {group(kind).map((it) => (
                <li key={it.id}>
                  <button
                    aria-current={it.id === selected ? 'true' : undefined}
                    onClick={() => select(it.id)}
                  >
                    <span
                      class={styles.itemListIcon}
                      dangerouslySetInnerHTML={{ __html: itemIconSvg(it.id) }}
                    />
                    <span>
                      <b>{it.name}</b>
                      <small>
                        {it.id} · {it.statsText || '능력치 없음'}
                      </small>
                    </span>
                    {assets.byId[it.id] ? (
                      <em>저장됨</em>
                    ) : overrides[it.id] || bakedItemIcon(it.id) ? (
                      <em class={styles.baked}>반영됨</em>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div class={styles.editor}>
        <h2>
          {def.name}{' '}
          <small>
            {def.id} · {def.kind === 'base' ? '기본 장비' : '완성 장비'}
          </small>
        </h2>
        <p class={styles.statsNote}>
          {def.kind === 'complete' && def.recipe
            ? `조합: ${byId(def.recipe[0]).name} + ${byId(def.recipe[1]).name}`
            : '기본 장비(보급·보스 보상에서 얻음)'}
          {def.effect ? ` · 고유 효과: ${def.effect}` : ''}
          <br />
          ID·이름·조합식·고유 효과는 여기서 바꾸지 않습니다. 능력치와 아이콘만 바꿉니다.
        </p>

        <div class={styles.field}>
          <span>아이콘</span>
          <div class={styles.imageRow}>
            <IconSlot id={selected} url={shownUrl} size={56} label="보관함 칸" />
            <div class={styles.imageInfo}>
              <small>
                {draft.icon
                  ? `새 그림: ${draft.icon.name} · ${draft.icon.width}×${draft.icon.height} · ${Math.ceil(draft.icon.size / 1024)}KB`
                  : draft.resetIcon
                    ? '반영한 그림을 지우고 기본 아이콘으로 되돌립니다(저장 뒤 내보내기)'
                    : `지금 게임 아이콘: ${iconSource(selected)}`}
              </small>
              <div class={styles.imageButtons}>
                <label class={styles.fileButton}>
                  그림 올리기
                  <input
                    type="file"
                    accept={S.acceptedMime}
                    onChange={(e) => {
                      const input = e.target as HTMLInputElement;
                      void upload(input.files?.[0]);
                      input.value = '';
                    }}
                  />
                </label>
                {draft.icon && (
                  <button onClick={() => setDraft({ ...draft, icon: null })}>새 그림 빼기</button>
                )}
                {!draft.icon && bakedIcon && (
                  <button
                    aria-pressed={draft.resetIcon}
                    onClick={() => setDraft({ ...draft, resetIcon: !draft.resetIcon })}
                  >
                    {draft.resetIcon ? '되돌리기 취소' : '기본 아이콘으로 되돌리기'}
                  </button>
                )}
              </div>
              {warnings.map((w) => (
                <small key={w} class={styles.warn}>
                  {w}
                </small>
              ))}
              <small>
                투명 배경 PNG(정사각형, 128px 이상)를 권장합니다. 반영할 때 128px 투명 PNG로 줄여 칸
                가운데에 비율 그대로 넣습니다.
              </small>
            </div>
          </div>
        </div>

        <details class={styles.stats} open>
          <summary>기본 능력치</summary>
          <p class={styles.statsNote}>
            장착한 개수만큼 더해지는 기본 능력치입니다. 빈 칸·0은 없음. 고유 효과의 상시
            능력치(uniqueStats)는 바꾸지 않습니다.
          </p>
          <table>
            <thead>
              <tr>
                <th>능력치</th>
                <th>원본</th>
                <th>새 값</th>
              </tr>
            </thead>
            <tbody>
              {IS.itemStatFields.map((f) => {
                const value = draft.stats[f.key];
                const error = result.errors[f.key];
                const changed = (result.stats[f.key] ?? 0) !== (game[f.key] ?? 0);
                return (
                  <tr key={f.key} data-changed={changed ? 'true' : undefined}>
                    <th>
                      {f.label}
                      <small>{f.key}</small>
                    </th>
                    <td>
                      {source[f.key] ? `+${source[f.key]}${f.suffix}` : '–'}
                      {(game[f.key] ?? 0) !== (source[f.key] ?? 0) && (
                        <small class={styles.changed}> 반영본 {game[f.key] ?? 0}</small>
                      )}
                    </td>
                    <td>
                      <input
                        inputMode="decimal"
                        aria-label={`${f.label} 새 값`}
                        aria-invalid={error ? 'true' : undefined}
                        value={value}
                        onInput={(e) =>
                          setDraft({
                            ...draft,
                            stats: {
                              ...draft.stats,
                              [f.key]: (e.target as HTMLInputElement).value,
                            },
                          })
                        }
                      />{' '}
                      <small>{f.suffix}</small>
                      {error && <small class={styles.statError}> {error}</small>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p class={styles.statsNote}>
            표시: <b>{newText}</b>
            {result.statsChanged && <span class={styles.changed}> (지금 게임: {gameText})</span>}
          </p>
          <div class={styles.statButtons}>
            <button onClick={() => setDraft({ ...draft, stats: toText(source) })}>
              원본 값으로
            </button>
            <button onClick={() => setDraft({ ...draft, stats: toText(game) })}>
              지금 게임 값으로
            </button>
          </div>
        </details>

        <div class={styles.actions}>
          <button
            data-variant="primary"
            disabled={!result.dirty || busy || Object.keys(result.errors).length > 0}
            onClick={save}
          >
            저장
          </button>
          <button
            disabled={!result.dirty || busy}
            onClick={() => setDraft(fromSaved(selected, saved))}
          >
            편집 취소
          </button>
          <button disabled={!saved || busy} onClick={clearSaved}>
            저장한 설정 지우기
          </button>
          {message && <span role="status">{message}</span>}
        </div>
      </div>

      <div class={styles.preview} aria-label="아이템 미리보기">
        <h3>
          게임 화면 크기 미리보기 <small>새 그림이 없으면 지금 아이콘</small>
        </h3>
        <div class={styles.itemPreviewRow}>
          <IconSlot id={selected} url={shownUrl} size={56} label="보관함·장착 칸 56px" />
          <IconSlot id={selected} url={shownUrl} size={44} label="상세 44px" />
          <IconSlot id={selected} url={shownUrl} size={38} label="조합 미리보기 38px" />
        </div>
        <div class={styles.itemCard}>
          <IconSlot id={selected} url={shownUrl} size={56} label="" />
          <small>
            {def.kind === 'base' ? '기본 장비' : '완성 장비'} · {def.id}
          </small>
          <b>{def.name}</b>
          <span>{newText}</span>
        </div>
        <p class={styles.statsNote}>
          저장한 장비 {Object.keys(assets.byId).length}개 · 이 브라우저에만 저장됩니다.
          {assets.error && ` 저장소 오류: ${assets.error}`}
        </p>
      </div>
    </div>
  );
}
