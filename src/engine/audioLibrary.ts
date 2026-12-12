import type { TrackId } from '../types'

export interface StoredAudio {
  id: TrackId
  file: File
  name: string
  duration: number
}

const store = 'bindings'
let opening: Promise<IDBDatabase> | undefined

function database() {
  if (!opening) {
    const attempt = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('vinyl-worlds-audio', 1)
      request.onupgradeneeded = () => request.result.createObjectStore(store, { keyPath: 'id' })
      request.onsuccess = () => {
        request.result.onversionchange = () => { request.result.close(); opening = undefined }
        resolve(request.result)
      }
      request.onerror = () => reject(request.error)
      request.onblocked = () => reject(new Error('Audio storage is busy.'))
    })
    opening = attempt
    void attempt.catch(() => { if (opening === attempt) opening = undefined })
  }
  return opening
}

async function transaction<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await database()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode)
    const request = operation(tx.objectStore(store))
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error ?? new Error('Audio storage was interrupted.'))
  })
}

export const listAudioBindings = () => transaction<StoredAudio[]>('readonly', (records) => records.getAll())
export const putAudioBinding = (clip: StoredAudio) => transaction('readwrite', (records) => records.put(clip))
export const deleteAudioBinding = (id: TrackId) => transaction('readwrite', (records) => records.delete(id))
