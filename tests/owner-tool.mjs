// Run from kit root after kit.mjs check. Test a temporary owner without any network.
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const dir = mkdtempSync(join(tmpdir(), 'kit-test-'))
const host = 'test-fixture.netlify.app'
const sha = (s) => createHash('sha256').update(s).digest('hex')
try {
  copyFileSync('kit.mjs', join(dir, 'kit.mjs'))
  mkdirSync(join(dir, 'personal/public'), { recursive: true })
  const run = (...args) =>
    spawnSync(process.execPath, ['--import', './fake.mjs', 'kit.mjs', ...args], {
      encoding: 'utf8',
      cwd: dir,
      env: { ...process.env, HOME: dir, USERPROFILE: dir, LOCALAPPDATA: dir },
    })
  writeFileSync(
    join(dir, 'fake.mjs'),
    `
  import fs from 'node:fs'
  import {makeHandler} from '${new URL('../personal/lib/server.mjs', import.meta.url).href}'
  const store={getWithMetadata:async()=>null,setJSON:async()=>({modified:true})}
  globalThis.fetch=async(url,opts)=>{
    if(new URL(url).hostname!=='test-fixture.netlify.app'||opts.redirect!=='error')throw Error('host')
    if(url.endsWith('/release.json'))return new Response(fs.readFileSync('personal/public/release.json'))
    return makeHandler(store,fs.readFileSync('digest','utf8'),()=>false)(new Request(url,opts))
  }`,
  )
  const result = run('init', host)
  assert.equal(result.status, 0)
  const file = result.stdout.trim().split('。').at(-1).trim()
  assert.ok(file.startsWith(dir))
  const key = readFileSync(file, 'utf8')
  assert.equal(key.length, 64)
  assert.notEqual(run('init', host).status, 0)
  assert.notEqual(run('init', 'bad.example.com').status, 0)
  assert.equal(readFileSync(file, 'utf8'), key)
  writeFileSync(join(dir, 'digest'), sha(key))
  const info = join(dir, 'personal/public/release.json')
  writeFileSync(info, '{}')
  assert.notEqual(run('pair', host).status, 0)
  writeFileSync(info, JSON.stringify({ installation: sha('installation:' + sha(key)) }))
  const res = run('pair', host)
  assert.equal(res.status, 0)
  assert.match(res.stdout, /[A-Z2-9]{4} [A-Z2-9]{4} [A-Z2-9]{4}/)
  assert.ok(!res.stdout.includes(key))
  assert.notEqual(run('revoke', host).status, 0)
  assert.equal(run('revoke', host, '--confirm').status, 0)
  console.log('PASS isolated init, repeat protection, target guard, issue and revoke via local handler')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
