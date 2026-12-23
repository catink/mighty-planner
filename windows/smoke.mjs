// Disposable Windows runner only. Exercise the public installer, no real planner profile.
import { chromium } from 'playwright'
import { execFileSync,spawn } from 'node:child_process'
import { existsSync, readFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
assert.equal(process.platform,'win32')
assert.equal(process.env.GITHUB_ACTIONS,'true')
const home=process.env.LOCALAPPDATA
const app=path.join(home,'Programs','MightyPlanner','MightyPlanner.exe')
const profile=path.join(home,'MightyPlanner','WebView2')
assert(!existsSync(app)&&!existsSync(profile))
mkdirSync('proof',{recursive:true})
const ps=cmd=>execFileSync('pwsh',['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; "+cmd],{encoding:'utf8',timeout:100000}).trim()
const run=(exe,args=[])=>execFileSync(exe,args,{stdio:'inherit',timeout:150000})
const release='https://github.com/catink/mighty-planner/releases/download/v2.2.0-desktop/Mighty-Planner-2.2.0-Windows-Setup.exe'
const installer=path.resolve('setup.exe')
console.log(ps('(Get-CimInstance Win32_OperatingSystem).Caption'))
run('curl.exe',['-fsSL','--retry','2',release,'-o',installer])
assert.equal(createHash('sha256').update(readFileSync(installer)).digest('hex'),'41f8758447d6dac86694a903de270108f7ce47c290bd088ae5ab4f6082e7c2b8')
console.log('PASS public SHA-256')
const runtime=()=>ps("$paths=@('HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients','HKCU:\\Software\\Microsoft\\EdgeUpdate\\Clients'); foreach ($dir in $paths){ if(Test-Path $dir){ Get-ChildItem $dir | Get-ItemProperty | Where-Object { $_.name -like '*WebView*' } | Select-Object -ExpandProperty pv } }; exit 0")
if(!runtime() && !existsSync(path.join(process.env['ProgramFiles(x86)'],'Microsoft','EdgeWebView','Application'))){
 run('curl.exe',['-fsSL','--retry','2','https://go.microsoft.com/fwlink/p/?LinkId=2124703','-o','webview.exe'])
 assert.match(ps("$s=Get-AuthenticodeSignature .\\webview.exe; if ($s.Status -ne 'Valid'){throw 'bad signature'}; $s.SignerCertificate.Subject"),/Microsoft Corporation/)
 run(path.resolve('webview.exe'),['/silent','/install'])
}
console.log('WebView2',runtime())
const label='无敌计划大王.lnk'
const shortcuts=['DesktopDirectory','Programs'].map(k=>path.join(ps("[Environment]::GetFolderPath('"+k+"')"),label))
const link=shortcut=>ps("Copy-Item -LiteralPath '"+shortcut+"' -Destination .\\verify.lnk -Force; $ws=New-Object -ComObject WScript.Shell; $lnk=$ws.CreateShortcut((Resolve-Path .\\verify.lnk).Path); Write-Output $lnk.TargetPath")
const uninstallKey='HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MightyPlannerDesktop'
async function install(){
 run(installer,['/S'])
 assert(existsSync(app))
 for(const s of shortcuts){assert(existsSync(s));const dest=link(s);console.log('Target:',dest);assert.equal(dest.toLowerCase(),app.toLowerCase())}
 assert.equal(ps("(Get-ItemProperty '"+uninstallKey+"').DisplayVersion"),'2.2.0')
 console.log('PASS install, desktop link, start menu, registry')
}
async function uninstall(){
 const exe=path.join(path.dirname(app),'Uninstall.exe')
 run(exe,['/S'])
 for(let i=0;i<60&&existsSync(app);i++)await sleep(250)
 assert(!existsSync(app))
 for(const s of shortcuts)assert(!existsSync(s))
 assert(existsSync(profile))
 assert.equal(ps("Test-Path '"+uninstallKey+"'"),'False')
 console.log('PASS uninstall and retained data directory')
}
async function open(round){
 const port=9520+round
 const child=spawn(app,[],{stdio:'ignore',env:{...process.env,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port='+port+' --remote-debugging-address=127.0.0.1 --force-renderer-accessibility'}})
 child.on('exit',code=>console.log('App exited',code));child.unref()
 const endpoint='http://127.0.0.1:'+port
 let browser,p
 for(let i=0;i<60&&!browser;i++){
   await sleep(400)
   try {
     const result=await (await fetch(endpoint+'/json/version')).json()
     if(i<5)console.log('Version',result.Browser)
     browser=await chromium.connectOverCDP(result.webSocketDebuggerUrl,{timeout:3500})
   }catch(e){if(i===2||i===10)console.log(e.message,e.cause?.code)}
 }
 if(!browser){
 console.log(ps("Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | Where-Object { $_.CommandLine -match 'MightyPlanner' } | ForEach-Object { [regex]::Matches($_.CommandLine,'--remote-debugging-port=[0-9]+|--type=[a-z-]+|--webview-exe-name=\\S+') | ForEach-Object { $_.Value } }"))
 console.log(ps("Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -eq "+port+" } | Select-Object LocalAddress,LocalPort|Out-String"))
 console.log(ps("Get-Process | Where-Object { $_.ProcessName -match 'MightyPlanner|msedgewebview2' } | Format-Table Name,Id,MainWindowTitle|Out-String"));throw Error('WebView did not start')}
 try{
   for(let i=0;i<40&&!p;i++){
     p=browser.contexts().flatMap(c=>c.pages()).find(page=>page.url().startsWith('file:'))
     if(!p)await sleep(300)
   }
   assert(p,'No app document')
   assert.equal(fileURLToPath(p.url()).toLowerCase(),path.join(home,'MightyPlanner','index.html').toLowerCase())
   p.setDefaultTimeout(8000)
   console.log(await p.title(),(await p.locator('body').innerText()).slice(0,90));await p.locator('.day').waitFor()
   const title=ps("[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-Process MightyPlanner).MainWindowTitle")
   console.log('PASS native process',title,await p.title())
   assert.match(title,/无敌计划大王/)
   await p.context().setOffline(true)
   const quick=p.getByLabel('快速添加',{exact:true})
   if(!round)for(let i=1;i<=6;i++){
     await quick.fill('安装验收第'+i+'项')
     await quick.press('Enter')
     await p.getByText('安装验收第'+i+'项',{exact:true}).waitFor()
   }
   await p.getByText('安装验收第6项',{exact:true}).waitFor()
   assert.equal(await p.locator('.day .task').count(),6)
   await p.screenshot({path:'proof/window-'+round+'.png'})
   console.log('PASS 6 plans, round',round)
   await sleep(1300)
 }finally{
   await browser.close()
   ps("$proc=Get-Process MightyPlanner; if (!$proc.CloseMainWindow()){throw 'window did not close'}; if (!$proc.WaitForExit(12000)){throw 'process still alive'}")
   await sleep(1300)
 }
}
await install()
await open(0)
await open(1)
await uninstall()
await install()
await open(2)
await uninstall()
console.log('PASS Windows desktop release')

