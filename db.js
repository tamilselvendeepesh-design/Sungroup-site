// Opens the database for the admin and supervisor pages and keeps daily reads low (the free plan allows 50,000 a day).
// A copy of the data stays on the device, so refreshing only downloads what changed. Logging out deletes that copy.
import { initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager, CACHE_SIZE_UNLIMITED, collection, query, where, getDocs, getDocsFromCache, terminate, clearIndexedDbPersistence } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

export function openDb(app) {
    try { return initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager(), cacheSizeBytes: CACHE_SIZE_UNLIMITED }) }); }
    catch (e) { return getFirestore(app); } // private windows and old browsers: no device copy, everything else works
}

// Attendance from this date on is watched live; anything older comes from olderAttendance().
export const RECENT_DAYS = 14;
export const recentFrom = (() => { const d = new Date(); d.setDate(d.getDate() - RECENT_DAYS); const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; })();

const PRE = 'dbcopy:';
const note = k => { try { return JSON.parse(localStorage.getItem(PRE + k)) || null; } catch (e) { return null; } };
// Reads a query from the device copy when it was fully downloaded less than `hours` ago, otherwise from the server.
// cacheOnly: never go to the server (used right after a change made on this device).
async function cached(key, q, hours, cacheOnly) {
    let local = null;
    try { local = await getDocsFromCache(q); } catch (e) { /* no device copy */ }
    const n = note(key), fresh = n && Date.now() - n.at < hours * 36e5 && local && local.size > 0 && local.size >= n.size * 0.9 - 5;
    if (local && (cacheOnly || fresh)) return local.docs;
    try {
        const snap = await getDocs(q);
        if (!snap.metadata?.fromCache) try { localStorage.setItem(PRE + key, JSON.stringify({ at: Date.now(), size: snap.size })); } catch (e) { /* storage unavailable */ }
        return snap.docs;
    } catch (e) { if (local) return local.docs; throw e; }
}
export const olderAttendance = (db, cacheOnly = false) => cached('att-old', query(collection(db, 'attendance_logs'), where('date', '<', recentFrom)), 24, cacheOnly);
export const projectAttendance = (db, name) => cached('att-project:' + name, query(collection(db, 'attendance_logs'), where('project', '==', name)), 6);

// After signing out: remove the copy from this device.
export async function forget(db) {
    try { Object.keys(localStorage).filter(k => k.startsWith(PRE)).forEach(k => localStorage.removeItem(k)); } catch (e) { /* ignore */ }
    try { await terminate(db); await clearIndexedDbPersistence(db); } catch (e) { console.warn('Device copy not cleared (another tab is open?)', e); }
}
