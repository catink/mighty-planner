import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const [, , action, host, option] = process.argv
const fail = (message) => {
  throw Error(message)
}
if (
  !['build', 'init', 'prepare', 'pair', 'revoke', 'mac', 'check'].includes(action) ||
  !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.netlify\.app$/.test(host)
)
  fail('用法 node kit.mjs build|init|prepare|pair|revoke|mac|check 主机名（只填 xxx.netlify.app）')
const mac = process.platform === 'darwin',
  win = process.platform === 'win32'
const base = mac
  ? path.join(os.homedir(), 'Library', 'Application Support')
  : win
    ? process.env.LOCALAPPDATA || fail('缺少 LOCALAPPDATA')
    : path.join(os.homedir(), '.local', 'share')
const folder = path.join(base, 'PlannerKit', host)
const file = path.join(folder, 'owner.key')
const sha = (s) => createHash('sha256').update(s).digest('hex')
function key() {
  if (!fs.existsSync(file)) fail('未找到本站密钥。已有站点请从私密备份恢复，新站才执行 init。')
  const stat = fs.lstatSync(file)
  if (
    !stat.isFile() ||
    stat.nlink !== 1 ||
    (!win && (stat.uid !== process.getuid() || stat.mode & 0o077))
  )
    fail('请检查密钥权限和所有权')
  const value = fs.readFileSync(file, 'utf8')
  if (!/^[a-f0-9]{64}$/.test(value)) fail('密钥格式异常')
  return value
}
function run(args, bin = process.execPath) {
  const child = spawnSync(bin, args, {
    stdio: 'inherit',
    env: { ...process.env, VITE_SHIXU_HOST: host },
  })
  if (child.status !== 0) fail('步骤失败 ' + args.join(' '))
}
const pub = 'personal/public/'
function build() {
  run(['node_modules/typescript/bin/tsc', '--noEmit'])
  run(['node_modules/vite/bin/vite.js', 'build'])
  run(['prepare-cloud.mjs'])
  const allowed = [
    'index.html',
    'manifest.webmanifest',
    'sw.js',
    'icon-192.png',
    'icon-512.png',
    'maskable.png',
    'apple-touch-icon.png',
    'favicon.svg',
    'THIRD_PARTY_NOTICES.txt',
    'release.json',
  ]
  const files = fs.readdirSync(pub)
  if (
    files.length !== allowed.length ||
    files.some((n) => !allowed.includes(n) || !fs.lstatSync(pub + n).isFile())
  )
    fail('公开目录文件不符，请用全新解压目录')
  console.log('构建完成', host)
}
if (action === 'build' || action === 'check') {
  build()
  if (action === 'check') {
    run([
      '--import',
      'tsx',
      '--test',
      ...fs
        .readdirSync('tests')
        .filter((n) => n.endsWith('.test.ts'))
        .map((n) => 'tests/' + n),
    ])
    run(['--test', 'personal/team-ops.test.mjs', 'personal/push.test.mjs'])
    run(['personal/member.test.mjs'])
  }
} else {
  if (host === 'local-demo.netlify.app') fail('本地体验保留名，不能用于部署和配对')
  if (action === 'init') {
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
    if (fs.existsSync(file)) fail('已有密钥，拒绝覆盖。更新时执行 prepare')
    fs.writeFileSync(file, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 })
    key()
    console.log('已生成私密文件，请单独加密备份，勿发送给 AI 或其他人。', file)
  } else if (action === 'prepare') {
    const value = key(),
      digest = sha(value)
    build()
    const rel = pub + 'release.json'
    fs.writeFileSync(
      rel,
      JSON.stringify({
        ...JSON.parse(fs.readFileSync(rel)),
        installation: sha('installation:' + digest),
      }),
    )
    for (const name of fs.readdirSync(pub)) {
      const b = fs.readFileSync(pub + name)
      if (b.includes(value) || b.includes(digest)) fail('发现私密信息，禁止发布')
    }
    fs.writeFileSync('personal/lib/owner.mjs', "export const ownerHash='" + digest + "'\n", {
      mode: 0o600,
    })
    console.log('已就绪，尚未发布。请核对目标项目及发布授权。')
  } else if (action === 'mac') {
    if (!mac) fail('仅限 macOS，其他平台请使用 PWA')
    run(['kit.mjs', 'prepare', host])
    run(['native/build.sh'], 'bash')
  } else {
    if (action === 'revoke' && option !== '--confirm')
      fail('将撤销站点所有者的全部网页会话。确认后追加 --confirm')
    const value = key(),
      baseURL = 'https://' + host
    const request = async (route, opts = {}) => {
      const res = await fetch(baseURL + route, {
        ...opts,
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(20000),
      })
      if (!res.ok) fail('请求失败 HTTP ' + res.status + '，请检查站点、版本及密钥')
      return res.json()
    }
    const info = await request('/release.json')
    if (info.installation !== sha('installation:' + sha(value)))
      fail('部署与密钥不匹配，已停止。核对域名、备份和 prepare 产物')
    const res = await request('/api/' + action, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + value,
        'X-Shixu-Client': 'planner',
        'Content-Type': 'application/json',
      },
      body: '{}',
    })
    if (action === 'pair' && /^[A-Z2-9]{12}$/.test(res.code))
      console.log('仅限本人，五分钟内在一台设备输入', res.code.match(/.{4}/g).join(' '))
    else if (action === 'revoke' && res.ok) console.log('已撤销所有者网页配对')
    else fail('云端返回异常，请核对部署')
  }
}
