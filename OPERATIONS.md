# 从原项目走过的弯路到独立维护

这份记录适合负责排障、修改和升级的 AI。看到一个错误提示时先复现、留证据、再改对应层。勿把本人设备与团队成员混用。界面操作与受邀设备找回见 [CLIENT.md](CLIENT.md)。

## 一　先判断故障在哪一层

| 原项目遇到的情况 | 当时处理与本包保留的做法 | 在新环境里怎么验证 |
|---|---|---|
| 原托管入口遭 Cloudflare 拦截，电脑也会被挡 | 改用独立 Netlify 账号，静态网页和 API 保持同源。老托管地址已经移除 | 手机蜂窝、Wi-Fi、电脑分别打开正式根页面与 /release.json。遇到平台拦截先解决可达性，别把配对码当成网络修复手段 |
| 页面能开，iPhone 配对却只报暂时无法连接 | 排查过 WebKit 同源 POST 的 Origin 丢失问题。保留 netlify.toml 的 Referrer-Policy 和客户端 same-origin。服务端继续校验来源 | 对照 personal/test.mjs 的 HTTPS 测试，看 /api/session 和 /api/plan 的状态、Origin 是否等于本站。检查是否被代理重写、跨域跳转、返回了 HTML。不要放宽服务端校验 |
| 曾经只有 Mac 能签发第一组所有者码 | 新增 kit.mjs，把密钥生成、站点校验和发码放到 Node。每个站点单独保存密钥。Mac 也可选用原生外壳 | Windows 或 Linux 上直接从终端签发，两台设备分别领码。管理电脑休眠后手机仍应能操作云计划 |
| 电脑提醒正常，手机已允许却没有提醒设置 | 手机当时仍有旧版网页缓存。加入版本号、检查更新、登记状态与单独测试通知。检查 /release.json 与页面 wudi-build 是否一致 | 保存草稿与备份后联网重开原图标。检查当前版本及「权限」「本机推送」两行。更新不要抢在编辑过程中刷新 |
| 通知发出了，来源或图标名称仍是旧名称 | 核对 index.html、prepare-cloud.mjs、manifest.webmanifest、sw.js 和 Mac 的 Info.plist。系统会保留安装时名称，重装可能换成新存储空间 | 先保留旧入口和备份，在新入口配对、核对计划、重开通知后再考虑移除旧入口。通知正文与系统显示的来源名分开检查 |
| 图标外圈留白或轮廓不协调 | Apple 触屏图标、普通 PWA、maskable 图和 Mac 多尺寸 icns 分开制作 | 普通网页直接使用 cloud/public 的成品。Mac 构建运行 icon.mjs 校验。Android 检查系统不同裁切，Mac 检查程序坞和应用列表 |
| 多层计划编辑太复杂，手机清单不直观 | 标题优先，次要设置收纳。快速新增可选清单，窄屏任务行可见归属，层级目标单独展示 | 测试长标题、窄屏、触控、同一事项在不同视图联动，检查日→周→月→季→年关联并尝试取消关联。个人层级和团队共享事项应分别验收 |
| 短期内免费额度迅速下降 | 多次正式发布本身就会累计费用。改为本地开发、测试后集中发布 | 先从控制台按类别拆分用量，记录不发布的连续 3 天，分清开发与真实使用 |

## 二　部署与调试对照表

| 症状 | 建议先查 |
|---|---|
| npm ci 失败或没有 rollup、esbuild 平台包 | 核对 OS、CPU、Node 和 npm 版本以及 npm 官方源可达性，检查是否设置 omit=dev、omit=optional 或禁用安装脚本。在空目录用对应锁文件重装，不跨平台复制依赖。不要禁用 TLS 校验 |
| 找不到 lib/model.mjs 或 site.mjs | 是生成文件，先在根目录运行 kit 的 build 或 check。真正上线用 prepare。service worker、manifest 等原料只在 cloud/public，CLI 发布目录是 personal/public |
| 找不到 owner.mjs、远端 503 | 确认同一系统账户、原始主机名、原密钥、prepare 和两个函数均成功。检查 Blobs 站点上下文和函数错误。不要把空值写进 owner.mjs |
| 安装标识不一致 | 先查是否错站或错密钥。如果在 prepare 后又执行了 build 或 check，重新 prepare 并比对 release.json。确认目标后再决定是否需要重新发布 |
| 新增项目时已存在、发布指向其他项目 | 在 personal 目录核对 status 与控制台的项目 ID。新站重选名字，旧站先备份并用 link --id 显式指向本人原项目。不要删除现有项目来解决关联问题 |
| 401、403、404 | 先区分 API 路径。pair 的 401 查密钥。session 的 401 查设备码、是否过期、被使用或又签发新码。plan 的 401 查同源会话。403 查身份权限和请求来源。404 或 HTML 查函数路由与实际发布目录。直接用地址栏 GET API 不是合规测试 |
| 409、413、429 | 409 查并发、旧版本或重复加入，刷新后确认双方改动。413 查大小及团队限制，个人计划接口约 1.8 MB。429 查设备配额和测试频率，短时间不要反复点测试通知 |
| 脚本执行后没有后台推送 | 本机演示禁用推送。正式部署检查 reminders 运行日志、个人计划提醒时间、有效会话和订阅。直接测试通知间隔至少 20 秒。网络不可达、系统节电、勿扰、浏览器被强制停止或设备不支持推送均可能影响结果 |
| 页面可用但改动不出现 | 两端保持可见，退出未保存编辑，查账号、空间和过滤器。通常活跃约 4 秒检查一次，闲置 2 分钟后约 30 秒。隐藏且无待上传改动时暂停常规请求，回到前台再刷新。冲突先分别备份，再选择保留端 |

