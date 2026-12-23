# Windows 单机版

适用于 Windows 10 / 11 x64。安装器将独立应用 `MightyPlanner.exe` 安装到当前用户的 `%LOCALAPPDATA%\Programs\MightyPlanner`，并在桌面和开始菜单创建直接启动该程序的快捷方式。安装无需管理员权限。程序使用 Microsoft WebView2 渲染内嵌界面，首次启动时若提示缺少运行时，请从 [Microsoft 官方页面](https://developer.microsoft.com/microsoft-edge/webview2/) 获取 Evergreen Runtime。

个人数据位于 `%LOCALAPPDATA%\MightyPlanner\WebView2`。升级、卸载或换电脑前先从「设置与备份」导出完整 JSON，再关闭全部应用窗口。升级安装和卸载均保留数据目录。换电脑后从备份恢复。

## 构建安装包

1. 从公开单机源码构建正式版界面。确认输入不含私有配置或体验版限额。仓库根目录依赖和 Google Chrome 已就绪时，在本目录运行 `node icon.mjs`，从项目公开 PNG 生成多尺寸 `planner.ico`。
2. 使用 Windows 桌面构建流程生成嵌入正式界面及图标的 x64 版 `MightyPlanner.exe`，并将其与运行时和依赖许可说明 `RUNTIME-NOTICES.txt` 放在本目录。打包还会读取上级目录的 `LICENSE` 和 `THIRD_PARTY_NOTICES.txt`。
3. 用 NSIS 3.13 编译本目录的 `installer.nsi`。macOS 或 Linux 上运行 `makensis -INPUTCHARSET UTF8 installer.nsi`，Windows 运行 `makensis.exe /INPUTCHARSET UTF8 installer.nsi`。保留 NSIS 的 COPYING 原文 `NSIS-NOTICES.txt`。升级打包器时，一并更新这份声明。

## 验收

1. 用 7-Zip 测试归档、解包。逐字节比对主程序与许可声明，确认卸载器存在。NSIS 安装器本身可为 PE32，应用主程序须为 x64 PE32+。
2. 在 Windows 标准账户安装，覆盖中文和空格路径。由完成页、桌面、开始菜单分别启动，确认进入独立应用窗口。另测缺少 WebView2 运行时的提示。
3. 新建六条任务，断网重启并导出备份。应用运行时尝试覆盖安装，确认安装器停止且旧程序完好。关闭应用再升级，确认原数据依然可读。
4. 从 Windows 应用列表卸载，确认应用和快捷方式移除，个人数据目录保留。重装后核对数据和 JSON 恢复。不要为安装而全局关闭 Windows 安全保护。
