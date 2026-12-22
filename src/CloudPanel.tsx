import {
  Cloud,
  CloudOff,
  CheckCircle2,
  RefreshCw,
  Smartphone,
  LogIn,
  Download,
  TriangleAlert,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { bridge, native, download } from './io'
import { PairOptions } from './Pair'
import { siteURL, hosted, personalSite } from './device'
import { today } from './model'
import { Dialog } from './Editor'
import type { PlanSync, Status } from './sync'
import { useState } from 'react'

export function CloudBadge({ state, open }: { state: Status; open: () => void }) {
  const Icon =
    state.phase === 'ready'
      ? CheckCircle2
      : state.phase === 'offline'
        ? CloudOff
        : state.conflict || state.phase === 'problem'
          ? TriangleAlert
          : Cloud
  return (
    <button title="云同步与手机连接" className={'syncStatus sync-' + state.phase} onClick={open}>
      <Icon />
      {state.label}
    </button>
  )
}
export function CloudPanel({
  state,
  client,
  close,
  notify,
}: {
  state: Status
  client: PlanSync
  close: () => void
  notify: (message: string) => void
}) {
  const [busy, set] = useState(false)
  const c = state.conflict
  const auth = state.phase === 'login'
  const working = busy || state.phase === 'connecting'
  async function disconnect() {
    if (!confirm('断开后，这台 Mac 上的计划会保留，后续更改只保存在本机。是否断开？')) return
    set(true)
    if (!(await client.disconnect())) notify('正在同步，请稍后再试')
    set(false)
  }
  return (
    <Dialog label="云同步与手机连接" close={close}>
      <div className="cloudPanel">
        <div className="cloudTitle">
          <Cloud />
          <div>
            <b>{state.phase === 'local' ? '本机模式' : state.label}</b>
            <p>
              {state.at
                ? '云端最近更新于 ' + new Date(state.at).toLocaleString('zh-CN')
                : state.linked
                  ? personalSite
                    ? '已连接个人云端，按计划版本同步'
                    : '使用同一个 ChatGPT 账号同步两台设备'
                  : '在 iPhone 和 Mac 上共用一份计划'}
            </p>
          </div>
        </div>
        {state.detail && <p role="alert">{state.detail}</p>}
        {c ? (
          <section>
            <ul>
              {c.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
            <p>请选择冲突项优先采用哪一端的修改。建议先下载两端备份，尤其是遇到层级或日期异常时。</p>
            <div className="line">
              {(['local', 'cloud'] as const).map((k) => (
                <button
                  key={k}
                  onClick={() =>
                    download(
                      '无敌计划大王-' + k + '-' + today() + '.json',
                      JSON.stringify(k === 'local' ? c.local : c.cloud.data, null, 2),
                    ).catch(() => notify('导出失败'))
                  }
                >
                  <Download />
                  {k === 'local' ? '本机' : '云端'}备份
                </button>
              ))}
            </div>
            <div className="line">
              <button className="primary" onClick={() => client.resolve('local')}>
                优先本机
              </button>
              <button onClick={() => client.resolve('cloud')}>优先云端</button>
            </div>
          </section>
        ) : (
          <>
            {bridge && (!state.linked || auth) ? (
              <>
                <p>
                  {personalSite
                    ? '开启后，本机计划、清单、习惯、专注记录与复盘将与自己的 Netlify 云端合并。示例不会上传。'
                    : '用创建此私有站点的 ChatGPT 账号登录。连接后，本机计划、清单、习惯、专注记录与复盘将与云端合并。示例不会上传。'}
                </p>
                <button disabled={working} className="primary" onClick={() => client.connect()}>
                  <LogIn />
                  {working ? '正在连接…' : personalSite ? '开启云同步' : '登录并开启同步'}
                </button>
              </>
            ) : auth && hosted ? (
              <a
                className="loginLink"
                href={personalSite ? '/' : '/signin-with-chatgpt?return_to=%2F'}
                target="_top"
              >
                {personalSite ? '重新配对' : '重新登录'}
              </a>
            ) : (
              <button className="primary" onClick={() => client.refresh()}>
                <RefreshCw />
                立即同步
              </button>
            )}
            {state.linked && (
              <p>
                两端打开时自动更新。离线修改会暂存，联网并打开后继续同步。请在关机或换设备前确认顶部显示“已同步”。
              </p>
            )}
          </>
        )}
        {personalSite ? (
          bridge ? (
            <PairOptions active={state.linked && !auth} notify={notify} />
          ) : null
        ) : (
          <div className="qrArea">
            <div>
              <h3>
                <Smartphone />
                iPhone 使用方法
              </h3>
              <p>
                用 Safari 打开本站，登录同一账号。轻点“共享”，选择“添加到主屏幕”，打开“作为网页 App
                打开”。
              </p>
            </div>
            <QRCodeSVG value={siteURL} size={120} level="M" marginSize={3} />
          </div>
        )}
        {bridge && (
          <button
            className="link"
            onClick={() => native('cloudOpen').catch(() => notify('暂时无法打开浏览器'))}
          >
            在默认浏览器中打开同步版
          </button>
        )}
        {bridge && state.linked && (
          <button className="danger" disabled={working} onClick={disconnect}>
            断开这台 Mac 的同步
          </button>
        )}
        {hosted && (
          <p>这台设备会缓存离线副本，请只在自己的设备上使用。iPhone 上的系统提醒推送暂未启用。</p>
        )}
      </div>
    </Dialog>
  )
}
