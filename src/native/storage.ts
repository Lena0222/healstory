import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import {RecordItem} from '../model';
export type Draft={text:string;date:string;review:RecordItem|null;photos:RecordItem['photos']};
const KEY='onrecord.database.key.v1';
let opening:Promise<SQLite.SQLiteDatabase>|undefined;
async function open(){
 const filename='onrecord-v1.db';const existing=new File(SQLite.defaultDatabaseDirectory+'/'+filename).exists;
 let key=await SecureStore.getItemAsync(KEY);
 if(existing&&!key)throw new Error('기록을 여는 기기 키를 찾지 못했어요. 기존 기록은 삭제하지 않았습니다.');
 if(!key){key=Array.from(await Crypto.getRandomBytesAsync(32),b=>b.toString(16).padStart(2,'0')).join('');await SecureStore.setItemAsync(KEY,key);}
 if(!/^[a-f0-9]{64}$/.test(key))throw new Error('저장 키를 확인할 수 없어요.');
 const db=await SQLite.openDatabaseAsync(filename);
 try{
 await db.execAsync(`PRAGMA key = '${key}';`);
 const cipher=await db.getFirstAsync<{cipher_version:string}>('PRAGMA cipher_version');
 if(!cipher?.cipher_version)throw new Error('보호된 저장소가 포함된 Android 설치 빌드가 필요해요. Expo Go에서는 사용할 수 없습니다.');
 await db.execAsync('PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL); CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);');
 return db;
 }catch(error){await db.closeAsync();throw error;}
}
const database=()=>opening??(opening=open().catch(e=>{opening=undefined;throw e;}));
let queue:Promise<unknown>=Promise.resolve();
function serial<T>(action:(db:SQLite.SQLiteDatabase)=>Promise<T>):Promise<T>{const task=queue.then(async()=>action(await database()));queue=task.catch(()=>{});return task;}
export const storage={
 async load(){const db=await database();const rows=await db.getAllAsync<{payload:string}>('SELECT payload FROM records');return rows.map(r=>JSON.parse(r.payload) as RecordItem);},
 async get<T>(key:string):Promise<T|null>{const db=await database();const row=await db.getFirstAsync<{value:string}>('SELECT value FROM settings WHERE key = ?',key);return row?JSON.parse(row.value):null;},
 set(key:string,value:unknown){return serial(async db=>{if(value===null)await db.runAsync('DELETE FROM settings WHERE key = ?',key);else await db.runAsync('INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)',key,JSON.stringify(value));});},
 save(item:RecordItem){return serial(async db=>{await db.withExclusiveTransactionAsync(async tx=>{await tx.runAsync('INSERT OR REPLACE INTO records(id,payload) VALUES (?,?)',item.id,JSON.stringify(item));await tx.runAsync('DELETE FROM settings WHERE key = ?','draft');});});},
 remove(id:string){return serial(async db=>{await db.runAsync('DELETE FROM records WHERE id = ?',id);});},
 clear(){return serial(async db=>{await db.withExclusiveTransactionAsync(async tx=>{await tx.runAsync('DELETE FROM records');await tx.runAsync('DELETE FROM settings');});await db.execAsync('PRAGMA wal_checkpoint(TRUNCATE); VACUUM;');});}
};
