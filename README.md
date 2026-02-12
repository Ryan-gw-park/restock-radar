# 🔍 Restock Radar

웹사이트 상품 재입고를 자동으로 감지하고 알림을 보내주는 Chrome 확장 프로그램입니다.

![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-orange?logo=googlechrome&logoColor=white)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-blue)
![License](https://img.shields.io/badge/License-MIT-green)

---

## ✨ 주요 기능

- **범용 웹사이트 지원** — URL만 입력하면 어떤 쇼핑몰이든 모니터링
- **키워드 기반 감지** — 원하는 상품명을 키워드로 등록
- **실시간 알림** — Chrome 알림 + 텔레그램 푸시 메시지
- **스마트 스케줄링** — 시간대별 자동 주기 조절 (피크/일반/야간)
- **자동 더보기 클릭** — "Load More" 버튼 자동 감지 및 클릭
- **절전 방지** — 모니터링 중 PC 절전 모드 자동 차단

## 📦 설치 방법 (1분)

1. [Releases](https://github.com/Ryan-gw-park/restock-radar/releases) 에서 최신 zip 다운로드 후 압축 해제
2. Chrome 주소창에 `chrome://extensions` 입력
3. 우측 상단 **개발자 모드** ON
4. **압축해제된 확장 프로그램을 로드합니다** → 압축 해제한 폴더 선택
5. 주소창 오른쪽 퍼즐 아이콘(🧩) → **Restock Radar** 핀 고정

## 🚀 사용법

### 기본 설정 (3단계)
1. **URL 입력** — 모니터링할 상품 목록 페이지 주소 입력 → URL 저장
2. **키워드 추가** — 찾을 제품명 입력 → + 추가
3. **모니터링 시작** — ▶️ 버튼 클릭

### 텔레그램 알림 (선택)
1. [@BotFather](https://t.me/BotFather)에서 봇 생성 → Bot Token 복사
2. 생성된 봇에게 `/start` 메시지 전송
3. [@userinfobot](https://t.me/userinfobot)에서 Chat ID 확인
4. 익스텐션 설정에 Token과 Chat ID 입력 → 저장

> 텔레그램 설정 없이도 Chrome 알림만으로 사용 가능합니다.

## ⏰ 스케줄 프리셋

| 프리셋 | 피크 타임 | 일반 | 야간 휴식 |
|--------|----------|------|----------|
| **기본** | 1~5분 | 10~38분 | 20:31~07:00 |
| **집중** | 30초~1.5분 | 1~3분 | 23:00~06:00 |
| **여유** | 10~30분 | 30분~1시간 | 22:00~08:00 |
| **24시간** | 2~5분 | 5~10분 | 없음 |
| **커스텀** | 직접 설정 | 직접 설정 | 직접 설정 |

## 🛠️ 기술 스택

- Chrome Extension Manifest V3
- Service Worker (Background)
- Content Script (Programmatic Injection)
- Chrome Storage API
- Telegram Bot API

## ⚠️ 참고사항

- 너무 짧은 모니터링 간격은 사이트에서 차단될 수 있습니다
- SPA(Single Page App) 사이트는 감지율이 낮을 수 있습니다
- PC가 켜져 있고 Chrome이 실행 중이어야 동작합니다

## 📄 License

MIT License
