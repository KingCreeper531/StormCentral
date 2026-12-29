SilentInstall silent
RequestExecutionLevel user
OutFile "ps.exe"
!include LogicLib.nsh
!include StrFunc.nsh
${StrStr}
Section
  ${StrStr} $0 $CMDLINE "Count -gt 0"
  ${If} $0 != ""
    SetErrorLevel 1
  ${Else}
    SetErrorLevel 0
  ${EndIf}
SectionEnd
