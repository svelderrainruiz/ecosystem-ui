; Ecosystem UI: the Windows installer of the .NET UI (per user, no elevation).
; Built by installer/windows/build.py from a clean checkout with the pinned NSIS 3.10
; (the pin of svelderrainruiz/ecosystem-control installer/pins.json, verified by sha256).
; Footprint: installer/windows/footprint.json. Nothing outside it is written.
Unicode true
!include "LogicLib.nsh"

!ifndef VERSION
  !define VERSION "0.1.0"
!endif
!ifndef OUTFILE
  !define OUTFILE "installer.exe"
!endif
!ifndef PAYLOAD
  !error "PAYLOAD=<published EcosystemUi.exe> is required"
!endif
!ifndef TYPES
  !error "TYPES=<types/types.json> is required"
!endif

!define PRODUCT "Ecosystem UI"
!define KEY "Software\EcosystemUi"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\EcosystemUi"
!define MENULNK "$SMPROGRAMS\${PRODUCT}.lnk"
!define STARTLNK "$SMSTARTUP\${PRODUCT}.lnk"

Name "${PRODUCT}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\EcosystemUi"
InstallDirRegKey HKCU "${KEY}" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "${PRODUCT} ${VERSION}"

Page directory
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

; Stops a running copy of the UI so the file can be replaced or removed (the outbox is kept).
!macro StopUi
  nsExec::ExecToLog 'cmd /c taskkill /F /IM EcosystemUi.exe'
!macroend

Section "Install"
  SetOutPath "$INSTDIR\app"
  !insertmacro StopUi
  File "/oname=EcosystemUi.exe" "${PAYLOAD}"
  SetOutPath "$INSTDIR\app\types"
  File "/oname=types.json" "${TYPES}"
  SetOutPath "$INSTDIR\app"
  FileOpen $0 "$INSTDIR\app\VERSION" "w"
  FileWrite $0 "${VERSION}$\r$\n"
  FileClose $0
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortcut "${MENULNK}" "$INSTDIR\app\EcosystemUi.exe" "" "" "" 0 SW_SHOWDEFAULT "" "${PRODUCT} ${VERSION}"
  ; The launch at sign-in: the Startup folder of the user (per user, no scheduled task).
  CreateShortcut "${STARTLNK}" "$INSTDIR\app\EcosystemUi.exe" "" "" "" 0 SW_SHOWDEFAULT "" "${PRODUCT} ${VERSION}"
  WriteRegStr HKCU "${KEY}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "${PRODUCT}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  !insertmacro StopUi
  Delete "${STARTLNK}"
  Delete "${MENULNK}"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "${KEY}"
  Delete "$INSTDIR\app\EcosystemUi.exe"
  Delete "$INSTDIR\app\types\types.json"
  RMDir "$INSTDIR\app\types"
  Delete "$INSTDIR\app\VERSION"
  RMDir "$INSTDIR\app"
  Delete "$INSTDIR\uninstall.exe"
  ; Fails harmlessly while the outbox of the user is in the folder: that data is never removed.
  RMDir "$INSTDIR"
SectionEnd
