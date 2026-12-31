# OpenCode to Speech

Plugin para ouvir respostas do OpenCode e ditar mensagens pelo microfone.
O motor de preparação de fala do projeto transforma caminhos, números,
identificadores e siglas em texto adequado à leitura pelo Libra TTS. O ditado
contínuo usa o Nemotron da NVIDIA e mostra a transcrição no campo de mensagem
(composer) enquanto você fala.

A síntese e o reconhecimento de fala rodam localmente, sem provedores remotos
nem chaves de API. A instalação requer internet para baixar os runtimes,
as dependências e os modelos. O ditado captura áudio em memória; não oferece
gravação nem transcrição de arquivos de áudio.

**[Instalação](#instalação) · [Exemplos de fala](#exemplos-verificados) · [Atalhos](#comandos-e-controles) · [Problemas comuns](#problemas-comuns)**

## Instalação rápida

Com o OpenCode instalado e disponível no terminal, execute para instalar o
plugin e preparar **leitura com Libra + ditado com Nemotron**:

```sh
curl -fsSL https://raw.githubusercontent.com/FerOliveira-dev/opencode-to-speech/main/setup.sh | sh
```

Depois da instalação, abra **Configurações → Voz** para ativar o plugin,
escolher a voz e testar o microfone.

**[Instalar apenas um motor ou preparar os runtimes →](#escolher-o-que-instalar)**

## O que o plugin faz

- **Leitura com controles:** ouça a última resposta ou uma mensagem específica;
  pause, retome ou pare a reprodução.
- **Ditado contínuo:** acompanhe o texto parcial e escolha enviar, manter o
  texto sem enviar ou cancelar, com o ditado vinculado à conversa de origem.
- **Leitura automática:** ouça novas respostas enquanto elas chegam, em blocos.
- **Configurações de voz:** escolha voz, estilo, idioma, ritmo e volume; instale
  os modelos e teste o microfone pela página **Voz**.

## Motor de preparação de fala

Durante a leitura, o texto exibido no chat não muda. O motor prepara apenas
a entrada do sintetizador, com regras e um dicionário de pronúncias PT-BR:

- **Foco no texto da resposta:** tabelas, blocos de código e imagens não são
  lidos. Código entre crases recebe o mesmo tratamento do restante do texto.
- **Pronúncias consistentes:** o dicionário define leituras de palavras e
  expressões, com prioridade sobre as regras gerais.
- **Texto técnico compreensível:** caminhos, arquivos, rotas, identificadores,
  siglas e operadores recebem leituras conforme o contexto, em vez de entregar
  seus separadores crus à voz.
- **URLs sem ruído:** lê domínio e caminho, sem anunciar protocolo,
  credenciais, parâmetros de consulta ou fragmento. Nenhum endereço é acessado.
- **Valores por extenso:** prepara números, moedas, datas, horários, durações,
  taxas e intervalos, com concordância de gênero e número. Distingue `MB` de
  `Mb` e unidades de letras usadas em outros contextos.
- **Preparação sem duplicação:** preserva as leituras do dicionário e prepara
  cada bloco uma única vez antes de colocá-lo na fila de leitura.

### Exemplos verificados

Frases como as que aparecem em uma conversa de desenvolvimento, com siglas,
unidades compactas, horários e caminhos na escrita original. As saídas abaixo
foram conferidas com `cleanForSpeech`; mostram o texto preparado, não uma
transcrição do áudio:

| Texto no chat | Enviado ao TTS |
|---|---|
| `O plugin do OpenCode usa Libra TTS para ler as respostas em voz alta.` | O plâguin do óupenkode usa Libra tê tê ésse para ler as respostas em voz alta. |
| `O download chegou a 2MB/s, mas ainda faltam 500MB.` | O download chegou a dois megabytes por segundo, mas ainda faltam quinhentos megabytes. |
| `A reunião começa às 10h30, e a migração pode levar 2h.` | A reunião começa às dez horas e trinta minutos, e a migração pode levar duas horas. |
| `A GPU tem 8GB de memória; o modelo está usando 2GB.` | A gêpeú tem oito gigabytes de memória; o modelo está usando dois gigabytes. |
| `Ajuste a pronúncia em src/speech/lang/pt-BR.json e ouça a resposta novamente.` | Ajuste a pronúncia em sórs speech lang pê tê bê érre e ouça a resposta novamente. |
| `A requisição GET /api/users/:id falhou; confira o identificador do usuário.` | A requisição guét api users variável í dê falhou; confira o identificador do usuário. |

### Extensibilidade

Pronúncias, vocabulário, unidades e regras de concordância ficam em
[src/speech/lang/pt-BR.json](src/speech/lang/pt-BR.json). Esse arquivo permite
ampliar a curadoria PT-BR sem espalhar exceções pelo código.

O motor aceita conjuntos de regras por idioma; o conjunto curado distribuído
com o plugin é o PT-BR. A edição desses dados é feita nos fontes, não pela
página Voz. Veja o funcionamento em [src/speech/README.md](src/speech/README.md).

### Continuidade da leitura e do ditado

- Enquanto a resposta chega, a preparação emite blocos incrementais estáveis,
  com cuidado para Markdown e abreviações; cada bloco é preparado uma só vez.
- Fila e feed de leitura com cancelamento: parar interrompe a reprodução sem
  repetir conteúdo já dito.
- Workers residentes para os dois motores, com reuso entre leituras,
  aquecimento e recuperação automática após falha.
- O ditado mantém uma única stream de reconhecimento residente e isola cada
  conversa; o envio só ocorre com a confirmação da transcrição final.

## Motores locais e plataformas

- **Libra TTS** (leitura em voz alta): oito vozes, estilo, ritmo e seed; MLX
  no Apple Silicon e CUDA no Linux x64.
- **Nemotron** (ditado): checkpoint oficial
  `nvidia/nemotron-3.5-asr-streaming-0.6b` com Transformers/PyTorch, captura
  contínua por microfone e pontuação final offline.
- Requer OpenCode Desktop com suporte a plugins GUI (contrato 1.22).
- Linux x64: GPU NVIDIA com driver CUDA para os dois modelos, biblioteca
  PortAudio do sistema (`libportaudio2` no Ubuntu) para o microfone e `ffplay`
  (FFmpeg) para o player de leitura. O setup não instala pacotes do sistema.
- macOS Apple Silicon: MLX no Libra e MPS/CPU no Nemotron.

## Instalação

### Pré-requisitos

- Uma das plataformas descritas acima, com os requisitos de GPU e áudio.
- OpenCode instalado e comando `opencode` disponível no PATH.
- Git e `curl` para o procedimento abaixo.

O instalador usa o pacote publicado na branch `main`, não as alterações locais
do checkout.

### Escolher o que instalar

O comando da [instalação rápida](#instalação-rápida) prepara os dois motores.
Não é necessário escolher opções para o uso completo do plugin.

Para personalizar a instalação, substitua o `sh` final por `sh -s --` e
acrescente a opção desejada:

- `--component libra`: instala apenas o motor de leitura em voz alta.
- `--component nemotron`: instala apenas o motor de ditado.
- `--component all`: instala os dois motores; é o padrão.
- `--bootstrap-only`: prepara os runtimes sem baixar os modelos, que podem
  ser instalados depois pela página **Voz**.

### O que o instalador faz

**Atenção:** executar `./setup.sh` no checkout também instala o pacote da
`main` e continua a instalação a partir dele. Esse comando não carrega os
fontes locais no OpenCode.

O script prepara Node.js e Python em versões fixadas dentro de
`~/.local/share/opencode/voice-setup` e executa o instalador
(`tools/voice-setup-cli/install.py`), que baixa os modelos das releases do
repositório `FerOliveira-dev/opencode-to-speech` com URLs e hashes fixados no
instalador. Os modelos ficam em `~/.local/share/opencode/voice-models`
(`libra-tts/` e `nemotron/`).

Os downloads de modelos podem ser retomados após interrupções, e os arquivos
são conferidos com hashes SHA-256. A instalação também baixa dependências dos
runtimes; reserve espaço para os modelos e seus ambientes.

### Primeiro uso

1. Abra as configurações do OpenCode e entre em **Voz**. Se o plugin ainda
   não aparecer, reinicie o OpenCode após a instalação.
2. Ative o plugin e confira a disponibilidade dos modelos. A página permite
   instalar, atualizar ou cancelar a instalação.
3. Escolha a voz e o idioma do Libra e use o texto de teste para ouvir a leitura.
4. Use **Testar microfone** antes de iniciar o ditado no composer.
5. Ouça uma resposta pelo botão da mensagem ou inicie o ditado pelos controles
   e atalhos abaixo.

## Comandos e controles

- `Ctrl+Alt+S`: iniciar ditado no composer; durante a gravação, finalizar e enviar.
- `Ctrl+Alt+A`: ouvir a última resposta / parar toda a leitura.
- `Ctrl+Alt+W`: alternar leitura automática (atalho padrão; pode ser alterado em
  `tts.autoSpeakShortcut` via armazenamento/RPC, pois a página de configurações não
  expõe esse campo).
- Botões no composer: ditar, enviar ditado, manter texto, cancelar.
- Botão por mensagem: ouvir/parar a leitura daquela resposta; menu de contexto
  "Ouvir esta resposta".
- Página de configurações **Voz**: ativação, sons do ditado, instalação dos modelos,
  GPU (quando houver mais de uma), idioma do ditado, teste de microfone, voz/estilo/
  idioma/ritmo/seed/temperatura/intervalo do Libra, texto de teste, volume e
  leitura automática.

## Desenvolvimento e testes

```sh
npm install
npm run typecheck   # tsc --noEmit
npm run build:gui   # esbuild -> gui/init.js
npm test            # descoberta recursiva das suítes em tests/
```

As suítes são organizadas por domínio em `tests/` (speech, reading, dictation,
models, platform, server, settings, sessions e ui), com testes de hardware
opt-in e sondas manuais separados; comandos e interpretadores de cada suíte
Python estão em [tests/README.md](tests/README.md).

## Arquitetura

O código está organizado por domínio:

- `src/speech/`: preparação de texto e regras de pronúncia.
- `src/reading/`: síntese, fila e leitura automática.
- `src/dictation/`: integração com o reconhecimento contínuo do Nemotron.
- `src/server/`: composição do plugin e contrato RPC.
- `src/ui/`: controles e configurações; `gui/` contém o pacote da interface.
- `src/models/`, `src/platform/` e `tools/`: instalação, infraestrutura local
  e workers dos motores.

O mapa completo e a divisão de responsabilidades estão em
[docs/ARQUITETURA.md](docs/ARQUITETURA.md). O áudio chega à interface por um
servidor HTTP local, restrito ao loopback e autenticado por token.

A expansão de números, datas
e valores por extenso usa o normalizador de terceiros `tts-normalize` (WASM,
MIT; detalhes e créditos em
[tools/tts-normalize/README.md](tools/tts-normalize/README.md)).

## Limitações

- O streaming do Libra emite áudio frase a frase (granularidade de frases, não
  de amostras); o player consome os frames conforme chegam.
- A leitura automática usa os eventos de texto da sessão; respostas de
  subagentes não são lidas.
- Os testes de texto não comprovam qualidade auditiva nem pronúncia percebida;
  os testes de hardware do macOS são opt-in e não substituem a escuta manual.

## Problemas comuns

- **A página Voz não aparece:** reinicie o OpenCode e confira se a instalação
  terminou sem erros e se o Desktop atende ao contrato GUI indicado acima.
- **Modelo indisponível:** confira o estado da instalação na página Voz e
  consulte os detalhes do erro antes de tentar instalar novamente.
- **Microfone não funciona:** use **Testar microfone**, confira as permissões
  de acesso do sistema e o dispositivo de entrada selecionado no sistema.
  No Linux, confira também a instalação da biblioteca PortAudio.
- **Leitura sem som:** confira o volume do plugin, a saída de áudio do sistema
  e, no Linux, a disponibilidade de `ffplay`.

## Licenças

- Código deste plugin: MIT (ver `LICENSE`), copyright Fernando Oliveira.
- `tools/tts-normalize`: MIT, vendored da versão upstream 0.1.6
  (`paradoxe35/pocket-tts-server`) com patches documentados; dados de
  terceiros (listas de palavras curtas) CC BY 2.0 FR, Tatoeba contributors —
  ver [tools/tts-normalize/README.md](tools/tts-normalize/README.md) e o
  `THIRD_PARTY.md` upstream.
- Pesos do Nemotron: OpenMDW-1.1 (ver
  `tools/nemotron-local/LICENSE-OpenMDW-1.1.txt` e `tools/nemotron-local/NOTICE.md`).
- Código do Libra: licença do repositório upstream na revisão fixada.
