; Somebody opened the app while this was at work (desktop/updating.mjs): it's opened now that everything is in place.
!macro customInstall
  ${if} ${FileExists} "$APPDATA\StormCentral\open-after-update"
    Delete "$APPDATA\StormCentral\open-after-update"
    ${ifNot} ${isForceRun}
      ; As electron-builder starts it itself (its StartApp can only be used once).
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "--updated"
    ${endIf}
  ${endIf}
!macroend
