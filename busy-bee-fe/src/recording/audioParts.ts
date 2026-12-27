/** 每 64 段合併一次，減少長時間錄音持有的 Blob 物件數。保留壓縮音訊，備份失敗仍可上傳。 */
export class AudioParts {
  private batches: Blob[] = []
  private tail: Blob[] = []

  append(chunk: Blob) {
    if (!chunk.size) return
    this.tail.push(chunk)
    if (this.tail.length >= 64) {
      this.batches.push(new Blob(this.tail))
      this.tail = []
    }
  }

  parts(): Blob[] {
    return [...this.batches, ...this.tail]
  }
}

/** 救回時逐筆轉成 Blob，不讓整場錄音的 ArrayBuffer 與組好的檔案同時留在 JS 記憶體。 */
export function readAudioParts(
  request: IDBRequest<IDBCursorWithValue | null>,
  data: (cursor: IDBCursorWithValue) => ArrayBuffer,
): Promise<Blob[]> {
  const audio = new AudioParts()
  return new Promise((resolve, reject) => {
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) {
        resolve(audio.parts())
        return
      }
      try {
        audio.append(new Blob([data(cursor)]))
        cursor.continue()
      } catch (error) {
        reject(error)
      }
    }
  })
}
