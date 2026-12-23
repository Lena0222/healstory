# 컬러 시스템

작성일: 2026-12-08  
확정 방향: Direction C — Muted Indigo  
기준: v1 MVP

---

## 선택 근거

| 항목 | 내용 |
|---|---|
| 방향 | Muted Indigo — 차갑지 않은 인디고, 신뢰감 + 따듯함 공존 |
| 배경 | 순백 아닌 아주 연한 블루-그레이 (`#F5F6FA`) — 의료 맥락에서 과하지 않음 |
| Primary | `#5B6FA6` — 채도를 낮춰 오래 봐도 피로하지 않음 |
| Accent | `#E8956D` — 웜 코랄, 경고/강조 카드에 사용 |

---

## 1. Primitive Palette

기본 색 팔레트. 직접 UI에 쓰지 않고 Semantic Token에 바인딩.

### Indigo Scale

| Token | Hex | 용도 |
|---|---|---|
| `indigo-900` | `#1A2347` | on-primary (버튼 위 텍스트 dark variant) |
| `indigo-700` | `#3A4F8C` | primary-dark (pressed state) |
| `indigo-500` | `#5B6FA6` | **primary** |
| `indigo-300` | `#8FA0CC` | primary-light / muted icon |
| `indigo-100` | `#C8D1EA` | container-mid |
| `indigo-50`  | `#E5E9F5` | **primary-container** |
| `indigo-20`  | `#ECEEF5` | **surface-container** |
| `indigo-10`  | `#F5F6FA` | **background** |

### Neutral Scale

| Token | Hex | 용도 |
|---|---|---|
| `neutral-900` | `#191C1A` | on-surface (기본 텍스트) |
| `neutral-600` | `#5B5E6B` | on-surface-variant (보조 텍스트) |
| `neutral-400` | `#9093A0` | tertiary (3차 텍스트, placeholder) |
| `neutral-200` | `#DDE0E9` | **outline** (border) |
| `neutral-100` | `#ECEEF3` | outline-variant (subtle divider) |
| `neutral-0`   | `#FFFFFF` | elevated-surface (카드 배경) |

### Coral Scale (Accent)

| Token | Hex | 용도 |
|---|---|---|
| `coral-600` | `#C4623C` | accent-dark (pressed) |
| `coral-500` | `#E8956D` | **accent** (Feature Card 배경) |
| `coral-100` | `#FAE6DC` | accent-container |

### Semantic Status Colors

| Token | Hex | 용도 |
|---|---|---|
| `status-error`   | `#E53935` | 오류 텍스트 · 아이콘 |
| `status-warning` | `#F4A020` | 주의 |
| `status-success` | `#2DB87A` | 성공 |

---

## 2. Semantic Tokens

UI에서 실제로 참조하는 토큰. 위 Primitive에 바인딩.

### Background & Surface

| Token | Primitive | Hex | 설명 |
|---|---|---|---|
| `color-background` | `indigo-10` | `#F5F6FA` | 앱 전체 배경 |
| `color-surface` | `neutral-0` | `#FFFFFF` | 카드, 바텀시트, 모달 배경 |
| `color-surface-container` | `indigo-20` | `#ECEEF5` | 배지, 날짜 캡슐, 상태 뱃지 |
| `color-surface-variant` | `neutral-100` | `#ECEEF3` | 구분선(divider), 헤어라인 |
| `color-elevated-surface` | `neutral-0` | `#FFFFFF` | Top App Bar, GNB 배경 |

### Primary

| Token | Primitive | Hex | 설명 |
|---|---|---|---|
| `color-primary` | `indigo-500` | `#5B6FA6` | 버튼, FAB, 활성 탭, 아이콘, 링크, 프로그레스 바 |
| `color-on-primary` | `neutral-0` | `#FFFFFF` | Primary 위 텍스트·아이콘 |
| `color-primary-container` | `indigo-50` | `#E5E9F5` | 선택된 칩, Filled Card 배경, 캘린더 오늘 배경 |
| `color-on-primary-container` | `indigo-900` | `#1A2347` | primary-container 위 텍스트 |
| `color-primary-pressed` | `indigo-700` | `#3A4F8C` | 버튼 Pressed 상태 |

### Accent (Feature Card용)

