[![无敌计划大王 Mighty Planner · 这周要做，还没定哪天？先写进周计划，定好时间，再把日任务拖到它下面。](docs/images/cover.png)](https://github.com/catink/mighty-planner/releases/download/v2.2.0-nc/mighty-planner-demo.html)

<div align="center">

**[下载离线体验版](https://github.com/catink/mighty-planner/releases/download/v2.2.0-nc/mighty-planner-demo.html)**　 · 　[自己部署](AI-SETUP.md)　 · 　[下载完整项目](https://github.com/catink/mighty-planner/releases/tag/v2.2.0-nc)　 · 　[使用许可](LICENSE)

电脑上用浏览器打开下载的 HTML。无需账号，刷新即重置。仅限非商业使用。

</div>

# 无敌计划大王 · Mighty Planner

我做这个工具，是因为我的待办里经常有两种事。

**「今天下午给照片写配文」**，我知道什么时候做。
**「这周整理好城市夜景专题」**，我只知道这周要完成。随手填个周一，到了周二，它就成了一条其实没逾期的「逾期任务」。

在无敌计划大王里，一周本身就可以是计划的时间范围。一个月、一个季度、一年也可以。

## 今天做的事，离今年的目标有多近？

[打开离线体验版](https://github.com/catink/mighty-planner/releases/download/v2.2.0-nc/mighty-planner-demo.html)，试试给自己出一本摄影集。

1. 在「本周计划」里找到「整理城市夜景专题」，勾掉「筛选 20 张街头夜景照片」。
2. 打开「目标树」。从这周的专题到今年的摄影集，进度都变成了 **1/3**。
3. 再勾掉「写照片的配文」和「调整照片顺序」。最后一项完成时，上级目标也一起完成。

<p align="center"><img src="docs/images/progress.gif" width="640" alt="实际操作动图。三个日任务逐个完成，周、月、季度和年度目标同步从 0/3 变成 3/3。"></p>

这里的进度按最下层任务的完成数量计算。示例只有三件事，你可以继续给摄影集加章节、给本周加任务。

## 电脑上看今天，手机上查本周

![同一组摄影计划在电脑日视图与手机周视图中的呈现，今天上午完成的选片任务也出现在本周进度中。](docs/images/devices.png)

- **只有一个大方向**　先写在周、月、季度或年度里。等日程确定，把已有任务拖到上级目标，手机上也可以点「关联」。
- **今天有十几件事**　按上午、下午、晚上分开看。快速添加时就能选工作、学习或生活清单，不必逐条点开。
- **和别人一起做**　自己部署后，可以邀请同伴加入团队，分配编辑或查看权限。个人计划留在自己的空间。团队邀请和本人设备配对使用不同的码。

## 选一种开始方式

| 你想做什么 | 入口 |
|---|---|
| 先看看手感 | [单文件离线体验](https://github.com/catink/mighty-planner/releases/download/v2.2.0-nc/mighty-planner-demo.html) · 建议电脑 Chrome 或 Edge 打开，修改不保存 |
| 在一台电脑上模拟两台设备 | [本地双端体验](LOCAL.md) · Node.js 24，两个独立浏览器会话 |
| 长期使用、跨设备同步、收到提醒 | [部署到自己的 Netlify 账号](AI-SETUP.md) · 先核对免费额度，定时提醒按北京时间 |
| 收到了团队邀请 | [安装与加入指南](CLIENT.md) · 用邀请方的站点即可 |
| 升级、备份或排查问题 | [维护手册](OPERATIONS.md) · [测试范围](VERIFIED.md) |

Windows、Linux、Android、iPhone、iPad 和 Mac 可以使用浏览器或可安装网页应用（PWA）。另附 Mac 原生外壳源码。离线体验版不连接服务器，跨设备同步、团队和后台推送需要独立部署。

<details>
<summary><strong>开发者快速开始</strong></summary>

解压项目或克隆仓库后，在包含 kit.mjs 的目录执行以下命令。

```sh
node verify.mjs
npm ci
npm --prefix personal ci
node kit.mjs build local-demo.netlify.app
node local.mjs
```

只访问终端输出的本机地址。示例主机名仅用于编译。要从源码构建上面的单文件体验版，安装根目录依赖后执行 `node build-demo.mjs`，产物为 `output/mighty-planner-demo.html`。

</details>

<details>
<summary><strong>复制给 AI，帮我在电脑上复现</strong></summary>

> 请阅读本目录 README.md、AI-SETUP.md 和其他手册。先确认我实际拥有的设备、操作系统、浏览器和希望共享的对象。默认只在本机安装依赖，跑隔离测试，带我用两个独立浏览器验证同步。需要跨设备时，用我自己的 Netlify Free 账号建独立站点，先说明联网、额度、数据位置和授权步骤，得到我同意后再建站和正式发布。不要使用任何作者的云资源、旧项目、原始数据或付费方案。密码、授权、一次性配对码和通知权限由我在本机处理。不要读取、展示或上传密钥。严格区分本人多设备和邀请别人。在我的实际设备上逐项验证，对无法实测的项目标注未验证。遇到失败先定位原因，不要重复发布。最后留下一份不含凭据的维护记录。

</details>

## 你会把哪件事写进「本周」，但暂时不选日期？

[告诉我一个使用场景](https://github.com/catink/mighty-planner/issues/new?template=use-case.md)。如果你试过了，也欢迎说说在哪一步停了下来。用虚构内容举例就好，请勿贴出真实日程、配对码或私密日志。

## 使用许可

本项目的原创代码和文档采用 [PolyForm Noncommercial 1.0.0](LICENSE)。允许在许可范围内为非商业目的使用、修改和分享。分发时请一并提供许可全文或官方链接，并保留必要声明。未经另行授权，不得将本项目用于商业目的，例如销售软件或经营收费托管服务。具体适用范围及例外以许可原文为准。第三方组件保留各自的许可与声明，详见 [第三方说明](THIRD_PARTY_NOTICES.txt)。
