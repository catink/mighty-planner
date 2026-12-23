import {chromium,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {readFile,mkdtemp} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
for(const engine of [chromium,webkit]){
const home=await mkdtemp(resolve('build/qa-'+engine.name()+'-'))
const wk=engine===webkit?await webkit.launch():null
const fixed=wk?await wk.newContext():null
for(const round of [1,2]){
 const ctx=fixed??await engine.launchPersistentContext(home,{headless:true,acceptDownloads:true,...(engine===chromium?{channel:'chrome',offline:true}:{})})
 try{
 const p=await ctx.newPage()
 p.setDefaultTimeout(3500)
 const net=[]
 await p.route(/^https?:/,route=>{net.push(route.request().url());return route.abort()})
 await p.goto(pathToFileURL(resolve(process.argv[2])).href)
 await p.locator('.day').waitFor()
 assert.equal(await p.locator('.trialBar,.syncStatus').count(),0)
 if(round===1){
 const input=p.getByLabel('快速添加',{exact:true})
 for(let i=1;i<=6;i++){await input.fill('独立复现'+i);await input.press('Enter');await p.getByText('独立复现'+i,{exact:true}).waitFor()}
 }else{
 await p.getByText('独立复现6',{exact:true}).waitFor()
 await p.getByText('设置与备份',{exact:true}).click()
 const dl=p.waitForEvent('download')
 await p.getByRole('button',{name:/导出完整备份/}).click()
 const data=JSON.parse(await readFile(await (await dl).path(),'utf8'))
 assert.equal(data.tasks.length,6)
 console.log('PASS',engine.name(),'reopen 6 items and export')
 }
 assert.deepEqual(net,[])
 }finally{if(wk){for(const tab of ctx.pages())await tab.close()}else await ctx.close()}
}
await wk?.close()
}