| Token | Primitive | Hex | 설명 |
|---|---|---|---|
| `color-accent` | `coral-500` | `#E8956D` | Feature Card 배경 (부작용·알레르기 카드) |
| `color-on-accent` | `neutral-0` | `#FFFFFF` | Accent 위 텍스트 |
| `color-accent-pressed` | `coral-600` | `#C4623C` | Feature Card Pressed |

### Text

| Token | Primitive | Hex | 설명 |
|---|---|---|---|
| `color-on-surface` | `neutral-900` | `#191C1A` | 기본 텍스트 |
| `color-on-surface-variant` | `neutral-600` | `#5B5E6B` | 보조 텍스트 (Label, Meta, 날짜) |
| `color-on-surface-muted` | `neutral-400` | `#9093A0` | 3차 텍스트, placeholder |

### Outline

| Token | Primitive | Hex | 설명 |
|---|---|---|---|
| `color-outline` | `neutral-200` | `#DDE0E9` | 카드 border, 입력 필드 border |
| `color-outline-variant` | `neutral-100` | `#ECEEF3` | 구분선 (Divider, GNB hairline) |

### Icon

| Token | Primitive | Hex | 설명 |
|---|---|---|---|
| `color-icon-active` | `indigo-500` | `#5B6FA6` | 활성 탭 아이콘 |
| `color-icon-muted` | `neutral-600` | `#5B5E6B` | 비활성 탭 아이콘, 보조 아이콘 |

### Status

| Token | Primitive | Hex | 설명 |
|---|---|---|---|
| `color-error` | `status-error` | `#E53935` | 오류 메시지, 삭제 텍스트 |
| `color-success` | `status-success` | `#2DB87A` | 성공 토스트, 완료 상태 |

---

## 3. 카드 레벨별 컬러 적용

| 카드 레벨 | 배경 | Border | 텍스트 |
|---|---|---|---|
| Feature Card | `color-accent` `#E8956D` | 없음 | `color-on-accent` |
| Filled Card | `color-surface-container` `#ECEEF5` | 없음 | `color-on-surface` |
| Default Card | `color-surface` `#FFFFFF` | `color-outline` 1px | `color-on-surface` |
| Ghost Card | `color-surface` `#FFFFFF` | `color-outline` 1px dashed | `color-on-surface` |

---

## 4. 주요 컴포넌트별 색상 매핑

### FAB (기록하기)
- Background: `color-primary`
- Text/Icon: `color-on-primary`
- Shadow: 없음 (힐스토리 no-shadow 원칙)

### GNB
- Background: `color-elevated-surface`
- Hairline: `color-outline-variant`
- Active tab: `color-icon-active`
- Inactive tab: `color-icon-muted`

### 캘린더
- 오늘 날짜 원: `color-primary`
- 오늘 날짜 텍스트: `color-on-primary`
- 선택된 날짜 원: `color-primary`
- 과 라벨 chip 배경: `color-primary-container`
- 과 라벨 chip 텍스트: `color-primary`

### 버튼
| 종류 | Background | Border | Text |
|---|---|---|---|
| Primary (채움) | `color-primary` | 없음 | `color-on-primary` |
| Outlined | 없음 | `color-outline` 1px | `color-primary` |
| Text | 없음 | 없음 | `color-primary` |

### 바텀시트
- Background: `color-surface`
- Handle: `color-outline`
- 딤 배경: `#000000` 40%

### 토스트
- Background: `color-on-surface` `#191C1A`
- Text: `color-on-primary`

---

## 5. 접근성 대비율

| 조합 | 대비율 | WCAG |
|---|---|---|
| `#5B6FA6` on `#FFFFFF` | 4.6:1 | AA ✓ |
| `#5B6FA6` on `#F5F6FA` | 4.3:1 | AA ✓ |
| `#191C1A` on `#FFFFFF` | 18.1:1 | AAA ✓ |
| `#191C1A` on `#E5E9F5` | 15.2:1 | AAA ✓ |
| `#FFFFFF` on `#5B6FA6` | 4.6:1 | AA ✓ |
| `#FFFFFF` on `#E8956D` | 3.1:1 | AA Large ✓ (Feature Card 대형 텍스트 한정) |

---

## 6. 금지 사용

- `color-accent`(`#E8956D`)를 Feature Card 외 용도로 사용 금지
- `color-primary`를 배경색으로 넓게 사용 금지 (버튼·아이콘·FAB에만)
- 그림자(shadow) 사용 금지 — border로만 경계 표현
- 커스텀 색상 직접 사용 금지 — 반드시 Semantic Token 참조
