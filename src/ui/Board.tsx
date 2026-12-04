import { useEffect, useRef, useState } from 'react';
import type { Cells } from '../game/types';
import { drawBoard, type DrawOpts } from './draw';

interface Props extends DrawOpts {
  N: number;
  cells: Cells;
  onTap?: (x: number, y: number) => void;
}

export function Board({ N, cells, onTap, ...opts }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);

  // 화면 크기가 바뀌면 다시 그림
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (ref.current) drawBoard(ref.current, N, cells, opts);
  });

  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onTap) return;
    const r = e.currentTarget.getBoundingClientRect(), c = r.width / N;
    const x = Math.floor((e.clientX - r.left) / c), y = Math.floor((e.clientY - r.top) / c);
    if (x >= 0 && y >= 0 && x < N && y < N) onTap(x, y);
  };

  return (
    <div className="bw">
      <canvas ref={ref} data-w={width} onClick={click} aria-label={`${N}×${N} 오목판`} role="img" />
    </div>
  );
}
