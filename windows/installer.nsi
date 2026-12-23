; NSIS 3 Unicode. Install to one fixed per-user location; keep the separate per-user WebView2 data directory.
Unicode true
RequestExecutionLevel user
AllowSkipFiles off
SetCompressor /SOLID zlib
ManifestSupportedOS all
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "WinVer.nsh"
!include "x64.nsh"

!define APP "无敌计划大王"
!define VERSION "2.2.0"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\MightyPlannerDesktop"
!define HOME "$LOCALAPPDATA\Programs\MightyPlanner"
!define PROGRAM "MightyPlanner.exe"
!define SHORTCUT "无敌计划大王.lnk"
Name "${APP}"
OutFile "Mighty-Planner-${VERSION}-Windows-Setup.exe"
InstallDir "${HOME}"
BrandingText "Mighty Planner ${VERSION} · catink"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "CompanyName" "catink"
VIAddVersionKey "FileDescription" "Mighty Planner Windows Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Copyright (c) 2026 catink"

!define MUI_ICON "planner.ico"
!define MUI_UNICON "planner.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "安装${APP}"
!define MUI_WELCOMEPAGE_TEXT "在这台电脑上管理自己的计划。无需注册或配置服务器。$\r$\n$\r$\n软件仅供非商业使用，安装后从桌面或开始菜单的快捷方式打开。应用在独立窗口运行，计划保存在本机。首次启动时会检查 Microsoft WebView2 运行时。$\r$\n$\r$\n升级前请从「设置与备份」导出完整备份并关闭旧窗口。"
!define MUI_WELCOMEPAGE_TITLE_3LINES
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION "Launch"
!define MUI_FINISHPAGE_RUN_TEXT "打开${APP}"
!define MUI_FINISHPAGE_TEXT "可从桌面或开始菜单打开应用。请定期导出 JSON 备份。卸载会保留个人计划。"
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "请先关闭应用窗口并导出重要计划。卸载只删除应用程序和快捷方式，保留本机个人数据。"
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Function .onInit
  SetShellVarContext current
  ${Unless} ${AtLeastWin10}
    MessageBox MB_ICONSTOP|MB_OK "需要 Windows 10 或 11 的 x64 版本。" /SD IDOK
    Abort
  ${EndUnless}
  ${Unless} ${RunningX64}
    MessageBox MB_ICONSTOP|MB_OK "此安装包需要 64 位 Windows。" /SD IDOK
    Abort
  ${EndUnless}
FunctionEnd

; OPEN_EXISTING plus exclusive write access checks for an active image without
; truncating the old executable. Never terminate the planner or discard edits.
!macro RequireClosed
  ${If} ${FileExists} "$INSTDIR\${PROGRAM}"
    StrCpy $1 "$INSTDIR\${PROGRAM}"
    System::Call 'kernel32::CreateFileW(w r1, i 0x40000000, i 0, p 0, i 3, i 0, p 0) p.r0'
    ${If} $0 == -1
      MessageBox MB_ICONSTOP|MB_OK "无法更新应用文件。请关闭所有「${APP}」窗口，确认文件可写后再试。" /SD IDOK
      Abort
    ${EndIf}
    System::Call 'kernel32::CloseHandle(p r0)'
  ${EndIf}
!macroend

Function Launch
  ExecShell "open" "$INSTDIR\${PROGRAM}"
FunctionEnd

Section
  StrCpy $INSTDIR "${HOME}"
  !insertmacro RequireClosed
  SetOutPath "$INSTDIR"
  File "${PROGRAM}"
  File "RUNTIME-NOTICES.txt"
  File "/oname=LICENSE.txt" "../LICENSE"
  File "../THIRD_PARTY_NOTICES.txt"
  File "/oname=NSIS-NOTICES.txt" "NSIS-NOTICES.txt"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  ClearErrors
  CreateShortcut "$SMPROGRAMS\${SHORTCUT}" "$INSTDIR\${PROGRAM}" "" "$INSTDIR\${PROGRAM}" 0 SW_SHOWNORMAL "" "${APP}"
  IfErrors fail
  CreateShortcut "$DESKTOP\${SHORTCUT}" "$INSTDIR\${PROGRAM}" "" "$INSTDIR\${PROGRAM}" 0 SW_SHOWNORMAL "" "${APP}"
  IfErrors fail
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "catink"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\${PROGRAM},0"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
  IfErrors fail
  Goto done
fail:
  MessageBox MB_ICONSTOP|MB_OK "无法完成安装。请检查当前用户的快捷方式或注册表权限。可运行 $INSTDIR\Uninstall.exe 清理安装文件。" /SD IDOK
  Abort
done:
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  StrCpy $INSTDIR "${HOME}"
  !insertmacro RequireClosed
  Delete "$DESKTOP\${SHORTCUT}"
  Delete "$SMPROGRAMS\${SHORTCUT}"
  Delete "$INSTDIR\${PROGRAM}"
  Delete "$INSTDIR\RUNTIME-NOTICES.txt"
  Delete "$INSTDIR\LICENSE.txt"
  Delete "$INSTDIR\THIRD_PARTY_NOTICES.txt"
  Delete "$INSTDIR\NSIS-NOTICES.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNKEY}"
SectionEnd
