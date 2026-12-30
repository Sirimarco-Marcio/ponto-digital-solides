# Relógio de Ponto

Um relógio pequeno que fica na tela do computador (Windows ou Linux) e mostra quanto falta para almoçar, voltar e ir embora. Bate o ponto com um clique, de dois jeitos:

- **Na Sólides (Tangerino):** lê os seus pontos e bate por lá.
- **Manual:** para quem é PJ ou não usa a Sólides. Os pontos ficam só no seu computador, com uma ou mais empresas.

> Projeto pessoal, sem ligação com a Sólides. No modo Sólides, o ponto batido por aqui é um **registro oficial**, igual ao do site. Confira se a sua empresa permite antes de usar.

## Instalar no Windows

Precisa de Windows 10 ou 11, de 64 bits.

1. Baixe o [Instalar-Relogio-de-Ponto.exe](https://github.com/Sirimarco-Marcio/ponto-digital-solides/releases/latest/download/Instalar-Relogio-de-Ponto.exe).
2. Se o navegador disser que o arquivo "normalmente não é baixado", clique em **⋯** ao lado dele > **Manter** > **Mostrar mais** > **Manter assim mesmo**.
3. Abra o arquivo. Se aparecer "O Windows protegeu o computador", clique em **Mais informações** e em **Executar assim mesmo**. Os dois avisos aparecem porque o instalador não tem assinatura digital, que é paga. As atualizações seguintes são feitas por dentro do relógio, sem esses avisos.
4. Escolha a pasta e as opções: iniciar junto com o Windows e ícone na área de trabalho.

Não precisa de senha de administrador.

## Instalar no Linux

Precisa de um computador de 64 bits (x86_64) com ambiente gráfico. Testado no Fedora. No terminal:

1. Baixe:
   ```bash
   curl -fLO https://github.com/Sirimarco-Marcio/ponto-digital-solides/releases/latest/download/relogio-de-ponto-linux.tar.gz
   ```
2. Extraia na pasta que quiser. Aqui, `~/.local/share/relogio-ponto`:
   ```bash
   mkdir -p ~/.local/share/relogio-ponto
   tar -xzf relogio-de-ponto-linux.tar.gz -C ~/.local/share/relogio-ponto --strip-components=1
   ```
3. Abra:
   ```bash
   ~/.local/share/relogio-ponto/relogio-ponto &
   ```
4. Se quiser, crie o ícone no menu de aplicativos:
   ```bash
   mkdir -p ~/.local/share/applications
   cat > ~/.local/share/applications/relogio-ponto.desktop <<EOF
   [Desktop Entry]
   Type=Application
   Name=Relógio de Ponto
   Exec=$HOME/.local/share/relogio-ponto/relogio-ponto
   Icon=$HOME/.local/share/relogio-ponto/resources/icone.png
   Categories=Utility;
   EOF
   ```

Para iniciar junto com o computador, marque a opção em **Configurações…** depois de abrir.

## Primeiro uso

Não usa a Sólides? Clique em **Não uso a Sólides** na primeira tela e vá para [Modo manual](#modo-manual-pj).

1. O relógio abre pedindo o **código do empregador** e o **PIN**, os mesmos que você usa na Sólides.
2. A página da Sólides abre, o relógio preenche e entra sozinho, e a janela fecha. Se a Sólides pedir uma confirmação ou recusar os dados, a janela fica aberta para você terminar.
3. Pronto. O relógio passa a mostrar o seu dia.

Enquanto a sessão da Sólides valer, não precisa entrar de novo. Quando ela vencer, aparece "Clique para entrar": é só clicar.

## Usar

| O que fazer | O que acontece |
|---|---|
| Clicar nos **números** | Lê os pontos na Sólides e mostra os de hoje, o que falta e o saldo |
| Clicar no **emoji** | **Bate o ponto.** Na saída, pergunta antes qual saída é |
| Arrastar | Muda o relógio de lugar |
| Botão direito | Abre o menu |

O emoji mostra qual é o próximo ponto:

| Emoji | Próximo ponto |
|---|---|
| 🏢 | Chegada |
| 🍽️ | Saída para o almoço |
| 💻 | Volta ao trabalho |
| 🏠 | Ir embora |
| 😴 | O dia está fechado. O clique pergunta se você voltou a trabalhar |
| ⏰ | Ainda não leu os pontos de hoje. O clique **só lê**, não bate |
| 👆 | O histórico da Sólides está fora do ar. O clique bate sem ver os pontos |

Contra o clique sem querer:
- Quando o relógio abre da lateral, ou quando acaba de ler os pontos do dia, o emoji fica cinza e parado por 1 segundo.
- Depois de bater um ponto, ele espera 5 minutos para aceitar outro.

### Que saída é esta?

Ao bater uma saída, escolha o motivo:

| Botão | O que muda nas contas |
|---|---|
| 🍽️ Almoço | Conta como o almoço do dia, que é um só |
| 🚶 Saio e volto hoje | Médico, banco e outras saídas no meio do dia. O tempo fora não conta como trabalho nem como almoço |
| 🏠 Fim do dia | Fecha o dia |

Na Sólides o ponto é o mesmo nos três casos: o motivo fica só no seu computador. Se fechar a pergunta ou não responder em 30 segundos, nada é batido. Escolheu errado? Botão direito > **Última saída foi**.

### Cores

- **Manhã:** começa verde e fica vermelha na metade da jornada, a hora de almoçar.
- **Almoço:** começa verde e fica vermelho na hora de voltar.
- **Tarde:** começa vermelha e fica verde na hora de sair. Depois disso, volta ao vermelho em 30 minutos de extra.

O relógio vibra quando faltam 5, 3 e 1 minuto, e fica grande quando dá a hora.

![Todos os estados do relógio](docs/estados.png)

### Hora extra

**Semana** (desde segunda) e **Acumulado** contam até o dia anterior. O dia de hoje só entra quando você completa a jornada ou fecha o dia.

### Esconder na lateral

No menu, marque **Esconder na lateral**. O relógio vira uma tira na borda da tela e abre quando você passa o mouse. Sem uso, ele se esconde de novo.

## Modo manual (PJ)

O clique no emoji anota o horário no seu computador. Nada é enviado. Você pode sair e voltar quantas vezes quiser no dia.

**Empresas.** Em **Configurações…**, cadastre cada empresa com as horas por dia, o tempo de almoço e os dias da semana. Cada uma tem os próprios pontos e o próprio saldo.

![Cadastro de empresas](docs/empresas.png)

O relógio escolhe a empresa pelo dia da semana. Para trocar só hoje: botão direito > **Empresa**. Com um ponto aberto, bata a saída antes de trocar.

**Todos os pontos.** Botão direito > **Todos os pontos…** mostra o mês inteiro, de todas as empresas ou de uma só, com o total trabalhado e o saldo.

![Todos os pontos](docs/todos-os-pontos.png)

**Corrigir.** Esqueceu de bater ou clicou sem querer? Botão direito > **Corrigir pontos…**, ou o botão **Corrigir** ao lado do dia. Dá para mudar, adicionar e tirar horários de qualquer dia.

Bom saber:
- Dia de trabalho sem nenhum ponto não conta como falta.
- Dia que ficou sem a saída só entra no saldo depois de corrigido.
- O ponto não passa da meia-noite: quem vira o dia trabalhando precisa corrigir os dois dias.
- Se você tirar uma empresa, os pontos dela continuam em **Todos os pontos…**.

## Configurações

Botão direito > **Configurações…**

![Tela de configurações](docs/configuracoes.png)

- **Bater o ponto:** na Sólides ou manual. Cada modo guarda os próprios pontos, e trocar não apaga nada.
- **Horas de trabalho por dia:** por padrão, a jornada que a Sólides informa. Desmarque a primeira opção para definir outra. Vale só para o dia de hoje.
- **Tempo de almoço:** use `00:00` se você não tira almoço.
- **Sair para almoçar até:** o limite que dispara o aviso.
- **Avisar antes:** os minutos em que ele vibra, separados por vírgula.
- **Esconder na lateral após:** segundos sem uso.
- **Iniciar junto com o computador.**
- **Modo de tela** (só no Linux): o automático detecta o sistema e usa X11 quando existe, inclusive dentro do Wayland. No Wayland puro, o relógio não consegue ficar por cima das janelas, vibrar nem se esconder na lateral.

## Seus dados

- Tudo fica no seu computador, em `%APPDATA%\relogio-ponto` (Windows) ou `~/.config/relogio-ponto` (Linux). O programa só conversa com a Sólides e, uma vez por dia, pergunta ao GitHub se há versão nova. No modo manual, só com o GitHub.
- O código, o PIN e a sessão são criptografados pelo sistema e só abrem no seu usuário.
- No modo manual, o relógio guarda uma cópia dos seus pontos por dia, dos últimos 10 dias de uso, na pasta `copias`. Se o arquivo principal estragar, ele recupera sozinho e avisa.
- Seus pontos ficam também em um arquivo de texto (`pontos.txt` ou `pontos-manual.txt`), nessa mesma pasta. Para abrir: botão direito > **Abrir pontos.txt**.
- A Sólides pode pedir localização e câmera ao bater o ponto. O programa libera as duas só para ela.

## Atualizar e desinstalar

Quando sai uma versão nova, aparecem uma notificação e um ponto verde no relógio. Clique na notificação, ou com o botão direito > **Atualizar para…**. Uma janela mostra o andamento: o relógio baixa a versão nova, confere o arquivo, instala por cima e reabre sozinho, sem apagar nada. Para conferir na hora: botão direito > **Procurar atualização**.

![A janela de atualização, com a barra de progresso](docs/atualizacao.png)

**Não gostou da versão nova?** Botão direito > **Voltar uma versão…**. O relógio mostra para qual versão vai, e só troca se você confirmar. Seus pontos e configurações continuam. Para ir para a mais nova de novo: **Procurar atualização**.

Até a versão 1.1.1, o clique só abre o download no navegador: baixe e instale por cima uma vez.

**Windows**
- **Atualizar:** baixe o instalador novo e instale por cima.
- **Desinstalar:** em Configurações do Windows > Aplicativos > Relógio de Ponto.

**Linux**
- **Atualizar:** feche o relógio e repita os passos 1 a 3.
- **Desinstalar:** feche o relógio e apague a pasta do programa e os atalhos:
  ```bash
  rm -rf ~/.local/share/relogio-ponto
  rm -f ~/.local/share/applications/relogio-ponto.desktop ~/.config/autostart/relogio-ponto.desktop
  ```

Nos dois casos, seus dados continuam. Para apagar também, exclua a pasta de dados indicada acima.

## Se algo der errado

- **"Histórico fora do ar":** o relógio mostra os pontos salvos no computador (passe o mouse no ⓘ para ver de quando são) e tenta de novo a cada 10 minutos. Dá para bater ponto normalmente: o ponto confirmado fica guardado aqui até aparecer no histórico.
- **"Não sei se registrou":** a Sólides não confirmou o ponto. O relógio não bate outro por cima e confere sozinho até o ponto aparecer. Se você já sabe a resposta, clique em **Registrou** ou **Não registrou**.
- **"O relógio deste computador está adiantado" (ou atrasado):** as contas usam a hora da Sólides, que é a que vale. Acerte a hora do computador quando puder.
- **"A página mudou":** o relógio não consegue mais ler o histórico, mas mantém os pontos que já tinha. Procure uma atualização.
- **A empresa só aceita o ponto pelo Chrome:** botão direito > **Abrir tela de ponto no Chrome**.

## Para quem programa

Para entender o código sem abrir os arquivos, comece por [Como funciona](docs/como-funciona.md): diagramas das partes do programa e de cada fluxo.

Precisa do Node.js 22 ou mais novo.

```
npm install
npm start                # abre o relógio
npm test                 # testes unitários, de integração e, no Linux, da atualização
npm run test:app         # o aplicativo de verdade contra uma Sólides de mentira (abre janelas por uns minutos)
npm run test:app -- A10  # só um caso
npm run instalador       # no Windows: gera dist/Instalar-Relogio-de-Ponto.exe
npm run pacote:linux     # no Linux: gera dist/relogio-de-ponto-linux.tar.gz
```

Nenhum teste acessa a Sólides nem bate ponto de verdade: a rede é bloqueada e os dados ficam em uma pasta temporária.
