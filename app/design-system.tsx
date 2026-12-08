import React,{useState} from 'react';
import {ScrollView,StyleSheet,Text,View,useColorScheme} from 'react-native';
import {PaperProvider} from 'react-native-paper';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {themeFor} from '../src/native/theme';
import {
 Badge,BottomSheet,Button,CalendarCell,CalendarDaySolarAndLunar,CalendarEvent,Card,CategoryEditor,
 CategoryFilter,CategoryManagementAddedExample,ChatComposerEmpty,ChatComposerFilled,ChatMessageGuide,
 ChatMessageUser,Chip,Dialog,GNB,HealthConditionHistory,HealthLabResult,HealthMedication,
 HealthMedicationReaction,HealthMenstrualPeriod,HealthSymptomChanges,InputField,ListItem,RecordAttachment,
 RecordEditField,RecordFab,RecordPreview,RecordReviewActions,Snackbar,Table,TopAppBar
} from '../src/components';
import {colorsFor,componentTokens,typography} from '../src/design-system/tokens';

export default function Catalog(){const dark=useColorScheme()==='dark';return <SafeAreaProvider><PaperProvider theme={themeFor(dark)}><Examples dark={dark}/></PaperProvider></SafeAreaProvider>}
function Examples({dark}:{dark:boolean}){
 const c=colorsFor(dark),[sheet,setSheet]=useState(false),[dialog,setDialog]=useState(false),[notice,setNotice]=useState<'Success'|'Error'|null>(null);
 const heading=(label:string)=><Text accessibilityRole="header" style={[typography['Headline/Small'],{color:c['color/on-surface']}]}>{label}</Text>;
 const block=(...children:React.ReactNode[])=> <View style={styles.block}>{children}</View>;
 return <SafeAreaView style={[styles.root,{backgroundColor:c['color/background']}]}>
  <TopAppBar title="Healstory 컴포넌트"/>
  <ScrollView contentContainerStyle={styles.content}>
   <Text style={[typography['Body/Medium'],{color:c['color/on-surface-variant']} ]}>Figma 컴포넌트 코드 카탈로그 · 데이터는 가상 예시입니다.</Text>
   {block(heading('Button · Input Field · Card · Chip · Badge'),<Button label="기본" onPress={()=>setNotice('Success')}/>,<Button variant="outlined" label="Outlined"/>,<Button variant="text" label="Text"/>,<Button loading label="저장 중"/>,<Button disabled label="사용할 수 없음"/>,<InputField label="카테고리 이름" placeholder="예: 이비인후과"/>,<InputField style="Outlined" state="Error" label="검사 결과" errorMessage="결과를 확인해 주세요."/>,<Card/>,<Card state="Active"/>,<Card state="Empty"/>,<View style={styles.inline}><Chip label="산부인과"/><Chip label="내과" state="Selected"/><Chip label="치과" state="Disabled"/></View>,<View style={styles.inline}><Badge label="기록 완료"/><Badge color="Secondary" label="진행 중"/><Badge color="Neutral" label="대기"/></View>)}
   {block(heading('Calendar · Navigation'),<View style={styles.inline}>{(['Default','Today','Selected','HasRecord','Disabled'] as const).map(state=><CalendarCell key={state} state={state}/>)}</View>,<View style={styles.inline}><CategoryFilter label="산부인과" category="gynecology"/><CategoryFilter label="내과" category="internal" state="Selected"/></View>,<View style={styles.inline}><CalendarEvent/><CalendarDaySolarAndLunar/></View>,<ListItem title="건강카드" subtitle="최근 기록 보기" trailing="Arrow"/>,<ListItem title="현재 복용약" subtitle="처방약 A" trailing="Badge"/>,<RecordFab onPress={()=>setSheet(true)}/>,<GNB active="HealthCard"/>)}
   {block(heading('Category editor'),<CategoryEditor/>,<CategoryEditor state="Ready" labelVisible={false}/>,<CategoryEditor state="Duplicate" labelVisible={false}/>,<CategoryManagementAddedExample onAdd={()=>setSheet(true)}/>)}
   {block(heading('Record chat'),<ChatMessageGuide/>,<ChatMessageUser/>,<ChatComposerEmpty showFirstRecordHint/>,<ChatComposerFilled input="오늘 예시 미소치과에서 얇은 철사로 바꿨어."/>,<RecordAttachment/>,<RecordPreview/>,<RecordReviewActions onCancel={()=>setNotice('Success')} onEdit={()=>setSheet(true)} onSave={()=>setNotice('Success')}/>,<RecordEditField label="병원" value="예시 미소치과"/>)}
   {block(heading('Health card · Gynecology'),<HealthMenstrualPeriod/>,<HealthMenstrualPeriod state="EndUnknown"/>)}
   {block(heading('Health card · Lab result'),<HealthLabResult/>,<HealthLabResult state="Pending"/>)}
   {block(heading('Health card · Medication'),<HealthMedication/>,<HealthMedication state="Unverified"/>)}
   {block(heading('Health card · Condition history'),<HealthConditionHistory/>,<HealthConditionHistory state="DateUnknown"/>)}
   {block(heading('Health card · Symptom changes'),<HealthSymptomChanges/>,<HealthSymptomChanges state="DateUnknown"/>)}
   {block(heading('Health card · Medication reaction'),<HealthMedicationReaction/>,<HealthMedicationReaction state="DrugUnknown"/>)}
   {block(heading('System states'),<View style={styles.inline}><Button variant="outlined" label="열기: Bottom Sheet" onPress={()=>setSheet(true)}/><Button variant="outlined" label="열기: Dialog" onPress={()=>setDialog(true)}/></View>,<Table rows={[{id:'a',date:'2026.09.18',name:'검사 A',result:'140 mg/dL'},{id:'b',date:'2026.07.12',name:'검사 A',result:'152 mg/dL'}]}/>,<Table state="Empty"/>,<Table state="Loading"/>,<Table state="Error" onRetry={()=>setNotice('Success')}/>,<Snackbar visible={notice!==null} state={notice||'Success'} message={notice==='Error'?'저장하지 못했어요. 입력은 유지돼요.':'기록을 저장했어요.'} onDismiss={()=>setNotice(null)} onRetry={()=>setNotice('Success')}/>)}
  </ScrollView>
  <BottomSheet visible={sheet} state="Default" onDismiss={()=>setSheet(false)} onAddPhoto={()=>setSheet(false)} onAddNote={()=>setSheet(false)}/>
  <Dialog visible={dialog} onCancel={()=>setDialog(false)} onConfirm={()=>{setDialog(false);setNotice('Success')}}/>
 </SafeAreaView>;
}
const styles=StyleSheet.create({root:{flex:1},content:{padding:componentTokens.chatComposer.padding,gap:componentTokens.bottomSheet.gap},block:{gap:componentTokens.bottomSheet.gap},inline:{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:componentTokens.categoryFilter.gap}});
