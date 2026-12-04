import { COLORS } from '../game/constants';
import type { Last } from '../game/state';
import type { Cells, XY } from '../game/types';

export interface DrawOpts {
  last?: Last | null;
  /** 반투명 미리보기 돌 */
  sel?: { x: number; y: number } | null;
  selP?: number;
  /** 5목 줄 강조 */
  line?: XY[] | null;
  /** 33 금지 자리 (빨간 ×) */
  ban?: XY[] | null;
  /** 훈수 히트맵 */
  heat?: { x: number; y: number; c: number }[] | null;
}

export function drawBoard(cv: HTMLCanvasElement, N: number, cells: Cells, o: DrawOpts) {
  const W = cv.clientWidth || 300, dpr = window.devicePixelRatio || 1;
  cv.width = W * dpr;
  cv.height = W * dpr;
  const g = cv.getContext('2d')!;
  g.scale(dpr, dpr);
  const c = W / N, h = c / 2;

  g.fillStyle = '#dcb35c';
  g.fillRect(0, 0, W, W);
  g.strokeStyle = '#5b4320';
  g.lineWidth = 1;
  for (let i = 0; i < N; i++) {
    g.beginPath();
    g.moveTo(h, h + i * c); g.lineTo(W - h, h + i * c);
    g.moveTo(h + i * c, h); g.lineTo(h + i * c, W - h);
    g.stroke();
  }
  const star = [3, N >> 1, N - 4];
  g.fillStyle = '#5b4320';
  for (const a of star) for (const b of star) { g.beginPath(); g.arc(h + a * c, h + b * c, Math.max(2, c * 0.1), 0, 7); g.fill(); }

  const stone = (x: number, y: number, p: number, alpha: number) => {
    const cx = h + x * c, cy = h + y * c, r = c * 0.45;
    g.globalAlpha = alpha;
    const gr = g.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
    gr.addColorStop(0, p === 1 ? '#ffffff' : 'rgba(255,255,255,.55)');
    gr.addColorStop(0.25, COLORS[p]);
    gr.addColorStop(1, COLORS[p]);
    g.fillStyle = gr;
    g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1; g.stroke();
    g.globalAlpha = 1;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const p = cells[y * N + x]; if (p >= 0) stone(x, y, p, 1); }
  if (o.sel && cells[o.sel.y * N + o.sel.x] === -1) stone(o.sel.x, o.sel.y, o.selP ?? 0, 0.5);
  if (o.last) {
    g.fillStyle = o.last.p === 1 ? '#c8402f' : '#ffd24a';
    g.beginPath(); g.arc(h + o.last.x * c, h + o.last.y * c, c * 0.14, 0, 7); g.fill();
  }
  if (o.ban) for (const [x, y] of o.ban) {
    const cx = h + x * c, cy = h + y * c, r = c * 0.18;
    g.strokeStyle = 'rgba(200,40,40,.75)';
    g.lineWidth = Math.max(1.5, c * 0.07);
    g.beginPath();
    g.moveTo(cx - r, cy - r); g.lineTo(cx + r, cy + r);
    g.moveTo(cx + r, cy - r); g.lineTo(cx - r, cy + r);
    g.stroke();
  }
  if (o.heat?.length) {
    // 많이 찍힌 칸일수록 진하고 크게
    const mx = Math.max(...o.heat.map((v) => v.c));
    for (const v of o.heat) {
      if (cells[v.y * N + v.x] !== -1) continue;
      const k = v.c / mx, cx = h + v.x * c, cy = h + v.y * c;
      g.fillStyle = `rgba(255,110,0,${0.25 + 0.55 * k})`;
      g.beginPath(); g.arc(cx, cy, c * (0.28 + 0.2 * k), 0, 7); g.fill();
      g.strokeStyle = 'rgba(120,40,0,.7)'; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#fff';
      g.font = `700 ${Math.max(9, c * 0.42)}px "Noto Sans KR",sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(v.c), cx, cy + 1);
    }
  }
  if (o.line) {
    g.strokeStyle = '#ff2d55';
    g.lineWidth = Math.max(2, c * 0.1);
    for (const [x, y] of o.line) { g.beginPath(); g.arc(h + x * c, h + y * c, c * 0.46, 0, 7); g.stroke(); }
  }
}
