// UI 통합 테스트용 클라우드(로그인) 모의 도우미
// - AI 채팅·음성·건강카드 AI 정리는 로그인 후에만 쓸 수 있게 바뀌어, 기존 채팅 UI 테스트는 로그인 세션으로 돈다.
// - records 테이블은 localStorage(onrecord.entries.v1)를 저장소처럼 흉내 내어 기존 기기 저장 기준 단언을 그대로 쓸 수 있게 한다.
const REC_KEY = 'onrecord.entries.v1';

function readLocalRecords() {
  try {
    const raw = (typeof localStorage !== 'undefined' ? localStorage : global.localStorage).getItem(REC_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

function writeLocalRecords(items) {
  try {(typeof localStorage !== 'undefined' ? localStorage : global.localStorage).setItem(REC_KEY, JSON.stringify(items));} catch {/* 무시 */}
}

// DB 행(records 테이블 모양) → 앱 RecordItem 모양(fromRow와 같은 매핑)
function rowToItem(row) {
  const date = row.date ?? '';
  return {
    id: row.id,
    date,
    endDate: row.end_date || row.endDate || '',
    dateNote: row.date_note ?? '',
    category: row.category,
    title: row.title,
    hospital: row.hospital ?? '',
    body: row.note ?? row.body ?? '',
    original: row.original ?? '',
    cost: row.cost ?? '',
    planned: row.planned ?? false,
    photos: Array.isArray(row.photos) ? row.photos.map(p => (p && typeof p === 'object' ? p : {name: '', path: String(p), url: String(p)})) : [],
  };
}

// RecordItem 모양 → DB 행
function itemToRow(it) {
  return {
    id: it.id,
    date: it.date || null,
    end_date: it.endDate || null,
    category: it.category,
    title: it.title,
    note: it.body || null,
    original: it.original || null,
    hospital: it.hospital || null,
    cost: it.cost || null,
    planned: !!it.planned,
    date_note: it.dateNote || null,
    photos: (it.photos || []).map(p => (p && p.path) || (p && p.url) || ''),
  };
}

function writeLocalRecordRow(row) {
  const items = readLocalRecords();
  const next = rowToItem(row);
  const idx = items.findIndex(it => it.id === next.id);
  if (idx >= 0) items[idx] = {...items[idx], ...next, photos: items[idx].photos}; else items.push(next);
  writeLocalRecords(items);
  return next;
}

// records 테이블 모의 — select는 state.recordsRows + localStorage 기록, upsert/delete는 localStorage에 반영한다.
function makeCloudRecordsTable(state) {
  const select = () => ({
    order: async () => {
      const preset = Array.isArray(state.recordsRows) ? state.recordsRows : [];
      const local = readLocalRecords().map(itemToRow);
      const map = new Map();
      for (const r of preset) map.set(r.id, r);
      for (const r of local) map.set(r.id, r);
      return {data: [...map.values()], error: null};
    },
  });
  return {
    select,
    upsert: async (row) => {
      const items = readLocalRecords();
      const next = rowToItem(row);
      const idx = items.findIndex(it => it.id === next.id);
      if (idx >= 0) items[idx] = next; else items.push(next);
      writeLocalRecords(items);
      return {error: null};
    },
    delete: () => ({
      eq: async (col, val) => {
        const items = readLocalRecords();
        writeLocalRecords(col === 'user_id' ? [] : items.filter(it => it.id !== val));
        return {error: null};
      },
    }),
  };
}

// health_cards 테이블 모의 — localStorage(healstory.health_card)를 저장소처럼 쓰고, state.healthCardRow가 있으면 그걸 우선한다.
const HC_KEY = 'healstory.health_card';
function readLocalCard() {
  try {
    const raw = (typeof localStorage !== 'undefined' ? localStorage : global.localStorage).getItem(HC_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {return null;}
}
function writeLocalCard(card) {
  try {(typeof localStorage !== 'undefined' ? localStorage : global.localStorage).setItem(HC_KEY, JSON.stringify(card));} catch {/* 무시 */}
}
function itemCardToRow(card) {
  return {
    medications: card.medications || [],
    allergies: card.allergies || [],
    conditions: card.conditions || [],
    familyHistory: card.familyHistory || card.family_history || [],
    pastMedications: card.pastMedications || card.past_medications || [],
    supplements: card.supplements || [],
    vaccinations: card.vaccinations || [],
    specialtyCards: card.specialtyCards || card.specialty_cards || {},
  };
}
function makeCloudHealthCardsTable(state) {
  return {
    select() {
      const chain = {
        eq() {return chain;},
        maybeSingle: async () => {
          if (state.healthCardRow) return {data: itemCardToRow(state.healthCardRow), error: null};
          const local = readLocalCard();
          return {data: local ? itemCardToRow(local) : null, error: null};
        },
      };
      return chain;
    },
    upsert: async (payload) => {
      const card = {
        medications: payload.medications || [], allergies: payload.allergies || [], conditions: payload.conditions || [],
        familyHistory: payload.family_history || payload.familyHistory || [],
        pastMedications: payload.past_medications || payload.pastMedications || [],
        supplements: payload.supplements || [], vaccinations: payload.vaccinations || [],
        specialtyCards: payload.specialty_cards || payload.specialtyCards || {},
      };
      writeLocalCard(card);
      state.healthCardRow = card;
      return {error: null};
    },
  };
}

// 로그인 사용자(이메일 가입자, 가입 정보·AI 동의 완료) — resolveUserProfile이 metadata만으로 완료 판정
function loggedInUser(over = {}) {
  const {user_metadata: metaOver, ...rest} = over;
  const meta = {
    nickname: '지현', username: 'jihyun_01', terms_agreed_at: '2026-12-16T00:00:00.000Z',
    sensitive_agreed_at: '2026-12-16T00:00:00.000Z', ai_transfer_agreed: true, marketing_agreed: false,
    ...(metaOver || {}),
  };
  return {
    id: 'user-1', email: 'me@example.com', created_at: '2026-01-01T00:00:00.000Z',
    app_metadata: {provider: 'email'}, identities: [{provider: 'email'}],
    ...rest,
    user_metadata: meta,
  };
}

function seedCloudRecords(state, items) {
  state.recordsRows = (Array.isArray(items) ? items : []).map(itemToRow);
  return state.recordsRows;
}

function loginSession(state, over = {}) {
  try {(typeof localStorage !== 'undefined' ? localStorage : global.localStorage).setItem('healstory.first_run.done', '1');} catch {/* 무시 */}
  state.session = {access_token: 'access-token', user: loggedInUser(over)};
  return state.session;
}

// AI 사용량 RPC 모의 (get_my_ai_usage_today)
function usageToday(over = {}) {
  return {
    date: '2026-12-26',
    chat: {used: 0, limit: 50, remaining: 50, ...(over.chat || {})},
    transcribe: {used: 0, limit: 50, remaining: 50, ...(over.transcribe || {})},
    health_card: {used: 0, limit: 15, remaining: 15, ...(over.health_card || {})},
  };
}

module.exports = {REC_KEY, HC_KEY, readLocalRecords, writeLocalRecords, rowToItem, itemToRow, writeLocalRecordRow, makeCloudRecordsTable, makeCloudHealthCardsTable, seedCloudRecords, loggedInUser, loginSession, usageToday};
