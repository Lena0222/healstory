export type PolicyDocType = 'terms' | 'privacy' | 'sensitive' | 'ai_transfer' | 'license';

export const POLICY_OPERATOR = '김지현';
export const POLICY_EMAIL = 'jgim53722@gmail.com';
export const POLICY_EFFECTIVE_DATE = '2026년 12월 20일';

export const POLICY_DOCS: Record<PolicyDocType, { title: string; sections: { heading: string; body: string }[] }> = {
  privacy: {
    title: '개인정보처리방침',
    sections: [
      {
        heading: '시행일 및 운영자 정보',
        body: `시행일: ${POLICY_EFFECTIVE_DATE}\n운영자(성명/상호): ${POLICY_OPERATOR}\n문의 이메일: ${POLICY_EMAIL}\n\n힐스토리(Healstory, 이하 "서비스")는 「개인정보 보호법」 등 관련 법령을 준수하며 이용자의 개인정보 및 민감정보(건강정보)를 안전하게 보호하기 위해 다음과 같이 개인정보처리방침을 공개합니다.`,
      },
      {
        heading: '제1조 (수집하는 개인정보 및 민감정보 항목)',
        body: '1. 회원 가입 및 로그인 시(클라우드 저장 선택 시): 이메일 주소, 계정 식별자\n2. 건강 기록 및 건강카드 작성 시(민감정보): 진료 일자, 병원명, 진료 카테고리, 증상·진료 메모, 복용 중인 약, 알레르기, 가족력, 기록한 증상·부작용 내역, 첨부 사진·PDF 등 문서 파일\n3. 기기 저장 모드 선택 시: 건강 기록은 이용자의 브라우저(localStorage)에만 저장되며 서비스 서버로 전송·보관되지 않습니다. 단, AI 기록 정리·음성 입력 기능을 사용할 경우 입력한 텍스트와 첨부한 사진·PDF(또는 음성)가 AI 처리 API로 일시 전송됩니다.',
      },
      {
        heading: '제2조 (개인정보 및 민감정보의 처리 목적)',
        body: '• 건강 기록의 날짜별·주제별 정리 및 조회 기능 제공\n• 진료 시 참고할 기본 건강카드(복용약·알레르기·기록한 증상·부작용·가족력) 관리\n• 로그인 계정 식별, 클라우드 동기화 및 고객 문의 응대',
      },
      {
        heading: '제3조 (보유 및 이용 기간)',
        body: '• 회원 탈퇴 시 또는 이용자가 앱 내 "내 데이터 관리 → 모든 기록 삭제"를 실행할 경우 관련 개인정보 및 건강정보를 지체 없이 파기합니다.\n• 관련 법령에 따라 보존할 필요가 있는 경우 해당 법령에서 정한 기간 동안 보관합니다.',
      },
      {
        heading: '제4조 (보관 위치 및 개인정보의 국외 이전)',
        body: '1. 데이터베이스 및 첨부 사진·PDF 보관: 대한민국 서울 리전(Supabase ap-northeast-2)에 저장됩니다. 첨부 사진·PDF는 비공개 저장소에 보관되며 본인 계정으로 로그인한 경우에만 볼 수 있습니다. 단, AI 기록 정리·음성 입력은 이용자의 별도 선택 동의(국외 이전 동의)가 있는 경우에만 해외 API로 전송됩니다.\n2. AI 기록 정리·요약·구조화 처리: 이용자가 채팅창에 입력한 건강 기록 텍스트와 첨부한 사진·PDF 파일(약봉투·처방전·진료비 영수증·검사 결과지 등)은 구조화된 카드 생성을 위해 아래 사업자에게 전송되어 처리됩니다.\n• 이전받는 자: Google LLC (미국) — Gemini API\n• 이전 국가: 미국 등 해외 서버(국내 리전 없음)\n3. 음성 입력(음성 → 텍스트 변환) 처리: 이용자가 음성 입력을 사용할 경우 녹음된 음성과 변환 결과가 위와 같은 Google LLC (미국) Gemini API로 전송되어 처리됩니다.\n4. 본 서비스는 Google LLC의 유료 Gemini API를 이용하며, 전송된 입력 내용은 Google의 모델 학습 및 품질 개선에 활용되지 않습니다. 다만 안전을 위해 주민등록번호·연락처·이메일 등 불필요한 개인식별정보는 AI 입력창에 직접 입력하지 마시기 바랍니다.\n5. 이용자는 AI 기능을 사용하지 않고 직접 입력 기능을 통해 건강 기록을 남길 수 있으며, AI 기록·국외 이전 동의를 거부하더라도 기록 작성·조회 등 기본 기능을 이용할 수 있습니다.',
      },
      {
        heading: '제5조 (이용자의 권리 및 행사 방법)',
        body: '이용자는 언제든지 앱 내에서 본인의 건강 기록과 기본 건강카드를 열람·수정·삭제할 수 있으며, 마이페이지의 "회원탈퇴" 또는 "내 데이터 관리"를 통해 동의를 철회하고 데이터를 삭제할 수 있습니다.',
      },
      {
        heading: '제6조 (개인정보 보호책임자 및 문의처)',
        body: `개인정보 보호 관련 문의·열람·삭제 요청은 아래 담당자에게 연락해 주시기 바랍니다.\n• 담당자: ${POLICY_OPERATOR}\n• 이메일: ${POLICY_EMAIL}`,
      },
    ],
  },
  terms: {
    title: '이용약관',
    sections: [
      {
        heading: '제1조 (목적)',
        body: `본 약관은 ${POLICY_OPERATOR}(이하 "운영자")가 제공하는 건강 기록 관리 웹 서비스 "힐스토리(Healstory)"(이하 "서비스")의 이용 조건, 절차 및 이용자와 운영자 간의 권리·의무를 규정함을 목적으로 합니다.\n• 시행일: ${POLICY_EFFECTIVE_DATE}\n• 문의 이메일: ${POLICY_EMAIL}`,
      },
      {
        heading: '제2조 (서비스의 성격 및 의료행위 부인)',
        body: '1. 본 서비스는 이용자가 자신의 병원 방문 이력, 증상, 복용약, 알레르기 등을 스스로 기록·정리하도록 돕는 개인 건강 기록 보조 도구입니다.\n2. 본 서비스 및 서비스 내 AI 요약·정리 기능은 「의료법」상 의료행위, 의학적 진단, 처방, 치료 또는 전문 의료인의 의학적 조언을 제공하거나 대체하지 않습니다.\n3. AI가 추출·요약한 날짜, 병원명, 복용약, 증상 내용에는 오류가 있을 수 있으므로 저장 전 반드시 이용자가 직접 확인하고 수정해야 합니다.',
      },
      {
        heading: '제3조 (저장 방식 및 데이터 관리 책임)',
        body: '1. 이용자는 "이 기기에 저장" 또는 "클라우드 저장(로그인)" 방식을 선택할 수 있습니다.\n2. "이 기기에 저장" 방식은 이용자의 브라우저 저장소(localStorage)에만 기록이 보관되므로, 브라우저 데이터 초기화·캐시 삭제·기기 변경 시 기록이 삭제될 수 있으며 운영자는 이에 대한 복구 책임을 지지 않습니다.',
      },
      {
        heading: '제4조 (이용자의 의무)',
        body: '이용자는 타인의 계정을 도용하거나 서비스의 정상적인 운영을 방해하는 행위, 자동화 도구를 이용한 비정상적 과다 요청을 하여서는 안 됩니다.',
      },
      {
        heading: '제5조 (서비스 변경, 중단 및 회원탈퇴)',
        body: '1. 운영자는 서비스 개선·점검을 위해 서비스의 일부 또는 전부를 변경하거나 중단할 수 있습니다.\n2. 이용자는 언제든지 앱 내 "회원탈퇴"를 통해 이용계약을 해지할 수 있으며, 탈퇴 시 클라우드 계정의 모든 기록은 삭제됩니다.',
      },
      {
        heading: '제6조 (면책 및 준거법)',
        body: '1. 운영자는 천재지변, 통신·외부 클라우드 및 AI API 장애 등 불가항력으로 인한 서비스 중단에 대해 책임을 지지 않습니다.\n2. 본 약관은 대한민국 법률에 따라 해석되며, 분쟁이 발생할 경우 대한민국 법원을 관할 법원으로 합니다.',
      },
    ],
  },
  sensitive: {
    title: '민감정보(건강정보) 수집·이용 동의',
    sections: [
      {
        heading: '수집·이용하는 민감정보 항목',
        body: '힐스토리(Healstory, 이하 "서비스")는 계정으로 건강 기록을 저장하고 관리하기 위해 아래의 민감정보(건강정보)를 수집·이용합니다.\n• 진료 일자, 병원명, 진료 카테고리\n• 증상·진료 메모, 복용 중인 약, 알레르기, 가족력\n• 기록한 증상·부작용 내역, 진료 관련 첨부 사진·PDF\n• AI 기록 정리를 사용한 경우: 채팅에 입력한 건강 기록 텍스트, 첨부한 사진·PDF 파일',
      },
      {
        heading: '수집·이용 목적',
        body: '• 이용자가 남긴 건강 기록을 날짜별·주제별로 정리하고 다시 조회할 수 있게 하는 것\n• 진료 시 참고할 기본 건강카드(복용약·알레르기·기록한 증상·부작용·가족력)를 만들고 관리하는 것\n• 계정(클라우드) 저장을 선택한 경우 기기 간 동기화\n위 목적 외에는 사용하지 않으며, 광고·마케팅에 이용하지 않습니다.',
      },
      {
        heading: '보유 및 이용 기간',
        body: '회원 탈퇴 시 또는 앱 내 "내 데이터 관리 → 모든 기록 삭제"를 실행할 때 관련 민감정보를 지체 없이 파기합니다. 기기 저장 모드를 선택한 경우 건강정보는 이용자의 기기에만 저장되며 서비스 서버로 전송되지 않습니다.',
      },
      {
        heading: '동의를 거부할 권리 및 거부 시 불이익',
        body: '이용자는 민감정보 수집·이용 동의를 거부할 수 있습니다. 다만 건강정보는 서비스의 핵심 기능이므로, 동의하지 않으면 계정 기반 건강 기록 저장·조회 및 회원가입을 진행할 수 없습니다. 이 경우에도 로그인 없이 기기 저장 모드로 서비스를 이용할 수 있습니다.',
      },
      {
        heading: '동의 철회 및 문의',
        body: '동의는 마이페이지의 회원탈퇴 또는 데이터 삭제를 통해 언제든지 철회할 수 있습니다. 민감정보 처리에 관한 문의는 개인정보처리방침의 개인정보 보호책임자 문의처로 연락해 주시기 바랍니다.',
      },
    ],
  },
  ai_transfer: {
    title: 'AI 기록 정리·음성 입력 국외 이전 동의',
    sections: [
      {
        heading: '이전받는 자 및 이전 국가',
        body: '• AI 기록 정리·요약·구조화: Google LLC (미국) — Gemini API, 미국 등 해외 서버\n• 음성 입력(음성 → 텍스트 변환): Google LLC (미국) — Gemini API, 미국 등 해외 서버\n모든 처리는 국내 리전이 아닌 해외 서버에서 이루어지며, 정확한 사업자와 국가는 기능 제공 시점에 적용되는 API에 따릅니다.',
      },
      {
        heading: '이전하는 항목',
        body: '• AI 기록 정리: 이용자가 채팅 창에 입력한 텍스트(건강 기록 내용 포함)\n• 사진·PDF 첨부 분석: 채팅에 첨부한 사진·PDF 파일(약봉투·처방전·진료비 영수증·검사 결과지 등)\n• 음성 입력: 이용자가 말한 음성과 그 텍스트 변환 결과',
      },
      {
        heading: '이전 목적 및 보유 기간',
        body: '• 이전 목적: 입력된 내용(첨부 사진·PDF 포함)을 건강 기록 카드로 구조화·요약하고, 음성을 텍스트로 변환하는 처리에만 사용\n• 보유 기간: 처리 목적을 달성할 때까지 또는 해당 사업자의 정책에 따른 기간 동안 보관됩니다.\n• 본 서비스는 Google LLC의 유료 Gemini API를 이용하며, 전송된 입력 내용은 Google의 모델 학습 및 품질 개선에 활용되지 않습니다. 다만 안전을 위해 주민등록번호·연락처·이메일 등 불필요한 개인식별정보는 AI 입력창에 직접 입력하지 마시기 바랍니다. 이용자는 이 점을 확인하고 동의한 경우에만 AI 기능을 사용할 수 있습니다.',
      },
      {
        heading: '이용 시 주의사항',
        body: '본 서비스는 Google LLC의 유료 Gemini API를 이용하며, 전송된 입력 내용은 Google의 모델 학습 및 품질 개선에 활용되지 않습니다. 다만 안전을 위해 주민등록번호·연락처·이메일 등 불필요한 개인식별정보는 직접 입력하지 마시고, 첨부 사진·PDF에도 그대로 담지 마시기 바랍니다.',
      },
      {
        heading: '동의를 거부할 권리 및 거부 시 안내',
        body: '이용자는 국외 이전 동의를 거부할 수 있습니다. 동의하지 않아도 서비스는 이용할 수 있으며, 이 경우 AI 자동 정리·음성 입력 기능은 사용할 수 없고 직접 입력만으로 건강 기록을 남길 수 있습니다. 동의하지 않은 계정에서는 AI 기능을 실행할 수 없습니다.',
      },
    ],
  },
  license: {
    title: '오픈소스 라이선스',
    sections: [
      {
        heading: '사용된 주요 오픈소스',
        body: `본 서비스는 아래의 오픈소스 소프트웨어를 사용하여 제작되었습니다. 실제 웹 번들·서버 API·웹 폰트에 포함되는 것만 기재합니다.

웹 프런트엔드 번들
• React 19.2.3 (MIT License) — Copyright (c) Meta Platforms, Inc. and affiliates.
• React DOM 19.2.3 (MIT License) — Copyright (c) Meta Platforms, Inc. and affiliates.
• scheduler 0.27.0 (MIT License) — Copyright (c) Meta Platforms, Inc. and affiliates.
• tslib 2.8.1 (0BSD License) — Copyright (c) Microsoft Corporation.
• @supabase/supabase-js 2.120.0 (MIT License) — Copyright (c) 2020 Supabase
  - @supabase/auth-js, @supabase/functions-js, @supabase/postgrest-js, @supabase/realtime-js, @supabase/storage-js 2.120.0 (MIT License) — Copyright (c) 2020 Supabase
  - @supabase/phoenix 0.4.5 (MIT License) — Copyright (c) 2014 Chris McCord
  - iceberg-js 0.8.1 (MIT License) — Copyright (c) 2025 Supabase

서버 API (Vercel 서버리스)
• @supabase/supabase-js 2.120.0 (MIT License) — Copyright (c) 2020 Supabase
• nodemailer 10.6.8 (MIT License, package.json 표기 MIT-0) — Copyright (c) 2011-2023 Andris Reinman

웹 폰트·아이콘
• Pretendard Variable v1.3.9 (SIL Open Font License 1.1) — Copyright (c) 2021 Kil Hyung-jin, Reserved Font Name Pretendard
• Material Symbols Rounded (Apache License 2.0) — Copyright Google LLC`,
      },
      {
        heading: '라이선스 고지 안내',
        body: `• MIT License: 소프트웨어의 사용·복제·수정·병합·게시·배포·재실시 및 판매를 허용합니다. 저작권 고지와 본 허락 고지를 모든 사본에 포함해야 하며, 소프트웨어는 "있는 그대로" 제공되고 보증을 제공하지 않습니다. 전문: https://opensource.org/license/mit
• Apache License 2.0: 사용·복제·수정·배포 및 파생물 배포를 허용합니다. 저작권·특허·상표 고지를 유지하고 변경 사항을 표시하며 라이선스 사본을 포함해야 합니다. 전문: https://www.apache.org/licenses/LICENSE-2.0
• SIL Open Font License 1.1: 폰트의 사용·연구·수정·재배포를 허용합니다. 폰트 자체를 따로 판매할 수 없으며 예약된 폰트 이름(Pretendard)은 수정본에 사용할 수 없습니다. 전문: https://scripts.sil.org/OFL
• 0BSD License: 권리 표시 없이 사용·복제·수정·배포를 허용하며, 소프트웨어는 "있는 그대로" 제공됩니다. 전문: https://opensource.org/license/0bsd

각 패키지의 전체 라이선스 전문과 저작권 고지는 각 프로젝트 저장소와 배포 패키지의 LICENSE 파일에서 확인할 수 있습니다.`,
      },
    ],
  },
};
