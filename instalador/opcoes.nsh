; Página com as opções da instalação. Quem atualiza vê marcadas as que já usa.
!ifndef BUILD_UNINSTALLER
  !include nsDialogs.nsh
  Var NaMesa
  Var NoInicio
  Var CaixaMesa
  Var CaixaInicio
!endif

; Instala só para o usuário atual, sem perguntar e sem pedir administrador.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customInit
  SetShellVarContext current
  StrCpy $NaMesa 1
  StrCpy $NoInicio 1
  ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${If} $0 != ""
    ${IfNot} ${FileExists} "$DESKTOP\Relógio de Ponto.lnk"
      StrCpy $NaMesa 0
    ${EndIf}
    ${IfNot} ${FileExists} "$SMSTARTUP\Relógio de Ponto.lnk"
      StrCpy $NoInicio 0
    ${EndIf}
  ${EndIf}
!macroend

!macro customPageAfterChangeDir
  Page custom PaginaOpcoes GuardarOpcoes
  Function PaginaOpcoes
    !insertmacro MUI_HEADER_TEXT "Opções" "Escolha como quer usar o relógio."
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateCheckbox} 0 10u 100% 12u "Iniciar junto com o Windows"
    Pop $CaixaInicio
    ${NSD_SetState} $CaixaInicio $NoInicio
    ${NSD_CreateCheckbox} 0 30u 100% 12u "Criar ícone na área de trabalho"
    Pop $CaixaMesa
    ${NSD_SetState} $CaixaMesa $NaMesa
    ${NSD_CreateLabel} 0 54u 100% 24u "O início com o Windows também pode ser mudado depois, nas Configurações do relógio."
    Pop $0
    nsDialogs::Show
  FunctionEnd
  Function GuardarOpcoes
    ${NSD_GetState} $CaixaInicio $NoInicio
    ${NSD_GetState} $CaixaMesa $NaMesa
  FunctionEnd
!macroend

!macro customInstall
  SetShellVarContext current
  ; O gerador guarda uma cópia do instalador que não usamos: ocupa espaço e assusta o antivírus.
  RMDir /r "$LOCALAPPDATA\relogio-ponto-updater"
  Delete "$DESKTOP\Relógio de Ponto.lnk"
  Delete "$SMSTARTUP\Relógio de Ponto.lnk"
  ${If} $NaMesa == 1
    CreateShortCut "$DESKTOP\Relógio de Ponto.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${EndIf}
  ${If} $NoInicio == 1
    CreateShortCut "$SMSTARTUP\Relógio de Ponto.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${EndIf}
!macroend

!macro customUnInstall
  SetShellVarContext current
  Delete "$DESKTOP\Relógio de Ponto.lnk"
  Delete "$SMSTARTUP\Relógio de Ponto.lnk"
!macroend
