// Build the offline edition from the same planner, without a site or account.
import { build } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import {fileURLToPath} from 'node:url'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
delete process.env.VITE_SHIXU_HOST
const patches={
  'main.tsx':[
    ['if (!hosted && !bridge) return','return'],
    ['!inDemo && (bridge || hosted) && (','false && (']
  ],
  'Tools.tsx':[
    ['本机自动备份最近的版本，顶部的“云同步”可连接手机。首次设置提醒时，请允许系统通知。','单机版自动保留最近的本地备份。首次设置提醒时，请允许系统通知。'],
    ['浏览器版保存在当前浏览器，不提供系统提醒。建议定期导出备份。','单机版使用本机浏览器存储。请定期导出备份，重装、换电脑或清理浏览数据前，请先导出完整备份。']
  ],
  'Editor.tsx':[
    ['个人计划在前台时会弹窗，Mac 支持系统通知。手机后台推送可在「设置与备份」中开启。','计划在前台时会弹窗，Mac 单机版另支持系统通知。']
  ]
}
await build({configFile:false,envFile:false,base:'./',build:{target:'safari16'},plugins:[{
 name:'standalone',enforce:'pre',transform(code,id){
   for(const [file,rules] of Object.entries(patches)){
     if(!id.endsWith('/src/'+file))continue
     for(const [match,replace] of rules){
       assert.ok(code.includes(match),'Review offline packaging for '+file)
       code=code.replace(match,replace)
     }
     return code
   }
 }
},viteSingleFile()]})
const html=readFileSync('dist/index.html','utf8')
assert.ok(html.includes('单机版')&&!html.includes('.netlify.app')&&!html.includes('shixu-cloud" content='))
