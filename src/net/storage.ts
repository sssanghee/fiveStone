// localStorage는 사파리 사생활 보호 모드 등에서 막힐 수 있어서 감싸 둠
export const ls = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string | number) { try { localStorage.setItem(k, String(v)); } catch { /* 무시 */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* 무시 */ } },
};
