// Loopback-only simulator. No Netlify credentials, persistence or external push.
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { makeHandler } from './personal/lib/server.mjs'

const asset = (name) => readFileSync(new URL('./personal/public/' + name, import.meta.url))
const demo = 'local-demo.netlify.app'
let html
try {
  html = asset('index.html').toString()
} catch {}
if (!html?.includes(demo)) throw Error('请先在独立体验目录运行 node kit.mjs build ' + demo)
const { validData } = await import('./personal/lib/model.mjs')
const rows = new Map()
const store = {
  async getWithMetadata(name) {
    return structuredClone(rows.get(name) ?? null)
  },
  async getMetadata(name) {
    const row = rows.get(name)
    return row ? structuredClone({ metadata: row.metadata, etag: row.etag }) : null
  },
  async set(name, text, opts) {
    return this.setJSON(name, JSON.parse(text), opts)
  },
  async setJSON(name, data, opts = {}) {
    const row = rows.get(name)
    if ((opts.onlyIfNew && row) || (opts.onlyIfMatch && opts.onlyIfMatch !== row?.etag))
      return { modified: false }
    const etag = randomUUID()
    rows.set(name, structuredClone({ data, metadata: opts.metadata ?? {}, etag }))
    return { modified: true, etag }
  },
}
const key = randomBytes(32).toString('hex')
const api = makeHandler(store, createHash('sha256').update(key).digest('hex'), validData)
const cookie = 'demo_' + randomBytes(12).toString('hex')
const types = {
  '/release.json': 'application/json',
  '/manifest.webmanifest': 'application/manifest+json',
  '/favicon.svg': 'image/svg+xml',
  '/icon-192.png': 'image/png',
  '/icon-512.png': 'image/png',
  '/maskable.png': 'image/png',
  '/apple-touch-icon.png': 'image/png',
}
let host, origin
const server = createServer(async (q, r) => {
  r.setHeader('Cache-Control', 'no-store')
  r.setHeader('Referrer-Policy', 'same-origin')
  r.setHeader('Content-Security-Policy', "connect-src 'self'; frame-ancestors 'none'; worker-src 'none'")
  r.setHeader('X-Content-Type-Options', 'nosniff')
  const stop = (n) => r.writeHead(n).end()
  try {
    if (q.headers.host !== host || (q.headers.origin && q.headers.origin !== origin)) return stop(403)
    const path = q.url.split('?')[0]
    if (q.method === 'GET') {
      if (path === '/' || path === '/index.html')
        return r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html)
      if (!Object.hasOwn(types, path)) return stop(404)
      const data = asset(path.slice(1))
      return r.writeHead(200, { 'Content-Type': types[path] }).end(data)
    }
    if (
      q.method !== 'POST' ||
      q.headers.origin !== origin ||
      !['/api/session', '/api/plan'].includes(path)
    )
      return stop(403)
    const chunks = []
    let size = 0
    for await (const chunk of q) {
      if ((size += chunk.length) > 1804096) return stop(413)
      chunks.push(chunk)
    }
    // Map only our temporary HTTP cookie. Never pass through unrelated localhost cookies.
    const ticket = (q.headers.cookie || '').split(/;\s*/).find((v) => v.startsWith(cookie + '='))
    const response = await api(
      new Request(origin + path, {
        method: 'POST',
        headers: {
          ...q.headers,
          authorization: '',
          cookie: ticket?.replace(cookie, '__Host-shixu') || '',
        },
        body: Buffer.concat(chunks),
      }),
    )
    const headers = Object.fromEntries(response.headers)
    if (headers['set-cookie'])
      headers['set-cookie'] = headers['set-cookie']
        .replace('__Host-shixu', cookie)
        .replace('; Secure', '')
        .replace(/; Max-Age=[1-9]\d*/, '')
    r.writeHead(response.status, headers).end(await response.text())
  } catch {
    if (!r.headersSent) stop(500)
    else r.destroy()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
host = '127.0.0.1:' + server.address().port
origin = 'http://' + host
html = html.replaceAll('https://' + demo, origin).replace('<title>', '<title>本机临时演示 · ')
console.log('本机体验（请只填虚构内容，结束后清空服务端内存）', origin)
console.log('每台设备单独配对。上一台连接成功后，回到这里按回车换新码。Ctrl+C 退出。')
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity })
lines.on('SIGINT', () => process.exit())
async function grant() {
  const reply = await api(
    new Request(origin + '/api/pair', {
      method: 'POST',
      body: '{}',
      headers: {
        'x-shixu-client': 'planner',
        'content-type': 'application/json',
        authorization: 'Bearer ' + key,
      },
    }),
  )
  if (!reply.ok) throw Error('本机发码失败，请按回车重试')
  console.log('一次性配对码（5 分钟内使用）', (await reply.json()).code)
}
await grant()
for await (const line of lines) await grant()
server.close()
