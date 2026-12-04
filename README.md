# 다같이 오목

친구들과 한 판에서 같이 두는 온라인 오목. 최대 4명 개인전·2:2 팀전, AI 대전, 관전, 훈수 히트맵, 이모지 리액션.

## 개발

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 규칙·AI·상태 계산 테스트
npm run build      # 타입 검사 + dist/ 빌드
```

## 구조

```
src/
  game/    순수 로직 (테스트 대상)
    rules.ts     5목 판정, 국룰 33 금지, 판 확장
    ai.ts        AI 수 계산
    state.ts     저장된 방/게임 → 차례·마감·히트맵 등 화면 상태
    roomOps.ts   Firebase 트랜잭션 안에서 쓰는 변환 (착수, 입장, 종료, 훈수)
  net/     Firebase 연결과 앱 동작 (session.ts)
  ui/      React 화면
  audio/   Web Audio 효과음
```

## 배포 (Vercel)

1. GitHub 저장소를 Vercel에서 Import
2. Framework Preset: **Vite** (자동 감지됨). Build Command `npm run build`, Output `dist`
3. 배포 주소가 정해지면 `index.html`의 `og:image`, `twitter:image`를 `https://<주소>/og.png` 절대 주소로 바꾸기 (카톡·디스코드 미리보기용)
