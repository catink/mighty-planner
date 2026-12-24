// Local component test: only a fake same-origin endpoint, no provider or credentials.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
const bundle = await build({
  stdin: {
    contents: `
import {createRoot} from 'react-dom/client'
import {useState} from 'react'
import {YearFeature} from './src/YearFilm'
import {newTask} from './src/model'
function App(){
 const [data,set]=useState({tasks:[newTask({done:Date.parse('2025-02-01'),title:'私人标题',notes:'私人备注'})],lists:[],focus:[],habits:[],reviews:{}})
 return <YearFeature data={data} year={2025} cloud={true} demo={false} onSave={(key,value)=>set({...data,reviews:{[key]:value}})} />
}
createRoot(document.getElementById('root')).render(<App/>)
`,
    resolveDir: process.cwd(),
    loader: 'tsx',
  },
  define: { 'import.meta.env': '{}' },
  jsx: 'automatic',
  outdir: 'output',
  bundle: true,
  write: false,
})
const b = await chromium.launch({ channel: 'chrome' })
try {
  const page = await b.newPage()
  const calls = []
  page.setDefaultTimeout(4000)
  await page.clock.setFixedTime(new Date('2025-12-31T10:00:00+08:00'))
  await page.route('**/*', (route) => {
    const req = route.request()
    if (req.url() === 'https://planner.invalid/')
      return route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' })
    calls.push([req.url(), req.method(), req.postDataJSON()])
    return route.fulfill({
      json: {
        film: {
          year: 2025,
          facts: {
            count: 1,
            days: 1,
            minutes: 0,
            habits: 0,
            topList: '',
            topCount: 0,
            topHabit: '',
            habitDays: 0,
            highlights: ['示例'],
          },
          reflection: '你的第一步。',
          encouragement: '愿你继续向前。',
          advice: '先定一件小事。',
        },
      },
    })
  })
  await page.goto('https://planner.invalid/')
  await page.addScriptTag({ content: bundle.outputFiles.find((x) => x.path.endsWith('.js')).text })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await page.locator('.yearFeature').waitFor()
  assert.equal(calls.length, 0)
  await click('生成年度短片')
  await page.locator('canvas').waitFor()
  await click('关闭短片')
  await click('播放年度短片')
  await page.locator('canvas').waitFor()
  assert.deepEqual(calls, [
    ['https://planner.invalid/api/plan', 'POST', { annual: { year: 2025, consent: true } }],
  ])
  console.log('PASS cloud annual: zero initial calls, one explicit request, zero replay calls')
} finally {
  await b.close()
}
