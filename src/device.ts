// Isolate the public app shell from any plan records. Only the signed-in PWA
// can share this origin. Desktop data and its sync baseline use native files.
export const hosted = !!document.querySelector('meta[name="shixu-cloud"]')
export const personalSite = !!import.meta.env.VITE_SHIXU_HOST
export const siteURL = personalSite
  ? 'https://' + import.meta.env.VITE_SHIXU_HOST + '/'
  : 'https://unused.invalid/'
let opening: Promise<IDBDatabase> | undefined
async function db() {
  if (!opening)
    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('shixu-planner', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('device')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  return opening
}
export async function record(key: string, value?: string): Promise<string> {
  if ((key === 'plans' || key === 'head') && browserUser.startsWith('member-'))
    key = browserUser + '-' + key
  const storage = await db()
  return new Promise((resolve, reject) => {
    const tx = storage.transaction('device', value === undefined ? 'readonly' : 'readwrite')
    const store = tx.objectStore('device')
    const r =
      value === undefined ? store.get(key) : value === '' ? store.delete(key) : store.put(value, key)
    tx.oncomplete = () => resolve(value === undefined ? r.result || '' : 'ok')
    tx.onabort = () => reject(tx.error || new Error('本机存储不可用'))
    tx.onerror = () => reject(tx.error)
  })
}

// Keep the original paired account's IndexedDB keys unchanged. An invited
// member on this browser never reads or writes that account's local copy.
export let browserUser = ''
export async function selectIdentity(user?: string) {
  const id = user ?? (await record('lastIdentity'))
  if (id && !/^member-[a-f0-9]{32}$|^shixu-[a-f0-9]{24}$/.test(id)) throw Error('AUTH_REQUIRED')
  browserUser = id
  if (user !== undefined) await record('lastIdentity', user)
}
