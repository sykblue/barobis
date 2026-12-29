// 이 기기의 브라우저에 저장하는 값을 React 가 읽을 수 있게 감싼다.
// useSyncExternalStore 와 같이 쓴다. 서버에서 그릴 때는 기본값을 쓰고, 브라우저에서 저장된 값으로 바뀐다.

export type LocalStore<T> = {
  subscribe: (fn: () => void) => () => void;
  get: () => T;
  getServer: () => T;
  /** 저장에 성공하면 true. 브라우저가 저장을 막아 두면 false 이고 값은 창을 닫을 때까지만 남는다 */
  set: (value: T) => boolean;
};

export function createLocalStore<T>(key: string, fallback: T, parse: (raw: unknown) => T): LocalStore<T> {
  let cache = fallback;
  let loaded = false;
  const subs = new Set<() => void>();

  const get = () => {
    if (!loaded) {
      loaded = true;
      try {
        const raw = localStorage.getItem(key);
        cache = raw === null ? fallback : parse(JSON.parse(raw));
      } catch {
        cache = fallback;
      }
    }
    return cache;
  };

  return {
    subscribe(fn) {
      subs.add(fn);
      // 다른 탭에서 바꾼 값도 따라간다
      const onStorage = (e: StorageEvent) => { if (e.key === key) { loaded = false; fn(); } };
      window.addEventListener("storage", onStorage);
      return () => { subs.delete(fn); window.removeEventListener("storage", onStorage); };
    },
    get,
    getServer: () => fallback,
    set(value) {
      cache = value;
      loaded = true;
      let ok = true;
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { ok = false; }
      subs.forEach((fn) => fn());
      return ok;
    },
  };
}
