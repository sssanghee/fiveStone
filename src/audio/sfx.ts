// 효과음은 파일 없이 Web Audio로 합성
let AC: AudioContext | null = null;

/** 모바일은 사용자가 한 번 눌러야 소리가 나므로, 아무 탭에서나 불러서 오디오를 깨워둠 */
export function wakeAudio(): AudioContext | null {
  if (!AC) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    AC = new C();
  }
  if (AC.state === 'suspended') void AC.resume();
  return AC;
}

function tone(f: number, t0: number, d: number, type: OscillatorType, vol: number, f2?: number) {
  const a = AC!, o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + d + 0.03);
}

/** 리액션 번호별 효과음 */
export function playSfx(i: number) {
  const a = wakeAudio();
  if (!a) return;
  const t = a.currentTime + 0.02;
  if (i === 0) for (let k = 0; k < 6; k++) tone(k % 2 ? 1320 : 990, t + k * 0.085, 0.07, 'square', 0.07); // 재촉: 띠리띠리띠리
  else if (i === 1) { tone(494, t, 0.32, 'triangle', 0.2, 466); tone(466, t + 0.34, 0.32, 'triangle', 0.2, 440); tone(440, t + 0.68, 0.9, 'triangle', 0.2, 330); } // 슬픔
  else if (i === 2) [784, 988, 784, 988, 1175].forEach((f, k) => tone(f, t + k * 0.07, 0.09, 'triangle', 0.13)); // 웃음
  else if (i === 3) [523, 659, 784, 1047].forEach((f, k) => tone(f, t + k * 0.07, 0.35, 'sine', 0.14)); // 나이스
  else { tone(180, t, 0.32, 'sawtooth', 0.09, 1400); tone(1400, t + 0.3, 0.3, 'square', 0.05, 1100); } // 놀람
}

/** 시간제한 마지막 몇 초 삑 */
export function beep(last: boolean) {
  const a = wakeAudio();
  if (a) tone(last ? 1320 : 880, a.currentTime + 0.01, 0.09, 'sine', 0.12);
}
