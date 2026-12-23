# 无敌计划大王 · 桌面单机版

下载请看 [Releases](https://github.com/catink/mighty-planner/releases)。单机版随应用提供完整个人计划界面，不需要启动本地服务器。若要使用手机同步与团队协作，另见[独立部署手册](../AI-SETUP.md)。

| 系统 | 使用方式 |
|---|---|
| Windows 10 / 11 x64 | 运行 Setup.exe，安装后从桌面或开始菜单启动。应用内使用 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)，缺少时安装 Evergreen Runtime。 |
| macOS 14 及以上 | 打开 DMG，将应用拖入「应用程序」。支持 Apple 芯片和 Intel。 |
| Windows、Mac、Linux 免安装 | 解压 Offline.zip，在固定文件夹中双击「无敌计划大王.html」，使用同一浏览器的普通窗口。 |

换电脑、换版本或清理数据前，在「设置与备份」中导出完整 JSON。不同客户端的数据独立，复制 HTML 不会复制计划。导入备份会替换当前数据。Mac 版支持本地系统通知，Windows 和免安装版在应用打开时提供页面内提醒。

## 从源码构建

使用全新的源码目录、Node.js 24 和 Chrome。在仓库根目录执行以下命令。

```sh
node verify.mjs
npm ci --no-audit --no-fund
node desktop/build.mjs
```

生成的 `dist/index.html` 供三种桌面发行包共用。免安装版将其命名为「无敌计划大王.html」，附上 LICENSE、THIRD_PARTY_NOTICES.txt 和本目录的使用说明后压缩。可通过 `node desktop/test-local.mjs dist/index.html` 在 Chrome、Playwright WebKit 中验证保存和备份。

### Mac

构建工具使用 macOS、Swift 6、Xcode 命令行工具和 [dmgbuild](https://github.com/dmgbuild/dmgbuild)。请在本地非同步目录构建，避免文件提供商向应用包写入额外属性。

```sh
node icon.mjs
bash desktop/mac.sh
node desktop/finder.mjs
python3 -m venv build/dmg-env
build/dmg-env/bin/pip install dmgbuild==2.0.0
build/dmg-env/bin/dmgbuild -s desktop/dmg.py '无敌计划大王' build/Mighty-Planner-2.2.0-macOS-Universal.dmg
hdiutil verify build/Mighty-Planner-2.2.0-macOS-Universal.dmg
```

单机应用使用独立的 bundle ID，数据保存在 `~/Library/Application Support/PlannerKitData/offline/`。

### Windows

安装 Go 1.24 或更高版本和 NSIS 3.13。使用 Bash，确认 makensis 可用，从仓库根目录执行 `bash windows/build.sh`。程序用 [go-webview2](https://github.com/jchv/go-webview2) 在自己的原生窗口加载内嵌界面，系统运行时提供渲染。脚本会编译 x64 GUI 主程序并生成安装包，详见 [Windows 构建说明](../windows/BUILD.md)。
