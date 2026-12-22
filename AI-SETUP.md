# 给执行 AI 的独立部署手册

目标是让接收者能够独立重建、管理、升级自己的系统。下面沿用代码里的 shixu 标识，界面名称为无敌计划大王。所有命令从包含 kit.mjs 的目录开始，进入 personal 时会明确标出。命令适用于 PowerShell、macOS 终端和 Linux shell，逐条执行并检查退出码。不要把示例主机当作实际目标。

## 1　先核对需求和现场

1. 记录电脑 OS、CPU、node -v、npm -v、浏览器及手机系统。区分个人单机、本机演示、全新自建、升级旧站、加入团队四种目的。已有站点先做备份，禁止当作空站初始化。个人设备使用同一身份。不同人用独立身份和团队邀请。只在一台电脑使用时，直接按[本机安装](#single-device)操作。
2. Windows 建议解压到短路径，例如用户目录下的 PlannerKit。macOS 和 Linux 同样使用自己账户的可写目录。避开共享盘、公开 Git、带已有 .netlify 或 .env 的父项目。不要复制其他系统上的 node_modules。确认根目录和 personal 各有 package.json、package-lock.json。若有 SHA256SUMS.txt，先执行 node verify.mjs 校验。
3. 安装 [Node.js](https://nodejs.org/en/download) 官方 24 系列及附带 npm，本包实测 Node 24.14.0、npm 11.9.0。随包 Netlify CLI 27.31.0 要求 Node 至少 22.13。Windows 如果策略禁止 npm.ps1，命令中使用 npm.cmd，不要关闭全局执行策略。检查磁盘空间及 npm 官方仓库可达性。
4. 本地安装锁定的依赖，安装脚本会运行第三方代码。无需全局安装 netlify 或管理员权限。以下步骤不会自动建站或上传计划。

```sh
node -v
npm -v
npm ci --no-audit --no-fund
npm --prefix personal ci --no-audit --no-fund
node kit.mjs check local-demo.netlify.app
node tests/owner-tool.mjs
```

预期为构建成功、两组测试无失败、成员隔离和工具测试显示 PASS。最后一条使用临时随机数据和模拟网络，结束自动清理。安装警告和命令失败分开记录。不要用 npm audit fix --force 自动改锁文件。继续按 [LOCAL.md](LOCAL.md) 进行两个浏览器实操。演示完成就停，除非需要独立云端。正式环境使用另一份全新解压并安装好两处依赖的副本。

<a id="single-device"></a>

### 本机安装

Windows、macOS、Linux 均可使用单机网页版。在全新解压的项目根目录使用 Node.js 24，确保未配置 `VITE_SHIXU_HOST` 或云站点环境文件。先联网安装根目录依赖，再构建。

```sh
node verify.mjs
npm ci --no-audit --no-fund
npm run build
```

1. 将 `dist/index.html` 复制到固定的本机文件夹，用常用浏览器的普通窗口直接打开。使用个人工作区，不要用刷新就重置的在线体验页。
2. 新建一条测试计划，关闭后从同一路径、同一浏览器配置重新打开，确认计划仍在。打开「设置与备份」，导出 JSON 并检查内容。浏览器对[本地文件存储](https://developer.mozilla.org/zh-CN/docs/Web/API/Window/localStorage)的处理有差异。若重开后数据没有保留，先不要录入真实计划。计划保存在浏览器内，复制 HTML 不会带走数据。定期备份，换浏览器、移动文件、清理浏览器数据或升级前先导出。
3. 浏览器版在页面打开时可显示应用内提醒。Mac 需要系统通知时，可用第 7 节所列的 macOS 和编译工具，在未配置云站点的同一目录执行 `npm run mac`，生成 `build/无敌计划大王.app`。不要覆盖现有安装。首次使用请验证保存、重开和本机通知。两种客户端的数据分开，需要时用 JSON 迁移。

单机验收完成即可结束。若要让手机和电脑自动同步、邀请团队成员或接收手机后台推送，再继续配置服务器。已有站点的受邀成员按 [CLIENT.md](CLIENT.md) 加入即可。

## 2　确定云服务与费用

使用 Netlify 的一个全新项目。静态页面、API 和计划数据归接收者自己的 Netlify 团队，设备经公网 HTTPS 访问。个人数据保存到浏览器或 Mac 及站点私有 Blobs，推送服务还会处理订阅和通知。站点管理者能管理后端和数据，勿承诺端到端加密。不要将敏感事项托管到未经信任的站点。

先确认用户接受账号、存储地点、免费额度和正式发布。只选 Free，若要求支付或升级，停止该步骤，保留本机演示。免费方案和网络可达性可能变化，发布当日查 [官方计费](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/) 与团队控制台。多个项目可能共用额度。具体估算见 [维护手册](OPERATIONS.md)。

## 3　新建空项目并确认目标

让本人在浏览器注册或登录并完成 CLI 授权。AI 不读取登录文件、令牌、密码和验证码。下方 your-site-name 要换成用户自选且全球唯一的名称，只用小写字母、数字和中间连字符，勿含姓名，勿用 local-demo。不要在已有姓名相似的项目上试错。

```sh
cd personal
npm run cli -- login
npm run cli -- status
npm run cli -- sites:create --name your-site-name
npm run cli -- status
cd ..
```

如提示选团队，选本人确认的 Free 团队。记录控制台 Projects 里该空项目的正式主机名和 Project ID，核对 CLI 的项目名和团队。若已通过控制台创建空项目，跳过 sites:create，在 personal 目录运行 npm run cli -- link --id YOUR_PROJECT_ID，随后重新查 status。不要把工作目录里自动找到的旧站用作默认值。名称被占用要另选，不要认领同名项目。项目根目录指这里的 PlannerKit，**CLI 发布工作目录固定是其下的 personal**。

以下所有 your-site-name.netlify.app 换成控制台最终给出的标准主机名。无 https://、端口、斜杠或路径。不要用预览 URL、自定义域名或本地 IP。若改用自定义域名，需要连同原生校验、构建、同源、密钥目录、Cookie、二维码、订阅与迁移一起重新设计。

## 4　生成站点自己的管理凭据并构建

仅全新站点、在受信任的普通用户电脑上执行一次 init。先在文件管理器确认账户目录为本人私有，Windows 尤其应核对 ACL。禁止在共享终端录制会话。

```sh
node kit.mjs init your-site-name.netlify.app
node kit.mjs prepare your-site-name.netlify.app
```

首次会在工程之外生成随机 owner.key，只输出保存位置。请本人将该文件连同域名、项目 ID 分别做加密离线备份。不要把密钥粘贴给 AI。每个主机独立目录，同站重复 init 会拒绝覆盖。升级只执行 prepare。

| 管理电脑 | 主密钥位置，HOST 替换为完整主机名 |
|---|---|
| Windows | %LOCALAPPDATA%/PlannerKit/HOST/owner.key |
| macOS | ~/Library/Application Support/PlannerKit/HOST/owner.key |
| Linux | ~/.local/share/PlannerKit/HOST/owner.key |

prepare 会做类型检查、打包、复制安装资源、构建服务端数据校验、注入新站推送联系地址、生成服务端校验值和公开安装标识、检查公开目录。公开目录只有 10 个文件，包含 index.html、release.json、sw.js、清单、图标和声明。确认 personal/lib 有 model.mjs、site.mjs、owner.mjs，functions 有 shixu.mjs、reminders.mjs。只查存在性，不输出私密文件内容。

**prepare 必须是发布前最后一次网页构建。** build 和 check 为测试而设，会重写 release.json。若执行过，重新 prepare。npm run dev 只启动开发界面。npm run web 依赖环境变量且不会完成管理凭据准备。不要把 dist 或整个项目拖到控制台。

## 5　一次正式发布

将 YOUR_PROJECT_ID 换成已核对的项目 ID。确认用户已授权此次发布，核对工作目录、团队、站名、ID 和剩余额度。若不一致立即停下核实。若终端存在旧的 NETLIFY_SITE_ID、NETLIFY_AUTH_TOKEN、其他项目的环境配置，先在干净终端切回本人账号，不要打印变量值。身份和目标无误才执行 deploy 行。

```sh
cd personal
npm run cli -- status
npm run cli -- deploy --prod --no-build --dir public --functions functions --site YOUR_PROJECT_ID
cd ..
```

CLI 会按 personal/netlify.toml 打包函数和响应头。--no-build 跳过重复的项目构建，函数打包仍然需要安装好的依赖。发布区域只含 public 与 CLI 打包的函数。不要上传源代码根目录、密钥、.netlify、测试截图或用户备份。静态文件单独上线会出现能打开网页却无法配对的现象。不要使用匿名临时站点。

验收时打开正式网址，看是否出现连接页。对比线上 /release.json 与 personal/public/release.json 的 version、build、installation 字段是否一致。控制台应看到 shixu 和 reminders 两个函数，后者计划为每分钟。若缺失先查发布目录、打包日志和部署状态，禁止盲目反复部署。新站第一次访问时才会按使用情况写入 Blobs，无需手工创建表、VAPID 密钥、数据库连接字符串或提供作者的环境变量。

## 6　第一台电脑和第二台设备

**让用户亲自在管理电脑的本地终端运行下一条命令。** 不在 AI 可记录输出的工具里运行实际发码命令。该命令先核对站点安装标识，再经 HTTPS 请求本人的站点。管理电脑只负责签发配对码，平时可以关机。

```sh
node kit.mjs pair your-site-name.netlify.app
```

1. Windows、Linux 或 Mac 浏览器打开正式站点，建议先装为 PWA。在最终准备长期使用的窗口输入这次的 12 位码。完成后等到「已同步」。
2. 手机上先从正式站点安装至主屏幕，从图标打开。再次执行同一条 pair 命令，为手机单独签发一个新码。手机和电脑可以使用不同网络。
3. 按 [CLIENT.md](CLIENT.md) 测试双向增改、完成、标签、目标层级、离线恢复、个人通知。团队用独立浏览器身份测试编辑与只读。仅在测试成功后才导入个人 JSON。
4. 若系统不支持安装，直接使用受支持的现代浏览器访问同一 HTTPS 站点。浏览器能同步不代表能接收后台通知。锁屏用真机单独测。
5. 邀请同事只发团队邀请码或二维码。切勿用个人码邀请第二个人。不同自建站点之间没有自动联邦同步。要协作必须加入同一站点的团队。

## 7　可选 Mac 原生外壳

需要 macOS 14+、Swift 6 工具链、Xcode 命令行工具、系统 Chrome 和上面完成初始化的同一用户。已有其他版本时优先用 PWA，先备份，避免相同 bundle ID 引起多版本或通知身份混淆。

```sh
swiftc --version
node kit.mjs mac your-site-name.netlify.app
```

本地生成 build/无敌计划大王.app 并做 ad hoc 签名检查，不会安装或发布。Finder 中打开，点「云同步」连接并验证。本版原生计划目录为 ~/Library/Application Support/PlannerKitData/HOST/，与密钥分开。原生版可在「已同步」中发本人设备码。未配置密钥的普通成员使用浏览器或 PWA。不要把管理密钥随 app 发给成员，不要绕过系统安全策略。此路径不提供签名公证或商店上架。

## 8　交付记录

把系统组合、所选账号团队与站点的私有管理记录交还本人。给 AI 的日志只保留版本、成功或失败的步骤、脱敏错误类型和仍待验证的设备。不要粘贴整份 API 响应。报告须区分已构建、已上线、两端已同步、直接通知已收到、定时锁屏已收到。任一未完成都单独说明。切勿以“HTTP 成功”代替真机验收。
