// 即時會議備份保留原有 IndexedDB 名稱、版本及 key。新版 metadata 記 Firebase UID，
// 舊版沒有 UID，必須先由會議查詢 API 驗證所有權，才能顯示或存取音檔。
import { readAudioParts } from '../recording/audioParts'
import type { LiveNotes } from '../services/api/client'

export interface SessionMeta {
  ownerId: string
  meetingId: string
  title: string
  startedAt: number
  mimeType: string
}

export interface StoredSession extends SessionMeta {
  notes?: LiveNotes
}

type LegacySession = Omit<StoredSession, 'ownerId'> & { ownerId?: string }

interface Access {
  ownerId: () => string | undefined
  verifyLegacy: (ownerId: string, meetingId: string) => Promise<boolean>
}

const SESSIONS = 'sessions'
const CHUNKS = 'chunks'

function promisify<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

export class RecordingStore {
  private dbPromise: Promise<IDBDatabase> | null = null
  private readonly name: string
  private readonly access: Access

  constructor(name: string, access: Access) {
    this.name = name
    this.access = access
  }

  private db(): Promise<IDBDatabase> {
    this.dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(this.name, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        db.createObjectStore(SESSIONS, { keyPath: 'meetingId' })
        const chunks = db.createObjectStore(CHUNKS, { autoIncrement: true })
        chunks.createIndex('meetingId', 'meetingId')
      }
      req.onsuccess = () => {
        const db = req.result
        db.onclose = () => { this.dbPromise = null }
        db.onversionchange = () => {
          db.close()
          this.dbPromise = null
        }
        resolve(db)
      }
      req.onerror = () => reject(req.error)
    }).catch((error) => {
      this.dbPromise = null
      throw error
    })
    return this.dbPromise
  }

  private async owned(tx: IDBTransaction, meetingId: string): Promise<StoredSession | null> {
    const meta = await promisify<StoredSession | undefined>(tx.objectStore(SESSIONS).get(meetingId))
    return meta?.ownerId && meta.ownerId === this.access.ownerId() ? meta : null
  }

  async begin(meta: SessionMeta): Promise<void> {
    const db = await this.db()
    if (!meta.ownerId || meta.ownerId !== this.access.ownerId()) throw new Error('登入帳號已變更')
    const tx = db.transaction(SESSIONS, 'readwrite')
    // 同一筆識別碼若已有資料，不能覆寫既有備份或更換擁有者。
    tx.objectStore(SESSIONS).add(meta)
    await done(tx)
  }

  async saveNotes(meetingId: string, notes: LiveNotes): Promise<void> {
    const db = await this.db()
    const tx = db.transaction(SESSIONS, 'readwrite')
    const cur = await this.owned(tx, meetingId)
    if (!cur) throw new Error('無法存取這場會議的錄音備份')
    tx.objectStore(SESSIONS).put({ ...cur, notes })
    await done(tx)
  }

  async appendChunk(meetingId: string, blob: Blob): Promise<void> {
    const data = await blob.arrayBuffer()
    const db = await this.db()
    const tx = db.transaction([SESSIONS, CHUNKS], 'readwrite')
    if (!await this.owned(tx, meetingId)) throw new Error('無法存取這場會議的錄音備份')
    tx.objectStore(CHUNKS).add({ meetingId, data })
    await done(tx)
  }

  private async verifyLegacy(db: IDBDatabase, ownerId: string, meetingId: string): Promise<void> {
    if (this.access.ownerId() !== ownerId || !await this.access.verifyLegacy(ownerId, meetingId)) return
    const tx = db.transaction(SESSIONS, 'readwrite')
    const table = tx.objectStore(SESSIONS)
    // 驗證期間可能切換帳號，另一個分頁也可能已經更新或移除這筆備份。
    const cur = await promisify<LegacySession | undefined>(table.get(meetingId))
    if (cur && !cur.ownerId && this.access.ownerId() === ownerId) table.put({ ...cur, ownerId })
    await done(tx)
  }

  async list(): Promise<StoredSession[]> {
    const ownerId = this.access.ownerId()
    if (!ownerId) return []
    const db = await this.db()
    const read = () => promisify<LegacySession[]>(db.transaction(SESSIONS).objectStore(SESSIONS).getAll())
    const rows = await read()
    const legacy = rows.filter((row) => !row.ownerId)
    for (const row of legacy) {
      // 離線、查無會議或無權查看時保留原資料，下次再驗證。
      await this.verifyLegacy(db, ownerId, row.meetingId).catch(() => {})
    }
    const current = legacy.length ? await read() : rows
    if (ownerId !== this.access.ownerId()) return []
    return current.filter((row): row is StoredSession => row.ownerId === ownerId)
  }

  /** 依寫入順序組回錄音。確認擁有者後才讀取音檔內容。 */
  async getRecording(meetingId: string): Promise<Blob | null> {
    const db = await this.db()
    const tx = db.transaction([SESSIONS, CHUNKS])
    const meta = await this.owned(tx, meetingId)
    if (!meta) return null
    const parts = await readAudioParts(
      tx.objectStore(CHUNKS).index('meetingId').openCursor(meetingId),
      (cursor) => cursor.value.data,
    )
    if (meta.ownerId !== this.access.ownerId() || !parts.length) return null
    return new Blob(parts, { type: meta.mimeType })
  }

  async remove(meetingId: string): Promise<void> {
    const db = await this.db()
    const tx = db.transaction([SESSIONS, CHUNKS], 'readwrite')
    const meta = await this.owned(tx, meetingId)
    if (!meta) return
    const idx = tx.objectStore(CHUNKS).index('meetingId')
    const keys = await promisify(idx.getAllKeys(meetingId))
    if (meta.ownerId !== this.access.ownerId()) return
    tx.objectStore(SESSIONS).delete(meetingId)
    for (const k of keys) tx.objectStore(CHUNKS).delete(k)
    await done(tx)
  }
}
