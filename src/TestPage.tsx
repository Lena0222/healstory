import React,{useState} from 'react';
import Badge from './components/Badge';
import Chip from './components/Chip';
import Button from './components/Button';
import InputField from './components/InputField';
import Card from './components/Card';
import CalendarCell from './components/CalendarCell';
import CalendarEvent from './components/CalendarEvent';
import CalendarDaySolarAndLunar from './components/CalendarDaySolarAndLunar';
import ListItem from './components/ListItem';
import RecordFab from './components/RecordFab';
import CategoryFilter from './components/CategoryFilter';
import TopAppBar from './components/TopAppBar';
import GNB from './components/GNB';
import RecordField from './components/RecordField';
import RecordEditField from './components/RecordEditField';
import RecordAttachment from './components/RecordAttachment';
import ChatIconControl from './components/ChatIconControl';
import RecordReviewActions from './components/RecordReviewActions';
import RecordPreview from './components/RecordPreview';
import ChatMessageUser from './components/ChatMessageUser';
import ChatMessageGuide from './components/ChatMessageGuide';
import ChatComposerEmpty from './components/ChatComposerEmpty';
import ChatComposerFilled from './components/ChatComposerFilled';
import Snackbar from './components/Snackbar';
import Dialog from './components/Dialog';
import Table from './components/Table';
import BottomSheet from './components/BottomSheet';
import CategoryEditor from './components/CategoryEditor';
import CategoryManagementAddedExample from './components/CategoryManagementAddedExample';
import HealthMenstrualPeriod from './components/HealthMenstrualPeriod';
import HealthLabResult from './components/HealthLabResult';
import HealthMedication from './components/HealthMedication';
import HealthConditionHistory from './components/HealthConditionHistory';
import HealthSymptomChanges from './components/HealthSymptomChanges';
import HealthMedicationReaction from './components/HealthMedicationReaction';

function Section({title, children}: {title: string; children: React.ReactNode}) {
  return (
    <section style={{marginBottom: 48}}>
      <h2 style={{fontSize:'var(--text-title-large-size)',fontWeight:'var(--text-title-large-weight)',color:'var(--color-primary)',marginBottom:4,paddingBottom:8,borderBottom:'1px solid var(--color-outline)'}}>{title}</h2>
      <div style={{paddingTop:16}}>
        {children}
      </div>
    </section>
  );
}

function Row({label, children}: {label?: string; children: React.ReactNode}) {
  return (
    <div style={{marginBottom:16}}>
      {label && <div style={{fontSize:'var(--text-label-small-size)',color:'var(--color-on-surface-muted)',marginBottom:8,textTransform:'uppercase',letterSpacing:'0.5px'}}>{label}</div>}
      <div style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'flex-start'}}>
        {children}
      </div>
    </div>
  );
}

