import type { Language, Scenario } from '../services/api/client'
import { formatFileStamp } from '../utils/format'
import { readAudioParts } from './audioParts'

export interface RecordingSettings {
  ownerId: string
  scenario: Scenario
  language: Language
  projectId?: string
}

export interface RecordingDraft extends RecordingSettings {
  id: string
  startedAt: number
  mimeType: string
  bytes: number
}

export function recordingFile(parts: BlobPart[], mimeType: string, startedAt: number): File {
  const ext = mimeType.startsWith('audio/mp4') ? 'm4a' : 'webm'
  return new File(parts, `錄音 ${formatFileStamp(new Date(startedAt))}.${ext}`, { type: mimeType })
}

const DRAFTS = 'drafts'
const CHUNKS = 'chunks'

// 一般錄音尚無後端 meetingId，與即時會議分庫，所有讀寫均以登入者 uid 為第一層鍵。
let opening: Promise<IDBDatabase> | undefined
function openDB(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('busybee-recordings', 1)
    req.onupgradeneeded = () => {
      const db = req.result
      db.createObjectStore(DRAFTS, { keyPath: ['ownerId', 'id'] }).createIndex('owner', 'ownerId')
      db.createObjectStore(CHUNKS)
    }
    req.onsuccess = () => {
      const db = req.result
      db.onclose = () => { opening = undefined }
      db.onversionchange = () => {
        db.close()
        opening = undefined
      }
      resolve(db)
    }
    req.onerror = () => reject(req.error)
  }).catch((error) => {
    opening = undefined
    throw error
  })
  return opening
}

function read<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function commit(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}

function range(ownerId: string, id: string) {
  return IDBKeyRange.bound([ownerId, id, 0], [ownerId, id, Number.MAX_SAFE_INTEGER])
}

async function append(draft: RecordingDraft, chunk: Blob): Promise<void> {
  const data = await chunk.arrayBuffer()
  const db = await openDB()
  const tx = db.transaction([DRAFTS, CHUNKS], 'readwrite')
  // 同筆交易保存音訊和累計大小；位元組偏移量即播放順序。
  tx.objectStore(CHUNKS).add(data, [draft.ownerId, draft.id, draft.bytes])
  draft.bytes += data.byteLength
  tx.objectStore(DRAFTS).put(draft)
  await commit(tx)
}

async function remove({ ownerId, id }: RecordingDraft) {
  const db = await openDB()
  const tx = db.transaction([DRAFTS, CHUNKS], 'readwrite')
  tx.objectStore(DRAFTS).delete([ownerId, id])
  tx.objectStore(CHUNKS).delete(range(ownerId, id))
  await commit(tx)
}

// 每段錄音獨立持鎖，涵蓋暫停、中斷、讀取、上傳與重試。分頁意外關閉由瀏覽器釋放。
// 無法取得鎖時只保留記憶體錄音，避免把別的分頁還在寫入的片段當成可捨棄的備份。
function lock(id: string): Promise<() => void> {
  return new Promise((resolve, reject) => {
    navigator.locks.request(`busybee-recording-${id}`, { ifAvailable: true }, (held) => {
      if (!held) return reject(new Error('其他分頁正在使用這段錄音。'))
      return new Promise<void>((release) => resolve(release))
    }).catch(reject)
  })
}

export async function listDrafts(ownerId: string): Promise<RecordingDraft[]> {
  const db = await openDB()
  const drafts: RecordingDraft[] = await read(db.transaction(DRAFTS).objectStore(DRAFTS).index('owner').getAll(ownerId))
  if (!drafts.length) return []
  const { held } = await navigator.locks.query()
  const busy = new Set(held?.map((entry) => entry.name))
  return drafts
    .filter((d) => !busy.has(`busybee-recording-${d.id}`))
    .sort((a, b) => b.startedAt - a.startedAt)
}

export interface RecordingBackup {
  draft: RecordingDraft
  /** 保留檔案、讓其他分頁可以救回。 */
  release(): Promise<void>
  /** 僅供成功上傳或使用者確認捨棄時呼叫。 */
  remove(): Promise<void>
}

export function startBackup(settings: RecordingSettings, mimeType: string, warn: () => void) {
  const draft = { ...settings, id: crypto.randomUUID(), startedAt: Date.now(), mimeType, bytes: 0 }
  let unlock: (() => void) | undefined
  let failed = false
  let closed = false
  function fail() {
    failed = true
    warn()
  }

  // 先串起寫入順序再讀取 Blob，避免非同步轉檔打亂前後。失敗即停在可救回的連續前段。
  let pending = lock(draft.id).then(async (release) => {
    unlock = release
    await openDB()
  }).catch(fail)
  async function close(clear: boolean) {
    if (closed) return
    closed = true
    await pending
    try {
      if (clear && unlock && draft.bytes) await remove(draft)
    } finally {
      unlock?.()
      unlock = undefined
    }
  }

  return {
    draft,
    append(chunk: Blob) {
      if (closed || failed || !chunk.size) return
      pending = pending.then(() => {
        if (!failed) return append(draft, chunk)
      }).catch(fail)
    },
    release: () => close(false),
    remove: () => close(true),
  }
}

// 操作前重新取鎖並讀取 metadata；清單可能已被其他分頁的成功上傳或刪除作廢。
export async function claimDraft(ownerId: string, id: string) {
  const unlock = await lock(id)
  let closed = false
  try {
    const db = await openDB()
    const draft: RecordingDraft | undefined = await read(db.transaction(DRAFTS).objectStore(DRAFTS).get([ownerId, id]))
    if (!draft) throw new Error('這段錄音已經處理完畢。')
    return {
      draft,
      async file() {
        if (closed) throw new Error('這段錄音已經處理完畢。')
        const chunks = await readAudioParts(
          db.transaction(CHUNKS).objectStore(CHUNKS).openCursor(range(ownerId, id)),
          (cursor) => cursor.value,
        )
        if (closed) throw new Error('這段錄音已經處理完畢。')
        const file = recordingFile(chunks, draft.mimeType, draft.startedAt)
        if (!file.size || file.size !== draft.bytes) throw new Error('錄音備份不完整，無法上傳。')
        return file
      },
      async release() {
        if (closed) return
        closed = true
        unlock()
      },
      async remove() {
        if (closed) return
        closed = true
        try {
          await remove(draft)
        } finally {
          unlock()
        }
      },
    }
  } catch (error) {
    unlock()
    throw error
  }
}
