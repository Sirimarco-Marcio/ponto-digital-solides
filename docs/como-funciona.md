# Como o Relógio de Ponto funciona

Este guia explica o programa por desenhos, para quem quer entender ou ajudar sem ler o código. Os desenhos são feitos em [Mermaid](https://mermaid.js.org) e aparecem prontos aqui no GitHub.

1. [Com quem ele conversa](#1-com-quem-ele-conversa)
2. [O dia, visto pelo relógio](#2-o-dia-visto-pelo-relógio)
3. [O que acontece quando você clica no emoji](#3-o-que-acontece-quando-você-clica-no-emoji)
4. [Como um ponto chega na Sólides](#4-como-um-ponto-chega-na-sólides)
5. [Quando não dá para saber se registrou](#5-quando-não-dá-para-saber-se-registrou)
6. [Como ele lê os pontos](#6-como-ele-lê-os-pontos)
7. [Como ele calcula a hora de sair](#7-como-ele-calcula-a-hora-de-sair)
8. [Como ele guarda os arquivos](#8-como-ele-guarda-os-arquivos)
9. [Como ele se atualiza](#9-como-ele-se-atualiza)
10. [Mapa do código](#10-mapa-do-código)
11. [Testes](#11-testes)

## 1. Com quem ele conversa

O relógio não tem servidor. Tudo fica no computador de quem usa.

```mermaid
flowchart LR
  P(["Você"]) -->|"passa o mouse e clica"| R["Relógio de Ponto"]
  R -->|"lê e bate os pontos, com o seu login"| S["Sólides"]
  R -->|"uma vez por dia: há versão nova?"| G["GitHub"]
  R <-->|"pontos, senha cifrada e configurações"| D[("Pasta de dados<br/>no seu computador")]
```

No **modo manual** (PJ), a Sólides sai do desenho: os pontos ficam só na pasta de dados.

## 2. O dia, visto pelo relógio

Cada ponto batido muda o estado do dia. O emoji mostra o próximo passo.

```mermaid
stateDiagram-v2
  state "🏢 Sem entrada" as sem
  state "🍽️ 🏠 Trabalhando" as trab
  state "💻 No almoço" as alm
  state "💻 Fora, volto hoje" as pausa
  state "😴 Dia fechado" as fora

  [*] --> sem
  sem --> trab: chegada
  trab --> alm: saída, almoço
  trab --> pausa: saída, volto hoje
  trab --> fora: saída, fim do dia
  alm --> trab: volta
  pausa --> trab: volta
  fora --> trab: voltei a trabalhar
```

- O almoço é **um só** por dia. O tempo de outra saída não conta como almoço nem como trabalho.
- O motivo da saída fica só no seu computador. Para a Sólides, todo ponto é igual.
- Sem motivo escolhido (ponto batido pelo celular, por exemplo), o maior intervalo do dia é o almoço, se tiver pelo menos metade do tempo configurado.

## 3. O que acontece quando você clica no emoji

```mermaid
flowchart TD
  A(["Clique no emoji"]) --> B{"O relógio abriu há<br/>menos de 1 segundo?"}
  B -->|sim| B1["Nada acontece.<br/>O emoji está cinza"]
  B -->|não| C{"Já leu os pontos<br/>de hoje?"}
  C -->|"não (⏰)"| C1["Só lê. Não bate ponto"]
  C -->|"sim, ou o histórico<br/>está fora do ar"| D{"Há um ponto de hoje<br/>em dúvida?"}
  D -->|sim| D1["Pede para confirmar<br/>antes de bater outro"]
  D -->|não| E{"Como está o dia?"}
  E -->|"trabalhando"| F["Pergunta: almoço,<br/>saio e volto, ou fim do dia?"]
  E -->|"dia fechado"| G["Pergunta: voltou<br/>a trabalhar?"]
  E -->|"chegada, volta, ou<br/>sem ver o histórico (👆)"| H["Bate o ponto"]
  F -->|escolheu| H
  F -->|"fechou ou esperou 30 s"| X["Nada é batido"]
  G -->|sim| H
  G -->|não| X
```

## 4. Como um ponto chega na Sólides

O relógio abre a tela oficial de ponto numa janela escondida, preenche e clica **uma vez só**. Ele nunca tenta de novo sozinho.

```mermaid
sequenceDiagram
  actor V as Você
  participant R as Relógio
  participant A as Arquivo no computador
  participant S as Sólides

  V->>R: clica no emoji
  R->>S: lê os pontos de hoje
  S-->>R: pontos e hora certa
  Note over R: Para aqui se os pontos mudaram<br/>ou se já há um a menos de 5 min
  R->>S: abre a tela de ponto e preenche
  Note over R,S: Se a tela recarregar antes do clique,<br/>prepara de novo: nada foi enviado ainda
  R->>A: anota "vou bater às 12:03"
  R->>S: clica em Registrar, uma vez
  alt A Sólides confirma
    S-->>R: sucesso
    R->>A: marca o ponto como certo
    R-->>V: "Ponto registrado"
  else A Sólides recusa
    S-->>R: recusado, com o motivo
    R->>A: apaga a anotação
    R-->>V: "Ponto não registrado"
  else Ninguém sabe
    S--xR: sem resposta ou com erro
    R->>A: marca o ponto como dúvida
    R-->>V: "Não sei se registrou"
  end
```

Toda espera pela Sólides tem limite: se a tela congelar, o ponto vira dúvida em vez de ficar em "Batendo ponto…".

A anotação vem **antes** do clique. Se o computador desligar no meio, o relógio lembra e confere quando abrir de novo.

## 5. Quando não dá para saber se registrou

```mermaid
flowchart TD
  A["Dúvida: ponto das 12:03"] --> B["Lê o histórico da Sólides<br/>a cada 30 s por 5 min,<br/>depois a cada 10 min"]
  B --> C{"O ponto<br/>apareceu?"}
  C -->|sim| D["Avisa: Ponto registrado"]
  C -->|não| E["O relógio mostra<br/>Confirme o ponto 12:03"]
  E --> B
  E --> F{"Você responde"}
  F -->|"Registrou"| G["Guarda o ponto até<br/>a Sólides mostrar"]
  F -->|"Não registrou"| H["Apaga a anotação<br/>e libera novo clique"]
  F -->|"Ver na Sólides"| I["Abre o histórico<br/>para você olhar"]
  I --> B
```

Enquanto a dúvida de hoje não se resolve, ele não bate outro ponto por cima.

## 6. Como ele lê os pontos

```mermaid
flowchart TD
  A["Pede a página de horas"] --> B{"Respondeu?"}
  B -->|"não, ou com erro"| V{"A entrada da Sólides<br/>pede login?"}
  V -->|"sim"| C
  V -->|"não"| E["Mostra os pontos salvos<br/>e avisa: fora do ar"]
  B -->|sim| T["Acerta o relógio pela<br/>hora da Sólides"]
  T --> C{"Que página é?"}
  C -->|login| L["Pede para você entrar"]
  C -->|"pontos, mas no formato errado"| M["Avisa que a página mudou.<br/>Não apaga o que já tinha"]
  C -->|pontos| O["Junta com o histórico salvo"]
  O --> P["Confere os pontos batidos aqui<br/>que ela ainda não mostrava"]
  P --> Q["Mostra o dia"]
```

**Relógio do computador errado:** com 2 minutos ou mais de diferença, o programa usa a hora da Sólides e avisa.

## 7. Como ele calcula a hora de sair

```mermaid
flowchart LR
  J["Jornada do dia"] --> F["Falta trabalhar"]
  T["Já trabalhado"] --> F
  A["Tempo de almoço"] --> R["Almoço que falta tirar"]
  U["Almoço já tirado"] --> R
  E["Última entrada"] --> S(["Hora de sair"])
  F --> S
  R --> S
```

Exemplo: jornada de 8h e 1h de almoço. Entrou às 08:00, almoçou das 12:00 às 13:00, foi ao médico das 15:00 às 16:30.

| Conta | Valor |
|---|---|
| Já trabalhado | 4h + 2h = 6h |
| Falta trabalhar | 2h |
| Almoço que falta | nada |
| **Hora de sair** | 16:30 + 2h = **18:30** |

## 8. Como ele guarda os arquivos

```mermaid
flowchart TD
  G["Gravar"] --> G1["Escreve num arquivo novo, ao lado"]
  G1 --> G2["O novo entra no lugar do atual"]
  G2 --> G3["Grava uma cópia igual"]

  L["Abrir"] --> L1{"O arquivo<br/>está bom?"}
  L1 -->|sim| L2["Usa"]
  L1 -->|não| L3["Guarda o estragado de lado"]
  L3 --> L4{"Há uma<br/>cópia boa?"}
  L4 -->|sim| L5["Recupera e avisa"]
  L4 -->|não| L6["Começa um novo e avisa"]
```

| Arquivo | O que tem |
|---|---|
| `config.json` | Suas preferências |
| `conta.bin`, `sessao.bin` | Código, PIN e sessão da Sólides, cifrados pelo sistema |
| `dados.json` | Pontos lidos da Sólides |
| `pontos-locais.json` | Pontos batidos aqui que a Sólides ainda não mostra, e as dúvidas |
| `motivos.json` | Motivo de cada saída |
| `manual.json` | Pontos do modo manual, por empresa |
| `copias/` | Cópias do `manual.json` dos últimos 10 dias com ponto |
| `pontos.txt`, `pontos-manual.txt` | Os pontos em texto, para você abrir |
| `sessao.log` | Quando entrou, leu e deu erro, sem dados pessoais |

A pasta fica em `%APPDATA%\relogio-ponto` no Windows e em `~/.config/relogio-ponto` no Linux.

## 9. Como ele se atualiza

```mermaid
flowchart TD
  A["Uma vez por dia"] --> B{"Há versão nova<br/>no GitHub?"}
  B -->|não| Z["Não mostra nada"]
  B -->|sim| C["Avisa. Só baixa se você clicar"]
  C --> D["Abre a janela com a barra de progresso e baixa.<br/>Confere o SHA-256 publicado no GitHub"]
  D -->|"não confere, ou parou"| E["Descarta e oferece tentar de novo.<br/>O relógio continua como está"]
  D -->|confere| F{"Sistema"}
  F -->|Windows| W["Roda o instalador por cima"]
  F -->|Linux| X["Troca só os arquivos do programa.<br/>Se algo falhar, desfaz"]
  W --> R["Reabre sozinho e avisa se deu certo"]
  X --> R
```

Os seus dados ficam em outra pasta e não são tocados.

**Voltar uma versão** usa o mesmo caminho: você pede no menu, a janela mostra para qual versão vai e só baixa depois do seu sim. Depois de voltar, ele não avisa mais da versão que você deixou; avisa quando sair uma mais nova. A exceção é a 1.2.3, que ainda não sabe disso: ela avisa da mais nova no dia seguinte. Não volta para antes da 1.2.3, porque as anteriores não têm garantia de ler os dados de hoje.

## 10. Mapa do código

`main.js` liga as partes. Os arquivos de `src/` fazem uma coisa cada, e quase todos são contas puras, sem tela nem internet: por isso dá para testar cada um sozinho.

```mermaid
flowchart LR
  telas["<b>Telas (ui/)</b><br/>timer.js: o relógio<br/>pontos.js: balão e perguntas<br/>conta.js, config.js<br/>corrigir.js, historico.js<br/>atualizar.js"]
  preload["<b>preload.js</b><br/>o que a tela<br/>pode pedir"]
  main["<b>main.js</b><br/>janelas, cliques<br/>e avisos"]
  contas["<b>Contas do dia</b><br/>calculo.js, fases.js<br/>resumo.js, motivos.js<br/>manual.js"]
  solides["<b>Conversa com a Sólides</b><br/>bater.js, ler-pagina.js<br/>preencher.js, local.js<br/>relogio-certo.js"]
  casa["<b>Computador</b><br/>arquivos.js, config.js<br/>historico.js, inicio.js, tela.js<br/>atualizacao.js, instalar.js"]

  telas <--> preload
  preload <--> main
  main --> contas
  main --> solides
  main --> casa
```

| Arquivo | O que faz |
|---|---|
| `main.js` | Abre as janelas, recebe os cliques e decide o que fazer |
| `preload.js` | Lista fechada do que as telas podem pedir ao programa |
| `src/calculo.js` | Estado do dia, hora de sair e próximo ponto |
| `src/fases.js` | Texto, cor e avisos de cada parte do dia |
| `src/resumo.js` | Linhas e saldos do balão |
| `src/motivos.js` | Motivo de cada saída: almoço, volto hoje, fim do dia |
| `src/manual.js` | Pontos do modo manual e das empresas |
| `src/bater.js` | Bate o ponto na tela oficial, com um clique só |
| `src/ler-pagina.js` | Tira os pontos da página da Sólides |
| `src/preencher.js` | Preenche código e PIN |
| `src/local.js` | Pontos batidos aqui que a Sólides ainda não mostra, e as dúvidas |
| `src/relogio-certo.js` | Diferença entre o relógio do computador e o da Sólides |
| `src/arquivos.js` | Gravação segura e cópias |
| `src/config.js` | Preferências e a conferência delas |
| `src/historico.js` | Junta os dias lidos e gera o `pontos.txt` |
| `src/inicio.js` | Iniciar junto com o computador |
| `src/tela.js` | X11 ou Wayland, no Linux |
| `src/atualizacao.js` | Procura a versão nova e a anterior |
| `src/instalar.js` | Baixa, confere e instala a versão nova |
| `ui/timer.js` | O relógio |
| `ui/pontos.js` | O balão dos pontos e as perguntas |
| `ui/conta.js` | Tela do código e do PIN |
| `ui/config.js` | Tela de configurações |
| `ui/corrigir.js` | Correção de pontos do modo manual |
| `ui/historico.js` | Tela "Todos os pontos" |
| `ui/atualizar.js` | Janela de atualizar e de voltar uma versão, com a barra de progresso |

## 11. Testes

**Nenhum teste bate ponto de verdade.** Eles usam uma Sólides falsa, dados inventados e uma pasta temporária, e a internet fica bloqueada.

```mermaid
flowchart LR
  U["Unitários<br/>test/unidade"] -->|"cada arquivo de src/, sozinho"| N["npm test"]
  I["Integração<br/>test/integracao"] -->|"o main.js inteiro, com janelas simuladas"| N
  L["Linux<br/>test/linux"] -->|"a atualização do Linux; pulados no Windows"| N
  A["Aplicativo<br/>test/app"] -->|"o programa aberto, com cliques na tela"| T["npm run test:app"]
```
