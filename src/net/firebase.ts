import { initializeApp } from 'firebase/app';
import { getDatabase, onValue, push, ref, type Database } from 'firebase/database';

// 웹앱용 Firebase 설정은 공개돼도 되는 값 (접근 제어는 DB 보안 규칙으로)
const firebaseConfig = {
  apiKey: 'AIzaSyDwGAyayxvVhmZzrw62IL8n04R7Di2YsKk',
  authDomain: 'fivestone-ea616.firebaseapp.com',
  databaseURL: 'https://fivestone-ea616-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'fivestone-ea616',
  storageBucket: 'fivestone-ea616.firebasestorage.app',
  messagingSenderId: '635519791976',
  appId: '1:635519791976:web:df12c598117b7643f25cdd',
};

export const cfgOk = !!firebaseConfig.databaseURL;
export const db: Database | null = cfgOk ? getDatabase(initializeApp(firebaseConfig)) : null;

let tOff = 0;
if (db) onValue(ref(db, '.info/serverTimeOffset'), (s) => { tOff = s.val() || 0; });
/** 서버 기준 현재 시각 */
export const now = () => Date.now() + tOff;

/** 시간순으로 정렬되는 새 키 (쓰기 없이 키만 만듦) */
export const newKey = () => push(ref(db!, 'rooms')).key!;