## 三　工作原理与要保留的边界

- src/sync.ts、merge.ts、device.ts 管理个人同步。网页以 IndexedDB 保存本地状态，远端用版本号。无变化只返回元数据。src/Teams.tsx 和 team.ts 负责团队。后端 personal/lib/server.mjs 使用 Blobs 的条件写入，team-ops.mjs 每次核对角色和版本。不能只隐藏按钮来实现权限。
- personal/functions/shixu.mjs 处理 /api/*。pair、revoke 由管理密钥授权，session 用一次性码换浏览器会话，plan 管个人及团队，push 管当前设备。所有者可访问自己的个人空间，团队成员按身份与角色访问。服务器管理者仍掌握存储权限。
- 个人最新快照、设备会话、团队与受邀身份、推送订阅、VAPID 密钥都在该站点的 shixu-private 存储中。不要在生产手改、清空或将内容写入诊断日志。换站不会自动复制这些数据。个人 JSON 无法恢复整个服务器、团队角色和设备会话。
- personal/functions/reminders.mjs 每分钟调用 personal/lib/push.mjs。Cron 在 UTC 下触发，事项按北京时间判定。日期时间作为北京时间输入，不要再次手动加八小时。检查今天、跨午夜和不同时区设备的同一时刻。会话失效需重新配对登记。已发送的提醒有去重，临时失败有约 15 分钟补发窗口。锁屏通知使用通用文字，多条到期可合并。不要用它替代安全关键闹钟。
- 页面里只允许站点主机名等公开配置。VITE_ 开头的变量可能进入浏览器，严禁放入管理密钥。站点升级要保留原始 owner.key 以及 Blobs，避免身份或订阅变化。工具的安装标识是防止选错部署的校验，不能替代控制台项目所有权检查。域名变更或丢失时立即停止向旧地址发码。

## 四　成本、升级和恢复

本包核对时，积分制 Free 每周期 300 积分。正式发布成功一次 15 积分，普通函数每 GB 小时 10 积分，Web 请求每万次 2 积分，流量每 GB 20 积分。免费计划达到上限可能暂停，锁屏提醒与跨设备同步都受影响。费率随平台变化，按自己的账单为准。

一个月按 31 天算，定时检查 44,640 次。假设函数配置 1 GB、每次平均 0.114 秒，单算提醒计算耗费约 14.1 积分。个人同步还要算请求、执行时间和流量。每个站点的访问、订阅数量、网络延迟、测试次数都不同。不要把单人样例当作可承载人数或免费承诺。用控制台的用量明细核对，剩余额度除以剩余天数可作为每日预算。

1. 改动前分别导出个人备份，保留上个成功版本的源码和发布记录，安全保存站点标识与密钥。Mac 在本机还保留最多 20 个历史版本。团队数据无整站一键还原功能，重大变更先设计单独迁移与回退方案。
2. 空目录做离线测试。需要验证 HTTPS、浏览器权限及团队界面时，在独立测试副本安装 Chrome、OpenSSL、Playwright WebKit，macOS 还需 Swift 解码二维码。执行下列命令。Windows 缺少 OpenSSL 等环境时可将整套测试放进独立 Linux 环境，重新安装依赖。测试截图只含合成用例，也不建议再分发。

```sh
node kit.mjs check local-demo.netlify.app
npx playwright install webkit
node personal/test.mjs
node --test personal/push-browser.test.mjs
```

3. 累积改动后更新版本号与锁文件对应的工程版本，核对原账户、原站点、原主机名、原密钥，只执行一次 prepare，再按 AI-SETUP 第 5 节确认并发布。上线先检查 release.json、函数、同步、通知。不要对旧站执行 init。
4. 出现回归先暂停写入、保留两端备份，确认旧代码兼容当前数据结构后才考虑从控制台恢复上一次正常部署。代码回滚不会回滚 Blobs，也不能恢复已删除计划。不要通过删除站点、抹掉浏览器存储或覆盖备份来试错。
5. 换管理电脑时由本人把密钥安全恢复到新系统相同主机名目录，Unix 系统目录设为仅本人可访问，文件权限 600。换管理电脑无需重建云端。若密钥或最后一个成员会话丢失，先从仍可用端备份，不要假定重新发明一个身份可以自动找回旧空间。
6. 如需诊断，在 personal 目录运行 npm run cli -- logs --source functions --function reminders --since 10m。只核对时间、耗时、成功失败计数。不要输出整份账号资料、授权头、请求体或订阅端点。真实设备必须由使用者确认通知到达。

## 五　继续维护时的技术依据

- [Netlify CLI 的部署实现说明](https://github.com/netlify/cli/blob/main/docs/commands/deploy.md) 和 [官方 CLI 指南](https://docs.netlify.com/api-and-cli-guides/cli-guides/get-started-with-cli/) 用于区分本地构建、函数打包与正式发布。本包也核对了锁定版本的命令帮助。
- [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/) 和 [计划函数](https://docs.netlify.com/build/functions/scheduled-functions/) 说明站点存储、部署环境与定时器。预览站不足以验收定时推送。
- [积分规则](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/) 和 [函数用量](https://docs.netlify.com/build/functions/usage-and-billing/) 用于按实际时长和内存估算运行费用。
- [WebKit 的 iOS 主屏幕推送说明](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) 及 [web-push](https://github.com/web-push-libs/web-push) 用于区分安装、用户手势、设备订阅和服务端投递。
