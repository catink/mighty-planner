// Only the data-free application shell is available offline. Never cache API or login responses.
const bucket='shixu-app-v1'
async function shell(){
 const response=await fetch('/', {credentials:'same-origin',cache:'reload',redirect:'manual'})
 if(response.ok && (response.headers.get('x-shixu-shell')==='1'||(await response.clone().text()).includes('<meta name="shixu-cloud" content="1">'))){
   const store=await caches.open(bucket)
   await store.put('/',response.clone())
 }
 return response
}
self.addEventListener('install',event=>event.waitUntil(shell().then(()=>self.skipWaiting())))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url)
 if(r.method!=='GET'||r.mode!=='navigate'||u.origin!==self.location.origin||u.pathname!=='/'||u.search)return
 event.respondWith(shell().catch(async()=>await caches.match('/')||Response.error()))
})

// A push must always result in a visible notification. Only use predefined
// copy, even if an older sender includes private titles, dates or links.
self.addEventListener('push', (event) => {
  let tag
  try {
    tag = event.data?.json()?.tag
  } catch {
    // Empty and non-JSON pushes use the same private reminder.
  }
  const test = tag === 'wudi-test'
  const safeTag = test || (typeof tag === 'string' && /^wudi-[a-f0-9]{32}$/.test(tag))
  event.waitUntil(
    self.registration.showNotification('无敌计划大王', {
      body: test ? '测试通知已送达。' : '有计划到提醒时间了，打开应用查看。',
      icon: '/icon-192.png',
      ...(safeTag ? {tag} : {}),
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) {
      const url = new URL(client.url)
      if (url.origin === self.location.origin && url.pathname === '/' && 'focus' in client) {
        try {
          return await client.focus()
        } catch {
          // An existing window may have closed while the notification was tapped.
        }
      }
    }
    return self.clients.openWindow('/')
  })())
})
