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
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.toUpperCase().startsWith('WEBVIEW2_')))
 const child=spawn(app,[],{stdio:'ignore',env:{...env,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port='+port+' --remote-debugging-address=127.0.0.1 --force-renderer-accessibility'}})
 child.on('exit',code=>console.log('App exited',code));child.unref()
 const endpoint='http://127.0.0.1:'+port
 let browser,p
 for(let i=0;i<16&&!browser;i++){
   await sleep(400)
   try {
     const result=await (await fetch(endpoint+'/json/version')).json()
     if(i<5)console.log('Version',result.Browser)
     browser=await chromium.connectOverCDP(result.webSocketDebuggerUrl,{timeout:3500})
   }catch(e){if(i===2||i===10)console.log(e.message,e.cause?.code)}
 }
 try{
   if(!browser){
    console.log('Using native window automation')
    const result=ps('$round='+round+'; '+"[Console]::OutputEncoding=[Text.Encoding]::UTF8\n$ErrorActionPreference='Stop'\nAdd-Type -AssemblyName UIAutomationClient\nAdd-Type -AssemblyName UIAutomationTypes\nAdd-Type -AssemblyName System.Drawing\nAdd-Type -AssemblyName System.Windows.Forms\nAdd-Type -TypeDefinition @\"\nusing System;\nusing System.Runtime.InteropServices;\npublic class WinTest {\n [DllImport(\"user32.dll\")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, int flags);\n [DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(IntPtr h);\n [DllImport(\"user32.dll\")] public static extern bool ShowWindow(IntPtr h,int cmd);\n [DllImport(\"user32.dll\")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);\n}\n\"@\n$proc=Get-Process MightyPlanner\n$h=$proc.MainWindowHandle\n[void][WinTest]::SetForegroundWindow($h)\n$root=[System.Windows.Automation.AutomationElement]::FromHandle($h)\nfunction Read-Controls {\n $root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)\n}\nfunction Capture-App($file) {\n $r=$root.Current.BoundingRectangle\n $img=New-Object Drawing.Bitmap ([int]$r.Width),([int]$r.Height)\n $g=[Drawing.Graphics]::FromImage($img)\n $dc=$g.GetHdc()\n [void][WinTest]::PrintWindow($h,$dc,2)\n $g.ReleaseHdc($dc)\n $g.Dispose()\n $img.Save((Join-Path $pwd \"proof/$file.png\"))\n}\nStart-Sleep -Milliseconds 900\n$all=Read-Controls\nCapture-App \"before-$round\"\nWrite-Output \"Native accessible controls $($all.Count)\"\n$all | Select-Object -First 100 | ForEach-Object { $_.Current.ControlType.ProgrammaticName+' '+$_.Current.Name } | Out-File \"proof/ui-$round.txt\"\nif($round -eq 0) {\n $edit=$all | Where-Object { $_.Current.ControlType.ProgrammaticName -eq 'ControlType.Edit' -and $_.Current.Name -match '快速添加' } | Select-Object -First 1\n if(!$edit){$edit=$all|Where-Object { $_.Current.ControlType.ProgrammaticName -eq 'ControlType.Edit' } |Select-Object -First 1}\n if($edit){\n   $edit.SetFocus()\n   Start-Sleep -Milliseconds 400\n   foreach($i in 1..6){\n     [System.Windows.Forms.SendKeys]::SendWait(\"PlannerTest$i{ENTER}\")\n     Start-Sleep -Milliseconds 300\n   }\n }\n}\nStart-Sleep -Milliseconds 550\nCapture-App \"after-$round\"\n$all=Read-Controls\n$done=0\nforeach($i in 1..6){\n if($all | Where-Object { $_.Current.Name -match \"PlannerTest$i\" }) {$done++}\n}\nWrite-Output \"PLANS=$done\"\n")
    console.log(result)
    return result.includes('PLANS=6')
   }
   for(let i=0;i<40&&!p;i++){
     p=browser.contexts().flatMap(c=>c.pages()).find(page=>page.url().startsWith('file:'))
     if(!p)await sleep(300)
   }
   assert(p,'No app document')
   assert.equal(fileURLToPath(p.url()).toLowerCase(),path.join(home,'MightyPlanner','index.html').toLowerCase())
   p.setDefaultTimeout(8000)
   await p.locator('.day').waitFor()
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
   return true
 }finally{
   await browser?.close()
   ps("$proc=Get-Process MightyPlanner; if (!$proc.CloseMainWindow()){throw 'window did not close'}; if (!$proc.WaitForExit(12000)){throw 'process still alive'}")
   await sleep(1300)
 }
}
await install()
const first=await open(0)
const second=await open(1)
await uninstall()
await install()
const last=await open(2)
await uninstall()
assert(first && second && last, 'inspect native snapshots for input or persistence issue')
console.log('PASS Windows desktop release')

