import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const entries = readFileSync(new URL('SHA256SUMS.txt', import.meta.url), 'utf8')
  .trimEnd()
  .split(/\r?\n/)
for (const line of entries) {
  const match = /^([a-f0-9]{64})  ([\w./-]+)$/.exec(line)
  if (!match || match[2].includes('..') || match[2].startsWith('/')) throw Error('清单异常')
  const data = readFileSync(new URL(match[2], import.meta.url))
  if (createHash('sha256').update(data).digest('hex') !== match[1]) throw Error('文件已变化 ' + match[2])
}
console.log('完整性核对通过，共 ' + entries.length + ' 个原始文件。校验仅检查所列文件，不能证明来源。')
