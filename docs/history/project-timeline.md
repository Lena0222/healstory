# 힐스토리 프로젝트 타임라인

작성일: 2026-12-04  
목적: 언제 무엇을 했는지, 지금 어느 단계인지, 앞으로 뭐가 남았는지 한눈에 본다.

---

## 전체 흐름

```
Phase 0  앱 프로토타입 개발      Oct 1 – Nov 6   ✅ 완료
Phase 1  기획 & 사용자 리서치    Dec 1 – Dec 6   🔄 진행 중 (리서치 완료, PRD 보완 예정)
Phase 2  웹앱 베타 개발·운영     미정            ⬜ 예정
Phase 3  앱 전환 & 출시          미정            ⬜ 예정
```

---

## Phase 0 — 앱 프로토타입 개발 (Oct 1 – Nov 6)

> 기획이 충분하지 않은 상태에서 앱 개발을 먼저 진행했다. 기능 구조, Figma 디자인, 빌드 환경을 갖췄지만 실제 사용자 검증 없이 만든 프로토타입이라 이후 Phase 1에서 방향을 재정비했다.

### Oct 1 — 프로젝트 셋업

| 파일/작업 | 내용 |
|---|---|
| `.expo/`, `tsconfig.json` | Expo + TypeScript 환경 초기화 |
| `metro.config.js` | Metro 번들러 설정 |

### Oct 2 — 기본 앱 구조 + Android 설정

| 파일/작업 | 내용 |
|---|---|
| `package.json`, `app.json` | 의존성 및 앱 설정 (targetSdk 36, SQLCipher, allowBackup false) |
| `android/` | Android 네이티브 프로젝트 생성 |
| `README.md` | 프로젝트 개요 |
| `implementation-status.md` | 구현 완료·미완료 항목 정리 |
| `user-test-checklist.md` | 기기 테스트 체크리스트 |
| `.gitignore` | 보안·빌드 파일 제외 |

**구현된 것**: TypeScript 타입 검사 통과, Android JS/Hermes 번들 생성, 로컬 서버 HTTP 200 확인  
**미구현**: 실제 AI·로그인·클라우드·음성·OCR, SQLCipher 실제 암호화, 기기 테스트

### Oct 2–10 — Figma 디자인

| 작업 | 내용 |
|---|---|
| 기록 채팅 v0.8 | 채팅형 기록 입력 화면 |
| 건강카드 초안 | 내과·산부인과/유방·공통 상세·원문·빈 상태 |
| 390·320dp 시각 검수 | 화면 너비별 레이아웃 확인 |

### Nov 5 — 출시 규칙 정의

| 파일/작업 | 내용 |
|---|---|
| `release-rules.md` | 개인정보·신뢰·접근성 출시 기준 정의 |

### Nov 6 — 디자인 시스템 + 배포 준비 + 에이전트

| 파일/작업 | 내용 |
|---|---|
| `design-system/` (32개 파일) | 컴포넌트·화면 명세, Figma Section 정리 |
| `design.md` | Material 3 기준 전체 디자인 문서 |
| `build.cjs`, `server.cjs` | 웹 빌드·로컬 서버 스크립트 |
| `app/`, `src/`, `dist/`, `dist-android/` | 앱 소스 및 빌드 결과물 |
| `privacy-and-release-actions.md` | 개인정보·보안·법률 체크리스트 |
| `release-roadmap.md` | Google Play 출시 로드맵 (MVP → 출시 단계별) |
| `ui-reviewer.agent.toml` | UI 리뷰 자동화 에이전트 설정 |
| `agents/` | 에이전트 관련 파일 |

---

## Phase 1 — 기획 & 사용자 리서치 (Dec 1 – Dec 4)

> 앱을 먼저 만든 뒤 "무엇을 왜 만드는지"를 다시 검증하는 순서로 진행됐다. 가설을 세우고, 서베이·인터뷰로 검증하고, PRD와 도메인 스토리를 정비했다.

### Dec 1 — 가설·인터뷰·서베이 설계