export default function TestPage() {
  const [chipState, setChipState] = useState<'Default'|'Selected'>('Default');
  const [catFilter, setCatFilter] = useState(false);
  const [gnbActive, setGnbActive] = useState<'Home'|'HealthCard'|'Calendar'|'Profile'>('Home');
  const [snackbar, setSnackbar] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [bottomSheet, setBottomSheet] = useState(false);
  const [inputValue, setInputValue] = useState('');

  return (
    <div style={{backgroundColor:'var(--color-background)',minHeight:'100vh',paddingBottom:120,fontFamily:'var(--font-sans)'}}>

      {/* Fixed TopAppBar */}
      <div style={{position:'sticky',top:0,zIndex:30}}>
        <TopAppBar type="Root" title="컴포넌트 테스트 페이지"/>
      </div>

      <div style={{maxWidth:480,margin:'0 auto',padding:'24px 16px 100px'}}>

        {/* ── 1. 원자 컴포넌트 ── */}
        <Section title="1. Badge">
          <Row label="color">
            <Badge color="Primary" label="완료"/>
            <Badge color="Secondary" label="진행중"/>
            <Badge color="Neutral" label="대기"/>
          </Row>
        </Section>

        <Section title="2. Chip">
          <Row label="state">
            <Chip state="Default" label="전체"/>
            <Chip state="Selected" label="산부인과"/>
            <Chip state="Disabled" label="비활성"/>
          </Row>
          <Row label="interactive">
            <Chip state={chipState} label="클릭해 보기" onClick={() => setChipState(s => s === 'Selected' ? 'Default' : 'Selected')}/>
          </Row>
        </Section>

        <Section title="3. Button">
          <Row label="variant">
            <Button variant="primary" label="Primary"/>
            <Button variant="outlined" label="Outlined"/>
            <Button variant="text" label="Text"/>
          </Row>
          <Row label="states">
            <Button variant="primary" label="Disabled" disabled/>
            <Button variant="primary" label="Loading" loading/>
            <Button variant="primary" destructive label="삭제"/>
          </Row>
        </Section>

        <Section title="4. InputField">
          <Row label="default">
            <div style={{width:'100%',maxWidth:328}}>
              <InputField label="레이블" helperText="도움말 텍스트" value={inputValue} onChange={e => setInputValue(e.target.value)}/>
            </div>
          </Row>
          <Row label="states">
            <div style={{width:'100%',maxWidth:328,display:'flex',flexDirection:'column',gap:12}}>
              <InputField label="활성" fieldState="Focused" helperText="포커스 상태"/>
              <InputField label="오류" fieldState="Error" errorMessage="필수 항목이에요"/>
              <InputField label="비활성" fieldState="Disabled" helperText="입력 불가"/>
            </div>
          </Row>
        </Section>

        {/* ── 2. 카드 ── */}
        <Section title="5. Card">
          <Row label="state">
            <Card state="Default" category="치과" date="2026.12.08" title="교정 진료" summary="와이어 교체 · 처치"/>
          </Row>
          <Row>
            <Card state="Active" category="내과" date="오늘" title="혈압·혈당 체크" summary="현재 선택된 카드"/>
          </Row>
          <Row>
            <Card state="Empty" category="신규" date="" title="+ 기록 추가" summary="Ghost Card 스타일"/>
          </Row>
        </Section>

        {/* ── 3. 캘린더 ── */}
        <Section title="6. CalendarCell">
          <Row label="state">
            <CalendarCell state="Default" day="8"/>
            <CalendarCell state="Today" day="9"/>
            <CalendarCell state="Selected" day="10"/>
            <CalendarCell state="HasRecord" day="11"/>
            <CalendarCell state="Disabled" day="12"/>
          </Row>
        </Section>

        <Section title="7. CalendarEvent">
          <Row>
            <CalendarEvent label="치과"/>
            <CalendarEvent label="내과" color="var(--color-category-internal)"/>
            <CalendarEvent label="갑상선" color="var(--color-category-thyroid)"/>
          </Row>
        </Section>

        <Section title="8. CalendarDaySolarAndLunar">
          <Row>
            <CalendarDaySolarAndLunar state="Today" day="9" lunar="十一" events={[{label:'치과',color:'var(--color-category-dental)'}]}/>
            <CalendarDaySolarAndLunar state="HasRecord" day="15" lunar="十七" events={[{label:'내과'},{label:'검사'}]}/>
          </Row>
        </Section>

        {/* ── 4. 리스트 ── */}
        <Section title="9. ListItem">
          <div style={{backgroundColor:'var(--color-surface)',borderRadius:'var(--radius-lg)',border:'1px solid var(--color-outline)',overflow:'hidden'}}>
            <ListItem title="교정 진료" subtitle="2026.12.08 · 미소치과" trailing="Chevron" onClick={() => {}}/>
            <div style={{height:1,backgroundColor:'var(--color-outline-variant)',margin:'0 var(--spacing-lg)'}}/>
            <ListItem title="혈압·혈당 체크" subtitle="2026.11.03 · 한마음내과" trailing="Badge" badgeLabel="완료" badgeColor="Primary" onClick={() => {}}/>
            <div style={{height:1,backgroundColor:'var(--color-outline-variant)',margin:'0 var(--spacing-lg)'}}/>
            <ListItem title="다음 진료 예정" subtitle="2026.12.20" trailing="Badge" badgeLabel="예정" badgeColor="Neutral" onClick={() => {}}/>
          </div>
        </Section>

        {/* ── 5. 필터 / FAB ── */}
        <Section title="10. CategoryFilter">
          <Row>
            <CategoryFilter state="Default" label="전체" onClick={() => setCatFilter(false)}/>
            <CategoryFilter state={catFilter ? 'Selected' : 'Default'} label="산부인과" color="var(--color-category-gynecology)" onClick={() => setCatFilter(v => !v)}/>
            <CategoryFilter state="Default" label="내과" color="var(--color-category-internal)"/>
            <CategoryFilter state="Default" label="치과" color="var(--color-category-dental)"/>
          </Row>
        </Section>

        <Section title="11. RecordFab">
          <Row>
            <RecordFab label="기록하기"/>
          </Row>
        </Section>

        {/* ── 6. 네비게이션 ── */}
        <Section title="12. TopAppBar">
          <Row label="type">
            <div style={{width:'100%',border:'1px solid var(--color-outline)',borderRadius:'var(--radius-sm)',overflow:'hidden',display:'flex',flexDirection:'column',gap:1}}>
              <TopAppBar type="Root" title="Healstory"/>
              <div style={{height:1,backgroundColor:'var(--color-outline-variant)'}}/>
              <TopAppBar type="Back" title="기록 상세"/>
              <div style={{height:1,backgroundColor:'var(--color-outline-variant)'}}/>
              <TopAppBar type="Close" title="기록하기"/>
            </div>
          </Row>
        </Section>

        <Section title="13. GNB">
          <Row label="active tab">
            <div style={{width:'100%',border:'1px solid var(--color-outline)',borderRadius:'var(--radius-sm)',overflow:'hidden'}}>
              <GNB active={gnbActive} onTabPress={setGnbActive}/>
            </div>
          </Row>
        </Section>

        {/* ── 7. 기록 필드 ── */}
        <Section title="14. RecordField">
          <div style={{backgroundColor:'var(--color-surface)',borderRadius:'var(--radius-lg)',border:'1px solid var(--color-outline)',padding:'var(--spacing-lg)',display:'flex',flexDirection:'column',gap:'var(--spacing-md)'}}>
            <RecordField label="날짜" value="2026. 12. 8."/>
            <RecordField label="병원" value="예시 미소치과"/>
            <RecordField label="증상" value="앞니 시림 · 교정 불편감"/>
            <RecordField label="비용" value="80,000원"/>
          </div>
        </Section>

        <Section title="15. RecordEditField">
          <div style={{display:'flex',flexDirection:'column',gap:'var(--spacing-sm)'}}>
            <RecordEditField label="날짜" value="2026. 12. 8."/>
            <RecordEditField label="병원" placeholder="병원명을 입력하세요"/>
          </div>
        </Section>

        <Section title="16. RecordAttachment">
          <RecordAttachment
            attachments={[{name:'진료영수증.jpg',url:''}]}
            onAdd={() => {}}
            onRemove={() => {}}
          />
        </Section>

        {/* ── 8. 채팅 ── */}
        <Section title="17. ChatIconControl">
          <Row>
            <ChatIconControl onCamera={() => {}} onMic={() => {}} onImage={() => {}}/>
          </Row>
        </Section>

        <Section title="18. ChatMessage">
          <div style={{display:'flex',flexDirection:'column',gap:'var(--spacing-sm)'}}>
            <ChatMessageGuide message="오늘 진료는 어떠셨나요?" time="오후 2:29"/>
            <ChatMessageUser message="교정 와이어 교체했어요. 앞니가 시렸어요." time="오후 2:30"/>
            <ChatMessageGuide message="어느 병원에 다녀오셨나요?" time="오후 2:30"/>
          </div>
        </Section>

        <Section title="19. ChatComposer">
          <Row label="empty">
            <ChatComposerEmpty style={{width:'100%'}} onCamera={() => {}} onMic={() => {}} onImage={() => {}}/>
          </Row>
          <Row label="filled">
            <ChatComposerFilled style={{width:'100%'}} onCamera={() => {}} onMic={() => {}} onImage={() => {}} onSend={() => {}}/>
          </Row>
        </Section>

        {/* ── 9. 오버레이 ── */}
        <Section title="20. Snackbar">
          <Row>
            <Button variant="outlined" label="스낵바 표시" onClick={() => setSnackbar(true)}/>
            {snackbar && <Snackbar message="기록을 저장했어요." onDismiss={() => setSnackbar(false)} actionLabel="확인" onAction={() => setSnackbar(false)}/>}
          </Row>
        </Section>

        <Section title="21. Dialog">
          <Row>
            <Button variant="outlined" label="다이얼로그 열기" onClick={() => setDialog(true)}/>
            <Dialog visible={dialog} type="Confirm" onCancel={() => setDialog(false)} onConfirm={() => setDialog(false)}/>
          </Row>
        </Section>

        <Section title="22. BottomSheet">
          <Row>
            <Button variant="outlined" label="바텀시트 열기" onClick={() => setBottomSheet(true)}/>
            <BottomSheet visible={bottomSheet} onDismiss={() => setBottomSheet(false)} onAddPhoto={() => {}} onAddNote={() => {}}/>
          </Row>
        </Section>

        {/* ── 10. 테이블 ── */}
        <Section title="23. Table">
          <Table/>
        </Section>

        {/* ── 11. 기록 미리보기 ── */}
        <Section title="24. RecordPreview + RecordReviewActions">
          <RecordPreview/>
          <RecordReviewActions style={{marginTop:8}} onCancel={() => {}} onConfirm={() => {}}/>
        </Section>

        {/* ── 12. 카테고리 ── */}
        <Section title="25. CategoryEditor">
          <CategoryEditor onSave={(name, color) => alert(`저장: ${name} (${color})`)} onCancel={() => {}}/>
        </Section>

        <Section title="26. CategoryManagement">
          <CategoryManagementAddedExample onAdd={() => {}} onEdit={() => {}} onDelete={() => {}}/>
        </Section>

        {/* ── 13. 건강 카드 ── */}
        <Section title="27. HealthMenstrualPeriod">
          <HealthMenstrualPeriod/>
        </Section>

        <Section title="28. HealthLabResult">
          <HealthLabResult/>
        </Section>

        <Section title="29. HealthMedication — Known">
          <HealthMedication state="Known"/>
        </Section>

        <Section title="30. HealthMedication — Unverified">
          <HealthMedication state="Unverified"/>
        </Section>

        <Section title="31. HealthConditionHistory">
          <HealthConditionHistory/>
        </Section>

        <Section title="32. HealthSymptomChanges">
          <HealthSymptomChanges/>
        </Section>

        <Section title="33. HealthMedicationReaction">
          <HealthMedicationReaction/>
        </Section>

      </div>

      {/* Fixed GNB for reference */}
      <div style={{position:'fixed',bottom:0,left:0,right:0}}>
        <GNB active={gnbActive} onTabPress={setGnbActive}/>
      </div>
    </div>
  );
}
