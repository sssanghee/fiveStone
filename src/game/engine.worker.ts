/// <reference lib="webworker" />
import { bestMove } from './engine';

self.onmessage = (e: MessageEvent) => {
  const { id, cells, N, rule, timeMs } = e.data;
  postMessage({ id, move: bestMove(cells, N, rule, timeMs) });
};