| 파일 | 내용 |
|---|---|
| `docs/01_hypothesis.md` | 1차 가설 작성: "흩어진 기록 → 새 의사에게 설명 실패" |
| `docs/01_interview.md` | 1차 인터뷰 가이드 (5섹션·20문항, 개인정보 고지 포함) |
| `docs/01_survey.md` | 1차 서베이 설계 (7섹션·Q13, 구글폼 형식) |

**가설 (1차)**: 큰 질환 계기로 기록 시작한 사람은 여러 도구에 기록 중이지만 흩어져 있어 새 의사에게 설명할 때 필요한 정보를 꺼내지 못한다.

### Dec 2 — 가설 2·3차 개정

| 파일 | 내용 |
|---|---|
| `docs/01_hypothesis.md` (업데이트) | 2차: 타깃 확대 (만성질환 → 반복 증상·정기 치료 전반) |
| `docs/01_survey.md` (업데이트) | 서베이 Q1 범위 확장 (새 병원 아닌 정기 방문도 포함) |

**가설 (2차)**: 질병 분류 무관하게 반복 증상·치료 이력이 있는 사람 전반이 타깃. 문제는 "흩어진 기록"과 "병원 기록엔 없고 환자 본인만 아는 경험을 담는 앱 없음" 두 갈래.

**가설 (3차)**: 문제의 중심이 "의사에게 전달 못 함(출력)"에서 "내 몸의 패턴을 나 자신도 파악 못 함(자기 이해)"으로 이동. 최종 문제 정의: "본인의 증상·이력·몸의 반응을 한 곳에 기록하는 방법이 없어서, 내 몸의 패턴을 나 자신도 파악하지 못하고 의사에게도 제대로 전달하지 못한다."

### Dec 3 — 심층 인터뷰 #1

| 파일 | 내용 |
|---|---|
| `docs/심층인터뷰/02_interview_인터뷰이 1.md` | 인터뷰 #1 분석 (대면, 30대 여성, 불면증 치료 중) |

**핵심 발견**:
- 2주 주기 진료에서 기억 공백 → 설명 압박
- Samsung Notes에 메모 써서 "이거 읽어 주세요"라고 직접 건넴
- 기록 자체가 스트레스가 되면 중단됨 (수면 시간 쟀더니 더 불안해져서 그만둠)
- 의사가 아닌 본인이 직접 패턴을 추적해야 원인에 가까워질 수 있다는 체감
- **핵심 욕구**: "내가 2주 동안 어땠는지를 나 스스로도 정확히 알고 싶다"

**가설 검증**: 문제 실재 ✅ / 현재 해결책 불충분 ✅ / 처방에 영향 인식 ✅ / 원인 추적 니즈 ✅

### Dec 5 — 심층 인터뷰 #2·#3 + 페르소나 작성

| 파일 | 내용 |
|---|---|
| `docs/심층인터뷰/02_interview_interviewee-2.md` | 인터뷰 #2 분석 (화상, 30대 여성, 디스크 + 소아과 경험) |
| `docs/심층인터뷰/02_interview_interviewee-3.md` | 인터뷰 #3 분석 (자기 인터뷰, 30대 여성, 복합 이력) |
| `docs/02_persona.md` | 페르소나 2개 작성 (기록 시도형 / 비기록형) |

