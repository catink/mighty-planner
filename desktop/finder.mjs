import {chromium} from 'playwright'
const browser=await chromium.launch({channel:'chrome'})
try{
const page=await browser.newPage({viewport:{width:640,height:370}})
await page.setContent(`<!doctype html><meta charset="utf-8"><style>
body{margin:0;text-align:center;font-family:"PingFang SC",sans-serif;background:linear-gradient(135deg,#eef3ff,#fbfbff 55%,#e9f5fe);color:#172951}
h1{font-size:25px;margin:36px 0 6px}p{font-size:14px;margin:0;color:#485e86}
svg{position:absolute;left:267px;top:158px}footer{position:absolute;bottom:24px;width:100%;color:#657392;font-size:12px;letter-spacing:1px}
</style><h1>无敌计划大王</h1><p>将左侧的应用拖到右侧「应用程序」文件夹</p>
<svg width="106" height="64" viewBox="0 0 106 64"><path d="M8 31 H96 M77 12 L96 31 L77 50" fill="none" stroke="#486dea" stroke-linecap="round" stroke-linejoin="round" stroke-width="6"/></svg>
<footer>MIGHTY PLANNER　 /　 单机版　 2.2.1</footer>`)
for(const scale of [1,2]){
const v=await browser.newPage({viewport:{width:640,height:370},deviceScaleFactor:scale})
await v.setContent(await page.content())
await v.screenshot({path:'build/installer'+(scale===2?'@2x':'')+'.png'})
}
}finally{await browser.close()}
