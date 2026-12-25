!macro NSIS_HOOK_POSTINSTALL
  ${If} $NoShortcutMode <> 1
    CreateShortcut "$SMPROGRAMS\Momentum.lnk" "$INSTDIR\${MAINBINARYNAME}.exe" "--show" "$INSTDIR\${MAINBINARYNAME}.exe" 0
    CreateShortcut "$DESKTOP\Momentum.lnk" "$INSTDIR\${MAINBINARYNAME}.exe" "--show" "$INSTDIR\${MAINBINARYNAME}.exe" 0
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "MomentumDesktop"
    ${If} $0 == '"$INSTDIR\${MAINBINARYNAME}.exe" --startup'
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "MomentumDesktop"
    ${EndIf}
    ReadRegStr $0 HKCU "Software\MomentumDesktop" "HostDirectory"
    ${If} $0 == "$INSTDIR"
      DeleteRegKey HKCU "Software\BraveSoftware\Brave-Browser\NativeMessagingHosts\local.momentum.tracker"
      DeleteRegKey HKCU "Software\Google\Chrome\NativeMessagingHosts\local.momentum.tracker"
      DeleteRegKey HKCU "Software\Classes\AppUserModelId\local.momentum.desktop"
      DeleteRegValue HKCU "Software\MomentumDesktop" "HostDirectory"
      DeleteRegKey /ifempty HKCU "Software\MomentumDesktop"
      Delete "$LOCALAPPDATA\Momentum\local.momentum.tracker.json"
    ${EndIf}
  ${EndIf}
!macroend