**핵심 발견 (인터뷰 #2)**:
- 병원 이동할 때 처음부터 설명해야 하는 피로 — 연도를 항상 까먹음
- 통증 1~10 주관성 — 비교 기준이 없으면 현재 상태를 가늠할 수 없음
- 아이를 위한 기록 필요성이 본인보다 더 절박 (항생제 부작용, 복용 기간 추적)
- **새로 발견**: 앱이 있는 줄 몰랐음 — discovery 문제

**핵심 발견 (인터뷰 #3)**:
- 도구 5곳(삼성노트·타임트리·카톡·메모지·사진)에 흩어진 기록 — 한 곳에서 볼 수 없음
- "진짜 내 몸을 알아가는 앱"을 직접 찾아봤는데 없었음 — product gap 확인
- "의사가 추측할 필요가 없어진다" — 힐스토리 가치 명언

### Dec 6 — 심층 인터뷰 #4·#5 + 전체 문서 업데이트

| 파일 | 내용 |
|---|---|
| `docs/심층인터뷰/02_interview_interviewee-4.md` | 인터뷰 #4 분석 (대면, 30대 남성, 고혈압·치과) |
| `docs/심층인터뷰/02_interview_interviewee-5.md` | 인터뷰 #5 분석 (대면, 30대 여성, 편두통·내과·산부인과) |
| `docs/02_persona.md` | 세부 유형 C 추가, 인터뷰이 4·5 반영 |
| `docs/01_domain-story.md` | 논의점 9개로 확장 |

**핵심 발견 (인터뷰 #4 — 고혈압, 남성)**:
- 수치 질환은 사진 한 장으로 충분 — 텍스트 기록 니즈 없음
- 진료 후 사진 삭제 — "지금 보여주기"와 "나중에 비교하기"는 목적이 다름
- 응급 상황 시 부작용·알레르기 정보의 중요성 (지인 아나필락시스 사례)
- 비대면 진료(닥터나우) 사용 중 → 힐스토리와 보완 관계

**핵심 발견 (인터뷰 #5 — 편두통, 여성)**:
- 두통 일기 앱 사용해봤으나 중단 — 증상 심할 때 입력 불가, 의사도 불필요하다고 함
- Apple 건강앱 + 스프레드시트 직접 설계 — 가장 체계적인 기록자
- 약 봉투 사진 → AI 정리 → 의사에게 보여줌 — OCR 기능 현장 검증
- 중복 검사 경험 — 기록 없으면 같은 검사 두 번 받음
- 의사가 말 무시하는 경험 3번 — 기록이 "대화의 근거"여야 함

### Dec 4 — 서베이 분석 + 문서 전체 정비

| 파일 | 내용 |
|---|---|
| `docs/03_survey_analysis.md` | 1차 서베이 15명 분석 완료 |
| `docs/01_prd.md` | PRD 작성 (핵심 흐름·지킬 것 10개·핵심 지표·v1/v2 기능 범위) |
| `docs/01_domain-story.md` | AS-IS + TO-BE 도메인 스토리 (기록·방문 준비·진료·방문 후·초진) |
| `docs/01_interview_momtest.md` | 심층 인터뷰 가이드 전면 개편 (9섹션·Q38, Mom Test 기반) |
| `docs/01_ai-bot-spec.md` | 힐스토리 AI봇 명세 (역할·지킬 것·안 할 것·3가지 질문 흐름) |
| `docs/01_market.md` | 시장 조사 (경쟁 앱 5개 + 심리 연구 5편 + 문제 검증 데이터 10개) |
| `docs/01_decision-history_2026-12-04.md` | 오늘 의사결정 히스토리 |

**서베이 핵심 수치** (15명 응답):
- 93% — 의사에게 건강 상황 설명 경험 있음
- 10/14명 — 증상 시작 시점 말하지 못했다
- 10/14명 — 치료 날짜·기간 기억 안 났다
- 7명 — 아예 기록하지 않음 (나머지도 파편화)
- 10명 — 부작용 약을 머릿속에만 보관
- 12명 — 직관적 입력이 매우 중요 (채팅/음성 방향 근거)
- 8명 — 웨어러블 연동 전혀 중요하지 않음 (만들지 않을 것 확정)

---

## 현재 상태 — 2026-12-06

### 완료된 것

| 영역 | 상태 | 위치 |
|---|---|---|
| 앱 프로토타입 (React Native + Android) | ✅ 빌드 가능, 기기 미검증 | `app/`, `src/`, `android/` |
| Figma 디자인 | ✅ 주요 화면 초안 완료 | `design-system/` |
| 가설 (3차 개정) | ✅ | `docs/01_hypothesis.md` |
| 1차 서베이 (15명) + 분석 | ✅ | `docs/03_survey_analysis.md` |
| 심층 인터뷰 #1~5 분석 | ✅ 5건 완료 | `docs/심층인터뷰/02_interview_interviewee-1~5.md` |
| 페르소나 (2개 유형·3개 세부 변형) | ✅ | `docs/02_persona.md` |
| PRD | ✅ 1차 완료 | `docs/01_prd.md` |
| 도메인 스토리 (AS-IS + TO-BE) | ✅ 논의점 9개 | `docs/01_domain-story.md` |
| AI봇 명세 | ✅ | `docs/01_ai-bot-spec.md` |
| 시장 조사 | ✅ 경쟁앱 + 검증 데이터 | `docs/01_market.md` |
| 심층 인터뷰 가이드 | ✅ 9섹션·Q43 | `docs/01_interview_momtest.md` |
| 의사결정 히스토리 | ✅ | `docs/01_decision-history_2026-12-04.md` |

### 미완료 — 앱 구현

| 항목 | 상태 |
|---|---|
| 실제 AI 연결 (채팅형 기록 입력) | ⬜ |
| 음성 입력 (Whisper API) | ⬜ |
| 로컬 DB (SQLCipher) 실제 구현 | ⬜ |
| 건강카드 화면 구현 | ⬜ |
| 클라우드 저장 / 로그인 | ⬜ |
| 실제 기기 테스트 (Android) | ⬜ |
| OCR·사진 업로드 (v2) | ⬜ |

---

## Phase 2 — 웹앱 베타 개발·운영 (Dec 8 – )

> 앱 출시 전 4주 웹앱으로 먼저 핵심 가치를 검증한다. 서버 비용 없이 텍스트·음성 기반으로 기록 완료율과 건강카드 전환율을 측정한다.

### Dec 8 — 인증 시스템 구축

| 작업 | 내용 |
|---|---|
| 스플래시 화면 | 보라색 배경 + 마스코트 이미지 + 로고. `src/assets/`에 PNG 추가, `server.cjs`·`build.cjs`에 `/assets/*` 정적 경로 추가 |
| 온보딩 | 3슬라이드 일러스트 이미지(onboarding_1~3.png), Figma 좌표 기반 absolute 레이아웃, 도트 인디케이터 |
| 저장 방식 선택 | 클라우드(계정) vs 기기 저장 선택 화면. `storage_mode` localStorage로 관리 |
| 이메일 로그인·회원가입 | 플로팅 라벨 입력 필드 (`FloatInput` 컴포넌트), Figma 버튼 순서 반영 |
| OTP 인증 | 회원가입 후 6자리 코드 입력. `supabase.auth.verifyOtp` + 60초 재전송 쿨다운 |
| 첫 실행 플래그 | `healstory.first_run.done` localStorage 키로 스플래시 → 온보딩 → 로그인 흐름 분기 |

### Dec 8 — Google OAuth 연동

기존 이메일 로그인만 있던 상태에서 Google OAuth를 추가했다.

**진행 과정**

1. **Supabase 설정** — Authentication → Providers → Google 활성화. Google Cloud Console에서 발급받은 클라이언트 ID·시크릿 입력. Supabase가 제공하는 콜백 URL 메모.
2. **Google Cloud Console** — 새 OAuth 2.0 클라이언트 생성. 승인된 리디렉션 URI에 Supabase 콜백 URL 등록. OAuth 동의 화면(consent screen) 별도 구성.
3. **앱 코드** — 로그인 화면에 Google 버튼 추가. `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: 'https://health-record-app-three.vercel.app' } })` 호출.
4. **리디렉션 문제 해결** — Supabase Site URL이 localhost로 설정돼 있어 Google 인증 후 로컬로 돌아오는 문제 발생. Authentication → URL Configuration에서 Site URL을 Vercel 배포 URL로 변경해 해결.

**확인된 제약**

- Google OAuth는 localhost에서 작동하지 않음. 배포된 Vercel URL에서만 동작.
- Supabase 프로젝트 리전이 뭄바이(ap-south-1)로 설정됨 → 추후 서울(ap-northeast-2)로 마이그레이션 필요.

### Dec 8–11 — 웹앱 화면 완성도 개선

| 작업 | 내용 |
|---|---|
| Gemini 클라이언트 직접 호출 | `/api/chat`, `/api/health-card` 서버 의존성 제거. `build.cjs`가 `GEMINI_API_KEY`를 번들에 삽입하므로 Vercel 환경변수 없이도 동작 |
| 마이페이지 Figma 반영 | 라벤더 프로필 카드, 저장 위치 현황, 기록 관리·고객지원 섹션, 로그아웃·회원탈퇴 버튼 |
| 캘린더 정렬 수정 | `width:100%` 추가로 왼쪽 쏠림 해결 |
| TopAppBar 미트볼 버튼 | title `flex:1`로 변경해 우측 정렬 |
| 회원탈퇴 | Supabase `delete_user` RPC 호출. SQL 함수는 사용자가 직접 등록 필요 |

### 남은 리서치

- [x] 심층 인터뷰 5건 완료 (인터뷰이 1~5)
- [ ] PRD 업데이트 — 인터뷰 5건 발견사항 반영 (최소 입력 UX, 중복 검사 추적, OCR v2 우선순위)
- [ ] 음성 입력 선호 여부 별도 검증 (5명 모두 언급 없음)

### 웹앱 MVP 개발

- [ ] PRD 기반 웹앱 범위 확정
- [ ] 텍스트·음성 기록 입력 (AI봇 연결)
- [ ] 기록 → 건강카드 흐름 구현
- [ ] 웹 베타 배포 (4주 운영)

### 베타 운영 후

- [ ] 기록 완료율 측정
- [ ] 건강카드 전환율 측정
- [ ] 2차 서베이 (베타 사용자 대상)
- [ ] PRD 수치 확정 (1차 베타 결과 기반)

---

## Phase 3 — 앱 전환 & Google Play 출시 (예정)

> 웹앱 베타 검증 후 React Native 앱으로 전환·배포. 출시 체크리스트는 `release-roadmap.md`에 있다.

- [ ] 웹앱 → React Native 앱 이식
- [ ] v2 기능 (사진·PDF·OCR) 추가
- [ ] 개인정보처리방침 + 의료기기 해당 여부 식약처 확인
- [ ] Google Play Data safety / Health apps declaration
- [ ] 내부 → 비공개 → 공개 테스트 → 정식 출시

---

## 파일 목록 전체

```
health-record-app/
├── docs/
│   ├── 00_project-timeline.md          ← 이 파일 (2026-12-04)
│   ├── 01_hypothesis.md                 가설 1~3차 (Dec 1~2)
│   ├── 01_interview.md                  1차 인터뷰 가이드 (Dec 1)
│   ├── 01_survey.md                     1차 서베이 설계 (Dec 1~2)
│   ├── 01_market.md                     시장 조사 (Dec 4)
│   ├── 01_prd.md                        PRD (Dec 4)
│   ├── 01_domain-story.md               도메인 스토리 AS-IS+TO-BE (Dec 1→4)
│   ├── 01_interview_momtest.md          심층 인터뷰 가이드 개편 (Dec 4)
│   ├── 01_ai-bot-spec.md                AI봇 명세 (Dec 4)
│   ├── 01_decision-history_2026-12-04.md 오늘 의사결정 히스토리
│   ├── 심층인터뷰/
│   │   ├── 02_interview_interviewee-1.md    심층 인터뷰 #1 (Dec 3, 30대 여성, 불면증)
│   │   ├── 02_interview_interviewee-2.md    심층 인터뷰 #2 (Dec 5, 30대 여성, 디스크)
│   │   ├── 02_interview_interviewee-3.md    심층 인터뷰 #3 (Dec 5, 30대 여성, 복합 이력)
│   │   ├── 02_interview_interviewee-4.md    심층 인터뷰 #4 (Dec 6, 30대 남성, 고혈압)
│   │   └── 02_interview_interviewee-5.md    심층 인터뷰 #5 (Dec 6, 30대 여성, 편두통)
│   ├── 03_survey_analysis.md            1차 서베이 분석 (Dec 4)
│   ├── design-system/                   Figma·디자인 명세 (Nov 6)
│   ├── implementation-status.md         구현 상태 (Oct 2)
│   ├── privacy-and-release-actions.md   개인정보·출시 체크리스트 (Nov 6)
│   ├── release-roadmap.md               Google Play 출시 로드맵 (Nov 6)
│   ├── release-rules.md                 출시 규칙 (Nov 5)
│   └── user-test-checklist.md           기기 테스트 체크리스트 (Oct 2)
├── app/, src/                           앱 소스코드
├── android/                             Android 네이티브 프로젝트
├── design.md                            Material 3 디자인 문서
├── build.cjs, server.cjs                빌드·서버 스크립트
└── ...
```
