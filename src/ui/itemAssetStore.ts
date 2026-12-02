// 장비 관리자 저장소(v0.29.0): 장비별 능력치 편집값·아이콘 그림(Blob)을 IndexedDB에 둔다.
// - 카드 꾸미기(autochess-card-assets)·원정 저장·메타 프로필과 다른 데이터베이스(autochess-item-assets)라 서로 영향이 없다.
// - 이 브라우저·이 기기에만 있고 게임에는 바로 쓰지 않는다. 「내보내기」 ZIP을 대화창에 첨부하면 반영본으로 넣어 배포한다.
// - 화면은 useItemAssets()로 목록을 읽고, 저장·삭제 뒤 구독자에게 알린다.
import { useEffect, useState } from 'preact/hooks';
import IS, { type ItemSettings } from '../core/item-settings.ts';

const DB_NAME = 'autochess-item-assets';
const DB_VERSION = 1;
const STORE = 'items'; // keyPath itemId

export class ItemAssetError extends Error {}

function friendly(e: unknown): ItemAssetError {
  const name = (e as { name?: string })?.name;
  if (name === 'QuotaExceededError')
    return new ItemAssetError(
      '브라우저 저장 공간이 부족해 저장하지 못했습니다. 아이콘 그림 크기를 줄여 주세요.',
    );
  if (name === 'SecurityError' || name === 'InvalidStateError')
    return new ItemAssetError(
      '이 브라우저(비공개 모드·저장 차단)에서는 장비 설정을 저장할 수 없습니다.',
    );
  return new ItemAssetError('장비 설정 저장소 오류: ' + ((e as Error)?.message || String(e)));
}

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export interface ItemAssetRepository {
  getAll(): Promise<ItemSettings[]>;
  put(settings: ItemSettings): Promise<void>;
  remove(itemId: string): Promise<void>;
}

/** IndexedDB 저장소 열기(factory는 테스트용으로 바꿀 수 있음) */
export function openItemRepository(
  factory: IDBFactory | undefined = globalThis.indexedDB,
): ItemAssetRepository {
  let db: Promise<IDBDatabase> | null = null;
  const open = () =>
    (db ||= new Promise<IDBDatabase>((resolve, reject) => {
      if (!factory)
        return reject(new ItemAssetError('이 브라우저는 IndexedDB를 지원하지 않습니다.'));
      let r: IDBOpenDBRequest;
      try {
        r = factory.open(DB_NAME, DB_VERSION);
      } catch (e) {
        return reject(friendly(e));
      }
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(STORE))
          r.result.createObjectStore(STORE, { keyPath: 'itemId' });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(friendly(r.error));
      r.onblocked = () =>
        reject(
          new ItemAssetError('다른 탭이 장비 설정 저장소를 쓰고 있습니다. 다른 탭을 닫아 주세요.'),
        );
    }).catch((e) => {
      db = null;
      throw e;
    }));
  const tx = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
    try {
      const t = (await open()).transaction(STORE, mode);
      const result = await request(fn(t.objectStore(STORE)));
      await new Promise<void>((resolve, reject) => {
        t.oncomplete = () => resolve();
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      });
      return result;
    } catch (e) {
      throw e instanceof ItemAssetError ? e : friendly(e);
    }
  };
  return {
    async getAll() {
      const rows = (await tx('readonly', (s) => s.getAll())) as ItemSettings[];
      return rows.filter((r) => r && IS.isItemId(r.itemId));
    },
    async put(settings) {
      if (!IS.isItemId(settings.itemId)) throw new ItemAssetError('없는 장비입니다.');
      if (IS.isEmptyItemSettings(settings)) await tx('readwrite', (s) => s.delete(settings.itemId));
      else await tx('readwrite', (s) => s.put({ ...settings, updatedAt: Date.now() }));
    },
    async remove(itemId) {
      await tx('readwrite', (s) => s.delete(itemId));
    },
  };
}

// ─── 화면 공용 캐시(한 번 읽고, 저장·삭제 때 갱신해 구독자에게 알림) ───
type Snapshot = { ready: boolean; error: string | null; byId: Record<string, ItemSettings> };
let snapshot: Snapshot = { ready: false, error: null, byId: {} };
let repo: ItemAssetRepository | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<(s: Snapshot) => void>();
const emit = (next: Snapshot) => {
  snapshot = next;
  for (const l of listeners) l(snapshot);
};
const repository = () => (repo ||= openItemRepository());

function load() {
  return (loading ||= repository()
    .getAll()
    .then((rows) =>
      emit({ ready: true, error: null, byId: Object.fromEntries(rows.map((r) => [r.itemId, r])) }),
    )
    .catch((e) => emit({ ready: true, error: (e as Error).message, byId: {} })));
}

export const itemAssets = {
  get: () => snapshot,
  async save(settings: ItemSettings) {
    await repository().put(settings);
    const byId = { ...snapshot.byId };
    if (IS.isEmptyItemSettings(settings)) delete byId[settings.itemId];
    else byId[settings.itemId] = { ...settings, updatedAt: Date.now() };
    emit({ ...snapshot, error: null, byId });
  },
  async reset(itemId: string) {
    await repository().remove(itemId);
    const byId = { ...snapshot.byId };
    delete byId[itemId];
    emit({ ...snapshot, error: null, byId });
  },
};

/** 장비 관리자 설정 전체(처음 쓰일 때 IndexedDB에서 읽음) */
export function useItemAssets(): Snapshot {
  const [s, set] = useState(snapshot);
  useEffect(() => {
    listeners.add(set);
    load();
    set(snapshot);
    return () => {
      listeners.delete(set);
    };
  }, []);
  return s;
}
