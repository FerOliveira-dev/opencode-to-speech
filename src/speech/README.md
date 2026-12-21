# Camada de fala

As regras foram separadas por tipo. Cada arquivo cuida de uma coisa só:

- `units.ts` — unidades, durações, velocidades, taxas e versões, antes da normalização de números.
- `operators.ts` — reconhece operadores de comparação, atribuição, aritméticos e lógicos; as leituras vêm de `operators` no JSON.
- `pronunciations.ts` — carrega o JSON da língua, monta as tabelas e cuida de camelCase e código inline.
- `spelling.ts` — aplica os nomes de letras e dígitos que vêm do JSON.
- `numbers.ts` — padroniza separadores numéricos sem soletrar números, versões ou endereços.
- `acronyms.ts` — quando uma sigla é soletrada e quando um token é lido como palavra.
- `paths.ts` — caminhos, rotas, URLs e nomes de arquivo.
- `source.ts` — classificação compartilhada de delimitadores, tokens iniciados por hífen e identificadores alfanuméricos.
- `context.ts` — CEP por dígitos e numerais romanos em contextos explícitos, antes de intervalos e siglas.
- `blocks.ts` — separa o Markdown original em blocos estáveis, tanto para texto completo quanto para fragmentos ao vivo; não normaliza a fala.
- `markup.ts` — distingue identificadores entre sinais de menor/maior de marcação HTML na extração de Markdown.
- `text.ts` — snake_case e limpeza de espaços.
- `index.ts` — junta tudo na ordem correta.

O `tts.ts` coordena a extração de Markdown e o pipeline de fala com os módulos desta pasta.

`word-shape.ts` seleciona o módulo de reconhecimento de palavras conforme o idioma solicitado. Por enquanto, apenas `lang/pt.ts` está implementado: ele aproxima a estrutura silábica portuguesa por regex, sem vocabulário. Futuros idiomas devem registrar seus próprios módulos; enquanto não existirem, conservam a preparação atual, sem receber regras portuguesas. Na classificação genérica de identificadores mistos iniciados por letras, trechos reconhecidos não são soletrados só por estarem acompanhados de dígitos: `device2` mantém “device” e o número segue a normalização comum. Trechos sem estrutura de palavra, como `eth` em `eth0`, mantêm a soletração. Leituras explícitas, unidades, versões, caminhos, siglas e os códigos iniciados por dígitos conservam as regras anteriores. A identificação é estrutural: não comprova que uma sequência exista no idioma.

O módulo português também ajusta gênero e singular/plural dos substantivos de contagem já declarados nas tabelas de taxas, depois da normalização numérica e antes das pronúncias finais. Por exemplo, `1req/h` produz “uma requisição por hora” e `2mensagens/s`, “duas mensagens por segundo”. A regra não tenta inferir o gênero de qualquer palavra da prosa; abreviações sem expansão configurada conservam sua grafia. A preparação de títulos Markdown em português inclui a pontuação final mesmo quando o título é sintetizado em um bloco isolado. `stripMarkdown` continua apenas extraindo o texto, sem acrescentar essa pontuação.

Na leitura do aplicativo, `speakPrepare` normaliza cada bloco original uma única vez e guarda o texto preparado no servidor. A rota de áudio usa `streamPreparedSpeech`, sem reaplicar as pronúncias ao texto já normalizado. Blocos sem letras nem dígitos são sinalizados como vazios e não chegam ao worker. O player mantém uma única sessão de áudio para todos os blocos da resposta, com frames PCM separados por solicitação e síntese sequencial. Os testes de `speech-blocks`, `auto-read` e `gui-ps-player` cobrem fragmentação arbitrária, reconciliação do texto final, ordem, pré-geração limitada, pausa e cancelamento.

## Pronúncia

Toda palavra ou frase com pronúncia própria fica em `lang/<língua>.json`, na chave `words`. Para corrigir ou acrescentar uma pronúncia, edite essa chave:

```json
{
  "words": {
    "deploy": "deplói",
    "minha palavra": "mi nha pa la vra"
  }
}
```

A chave é falada como palavra inteira, então `header` não casa dentro de `headers`. Todas as pronúncias ignoram maiúsculas e minúsculas: `CPU`, `cpu` e `Cpu` usam a mesma entrada, assim como `Mac`, `mac` e `MAC`. Não existe lista de exceções por capitalização. Entradas cuja pronúncia é a própria palavra, como `RAM`, `CUDA` e `DE`, preservam a capitalização original e impedem a soletração como sigla.

Operadores ficam na categoria própria `operators`, não em `words`: comparações e atribuição (`=`, `==`, `===`, `!=`, `!==`, `<`, `>`, `<=`, `>=`, `≤`, `≥` e `≠`), aritméticos (`+`, `-`, `*`, `/`) e lógicos (`&&`, `||`). A regra reconhece sequências completas antes de consultar a categoria correspondente no JSON. Comparações podem ficar coladas aos operandos, como `a>=2`. Operadores aritméticos e lógicos mantêm os limites de palavra: `a / b` é uma operação, mas `a/b`, hífens dentro de palavras e C++ não são reescritos como operações genéricas. A barra vertical simples tem leitura literal em `symbols["|"]`, atualmente `barra vertical`, e também é reconhecida sem espaços, como `a|b`; `||` continua consultando apenas `operators`. A leitura literal de hífen fica em `symbols["-"]`, sem substituir a subtração em `operators["-"]`. Uma sequência sem entrada, como `=>`, `====`, `|||` ou `++`, permanece intacta em vez de ser interpretada em partes. Não há exceção fixa para a leitura de `x` antes de uma atribuição: vale a pronúncia de `X` em `words`.

Os operadores `-` e `/` também são expandidos antes das regras de unidades e da normalização de números. Isso impede que `5 - 2` vire um intervalo: as leituras são `cinco menos dois` e `seis dividido por dois`. Os demais operadores mantêm sua etapa de expansão para não mudar a concordância dos números. Um hífen ASCII separado dos operandos é subtração; intervalos compactos (`10-20`) e intervalos com meia-risca ou travessão (`10 – 20`) continuam com leitura de intervalo. Caminhos permanecem protegidos nessa etapa.

O texto não é convertido para minúsculas, nem dentro de código inline. O normalizador Rust foi alterado e o WebAssembly recompilado para preservar a caixa das palavras não expandidas: `BNDES` continua `BNDES`, sem forçar soletração. Não existe restauração posterior de maiúsculas em JavaScript. Números, datas, valores e abreviações continuam sendo expandidos pelas regras do normalizador. Identificadores camelCase são separados em palavras sem mudar suas letras: `cleanForSpeech` vira `clean For Speech`. Termos cadastrados, como `iPhone`, continuam inteiros antes da aplicação da pronúncia. Dentro de código inline, um trecho feito só de letras isoladas é lido pelo nome de cada letra da chave `letters`: `A, E, I, O, U` vira `á, é, í, ó, ú`.

As chaves `letters` e `digits` guardam o nome falado de cada letra e de cada dígito e fornecem as leituras usadas pelo módulo de soletração. Não cadastre em `words` entradas como `PR: "pê érre"` ou `HTTP: "agá tê tê pê"`. O módulo de siglas considera tokens de duas a oito letras ASCII maiúsculas ou dígitos, com ao menos uma letra. Tokens sem vogal, com dígito ou com até três caracteres, como `HTTP`, `CSS`, `E2E` e `ID`, são soletrados quando não têm leitura cadastrada. Tokens em maiúsculas com vogal e mais de três letras, como `README`, `FAIL` e `DADOS`, são lidos como palavra e não são soletrados. O módulo também reconhece plurais com `s` minúsculo, como `IDs`. A soletração roda depois da extração de caminhos e da separação de camelCase, antes e depois do normalizador. O módulo de siglas não soletra sequências hexadecimais maiúsculas de seis ou mais caracteres; a remoção de hashes acontece separadamente na extração da prosa.

Não há soletração automática de palavras inteiramente minúsculas nem conversão prévia delas para maiúsculas. `fr`, `html`, `tts` e `cpp` permanecem como estão quando não têm leitura própria cadastrada. `PT` e `BR` têm entradas explícitas no dicionário do usuário, que também valem para `pt` e `br`. Siglas maiúsculas sem entrada própria continuam sujeitas ao motor de siglas. A ausência de vogais não cria uma exceção para palavras minúsculas.

Pronúncias próprias, como as de `GPU`, `JSON` e `WAV`, continuam em `words` e têm prioridade, com os valores definidos pelo usuário. A comparação sem distinguir maiúsculas e minúsculas vale para esse dicionário: `GPU` e `gpu` usam a mesma entrada. Já `ID` é soletrado e `id` permanece como está porque não há entrada própria para eles e a regra automática só reconhece maiúsculas.

O nome da letra `E` na soletração usa o som aberto de `letters`: `é`. Isso vale dentro de siglas soletradas, como `E2E`, e dentro de código inline quando o trecho contém só letras isoladas. Em texto comum, o `E` isolado e a conjunção `e` não recebem essa substituição; a leitura contextual fica a cargo do TTS. Os nomes de outras letras, como `bê`, `cê` e `dê`, não são alterados.

A soletração separa os nomes das letras apenas com espaços, sem inserir vírgulas ou pausas artificiais, mesmo entre letras repetidas: `CSS` vira `cê ésse ésse`, e `HTTP` vira `agá tê tê pê`. Também não há pausa adicional antes da palavra seguinte: `CSS está pronto` vira `cê ésse ésse está pronto`. A pontuação original do texto é preservada.

Siglas ligadas por hífen, como `NSU-ID`, são soletradas dos dois lados, preservando o hífen tanto na prosa quanto no código inline. Caminhos e nomes de arquivo continuam protegidos até a extração dos seus nomes. Caixa alta, por si só, não distingue uma sigla de uma palavra comum: a regra usa a presença de vogal e o tamanho do token, sem classificação linguística completa nem dicionário externo. Por isso siglas institucionais com vogal, como `IBGE`, são lidas como palavra; quem precisar da soletração pode cadastrar a pronúncia em `words`, como já ocorre com `INSS`, `MED` e `GMUD`.

A chave `units` reúne tudo o que a regra de unidades precisa: `storage` para tamanhos, `rates` para taxas já escritas como `Mbps`, `durations`, `speeds`, `rateTimes`, `rateLeft` e `rateCountable`. As palavras de ligação ficam em `per`, `version`, `point`, `range` e `multiplier`. Para acrescentar uma unidade, inclua o símbolo e as formas singular e plural; `Kb/s` não precisa de entrada própria porque a regra combina qualquer símbolo de `storage` com `/s`. Um símbolo sozinho também é falado: `Kb` vira `kilobit`, e `Kb/s` vira `kilobits por segundo`, inclusive dentro de código inline.

A expansão de unidades roda antes da separação de camelCase, da soletração de siglas e da normalização de números. Assim, `32 GB` vira `trinta e dois gigabytes`, e `32 kB` vira `trinta e dois kilobytes`, e não letras separadas ou soletradas. Unidades preservam a distinção de maiúsculas e minúsculas: `MB` é megabyte e `Mb` é megabit.

Quantidades aceitam sinal, agrupamento de milhares no padrão brasileiro (`1.000 GB`, `1.234,5 MB`) e decimais com vírgula ou ponto (`1,5 GB`, `1.5 GB`). Um ponto seguido por grupos completos de três dígitos é interpretado como agrupamento de milhares; `1.000 GB` usa o plural. Os separadores são padronizados antes de delegar a escrita dos números ao normalizador. Dentro de código inline, sinais numéricos e pontos internos de números não viram pausas.

Números isolados também recebem essa padronização: `1.5` vira `um vírgula cinco`. Versões, datas completas, endereços IPv4 válidos e números embutidos em identificadores ficam para suas regras específicas. Intervalos numéricos com hífen, meia-risca ou travessão (`10-20 GB`, `10–20 GB`) usam `range`, inclusive dentro de código inline. Um sinal negativo isolado não é um intervalo.

Frases cadastradas são reconhecidas antes da separação de sublinhados: `APPLE_SILICON` mantém a pronúncia de `APPLE SILICON`, independentemente da capitalização. Sublinhados que não pertencem a frases cadastradas continuam separadores, sem vírgulas artificiais. Taxas seguidas de um sufixo de identificador (`km/h_abc`) preservam a taxa e o sufixo; caminhos completos, como `src/km/h_abc`, continuam seguindo a regra de caminhos.

Taxas com quantidade combinam os símbolos de `storage` com qualquer denominador de `rateTimes`, como `1 GB/min` e `2 MB/h`. Listas de taxas separadas por vírgula ou ponto e vírgula são reconhecidas antes da extração de caminhos; `2 MB/s,3 GB/s` mantém as duas taxas. Vírgulas decimais e pontuação dentro de URLs não são divididas por essa regra.

Taxas contáveis compactas, como `2req/h`, `2tokens/s` e `2linhas/s`, separam a quantidade e consultam `rateLeft` ou `rateCountable`, com o mesmo resultado das versões com espaço. Isso não acrescenta flexões ao dicionário nem uma revisão geral de concordância. Multiplicadores `2x` e `2×` usam `units.multiplier` por padrão, antes da classificação de identificadores mistos; a API `expandUnits` permite desativá-los com `multiplier: false`. Sufixos de identificadores, como em `job2x`, `2xx` e `2x3`, não são multiplicadores.

Em português, um CEP de oito dígitos, com ou sem hífen depois do quinto, é lido dígito a dígito quando vem depois de `CEP`, com dois-pontos opcionais. Os zeros são preservados e o hífen não vira intervalo. Numerais romanos canônicos em caixa alta, de I a MMMCMXCIX, são convertidos para números cardinais apenas depois de `século`, `inciso`, `capítulo`, `artigo` ou `título`, incluindo abreviações cujos valores no JSON correspondam a esses contextos, como `séc.` e `inc.`. Fora desses contextos, ou em formas inválidas/minúsculas, permanecem as regras anteriores. Caminhos, URLs e leituras explícitas continuam protegidos nessa etapa.

A chave `patterns` guarda exceções que precisam de contexto, como `.cpp`, `.venv`, `C++` e `SHA-` seguido de número. Cada item tem `source`, que é uma expressão regular, `spoken`, que é o texto falado, e `phase`, que pode ser `before` ou `after` a normalização de números. Só mexa aqui se a pronúncia depender do contexto.

Para soletrar um padrão, use `spelling` no lugar de `spoken`: `.cpp` usa `"spelling": "CPP"` e passa pelo mesmo módulo das siglas, sem inserir pausas artificiais. Qualquer padrão com `spelling` é reconhecido antes de perder pontuação, separar camelCase ou normalizar números, tanto em texto comum quanto entre crases. Essa proteção é automática: não exige `inline: true` e independe de `phase`. O campo histórico `inline: true` em padrões com `spoken`, como `SHA-` seguido de número, habilita seu reconhecimento antecipado no fluxo compartilhado; não cria mais uma limpeza separada entre crases.

O campo `spelling` recebe os caracteres originais, como `CPP`, e não seus nomes já escritos, como `cê pê pê`. Na extração de caminhos, a regra atua sobre os segmentos que serão falados, ainda com sua pontuação original. Uma extensão marcada para soletração tem prioridade sobre a omissão de extensões; diretórios descartados, domínio, consulta e fragmento de URLs continuam silenciosos. O mecanismo vale para qualquer padrão cadastrado, não só extensões. `.cpp` tem um padrão explícito de soletração e `CPP` é uma sigla; a palavra minúscula isolada `cpp` não é soletrada automaticamente.

Em rotas, todos os segmentos serão falados, então os padrões são reconhecidos no caminho inteiro antes da divisão pelas barras. Um padrão como `tag/id` pode ser soletrado em `rota /api/tag/id`. Em arquivos, diretórios e URLs, só o último segmento é retido; um padrão que inclua trechos descartados não se aplica. Assim, cadastrar `tag/id` não faz o diretório `tag` voltar à fala em `pasta/tag/id.js`.

Datas completas com barras e ano de quatro dígitos, como `10/12/2026`, também são preservadas entre crases para o normalizador fazer a leitura contextual da data. Barras de outros identificadores continuam seguindo as regras de caminhos, taxas ou operadores.

Palavras técnicas como `risc` e `powerpc` ficam em `words` como qualquer outra.

## Classificação compartilhada de fonte

A extração de código inline não expande unidades ou caminhos nem substitui separadores por pausas. Ela conserva o texto para o mesmo pipeline usado na prosa. Permanecem duas distinções que dependem do Markdown: descartar um trecho inline inteiramente hexadecimal e ler uma lista explícita de letras isoladas pelos nomes de `letters`. Símbolos de operações e pontuação de identificadores não tornam um trecho uma lista de letras. `stripMarkdown` conserva os separadores; a preparação para voz pertence a `cleanForSpeech`.

Depois das abreviações e da subtração/divisão separadas por espaços, `source.ts` classifica a fonte antes da extração de caminhos, da separação de camelCase e da normalização completa:

- Um token delimitado no formato `<identificador>` perde apenas os delimitadores: `<interface>` vira `interface`. Operandos adjacentes, como `a<b>c`, não têm esse formato de token isolado e continuam comparações. Na prosa, elementos HTML conhecidos, tags com atributos, tags pareadas e blocos HTML continuam sendo marcação. Um nome desconhecido e isolado entre sinais é ambíguo; a política é preservá-lo como identificador, não descartá-lo como HTML.
- Tokens com um ou dois hífens iniciais seguidos de uma letra ASCII omitem os hífens iniciais na fala; hífens internos desses tokens e sublinhados separam componentes. Essa regra não soletra nem altera a caixa do conteúdo: os componentes seguem pelo pipeline normal, com as mesmas pronúncias, estruturas reconhecidas e critérios de soletração usados sem prefixo. Assim, `--check` vira `tchék`, `--help` continua `help` e `--dry-run` vira `dry run`. Essa política vale globalmente: `-x` não é subtração simbólica. Números negativos, intervalos e hífens internos de palavras mantêm seus tratamentos. A entrada `symbols["-"]` permanece disponível no JSON, mas não é usada para anunciar opções.
- Identificadores ASCII que misturam letras e dígitos, sem leitura própria, usam nomes de letras e de cada dígito: `eth0` vira `é tê agá zero`. Isso também vale para `2fa` e `1080p`; não depende do nome de um programa ou de uma interface. Componentes camelCase são separados antes da leitura literal, permitindo manter leituras explícitas, como `JSON` em `parse2JSON`.
- Caminhos e URLs ficam protegidos. Antes de soletrar um candidato misto, consultam-se as regras de unidades/versões e o normalizador nativo: se eles transformarem o token, ele permanece para essas regras, sem duplicar suas gramáticas. A expansão efetiva de unidades continua depois da extração de caminhos, preservando casos como `/v1/users`. Décadas como `1990s` também permanecem intactas. Hashes já foram removidos na extração.
- Uma entrada de `words` que cubra todo o candidato tem prioridade sobre a classificação. Padrões contextuais de `patterns` também protegem correspondências parciais, como `cores` em `2cores`, para não perder seu contexto. Uma entrada de palavra só para as letras internas, como `BR` dentro de `-br`, não impede o tratamento dos separadores externos; a pronúncia do conteúdo continua respeitando essa entrada.

Não há lista de comandos nesta classificação. Pronúncias particulares de programas ou palavras continuam sendo escolhas explícitas do dicionário.

## História para validação auditiva

`tests/fixtures/speech-validation-story.md` contém a história **A noite em que o laboratório voltou a falar**, dividida em capítulos para facilitar a escuta. Ela reúne todas as entradas atuais de `words`, o alfabeto e os dígitos, todas as grafias das tabelas de unidades, operadores, contextos de símbolos e exemplos dos padrões do JSON. Também mistura prosa e código inline, caixa, opções de comandos, caminhos, HTML, Markdown, hashes, horários e estruturas numéricas.

`tests/speech-validation-story.test.mjs` confere essa cobertura contra o JSON: entradas novas exigem exemplos na história. Também verifica a preservação do conteúdo ao dividir a fala em trechos e algumas regressões já conhecidas. A presença de um termo na fonte não prova que sua pronúncia final está correta. A história ainda precisa de validação auditiva; não há saída completa aprovada nem áudio de referência criado automaticamente a partir dela.

## Normalizador, horários e limpeza

O WebAssembly em `tools/tts-normalize` é multilíngue e usa suas próprias regras Rust; ele não lê nosso `pt-BR.json`. O JSON alimenta a camada TypeScript, incluindo pronúncias, operadores e unidades. Os patches locais, a origem do código e o procedimento de recompilação ficam no [README do normalizador](../../tools/tts-normalize/README.md).

Horários em português usam unidades explícitas: `10h30`, `10:30` e `10h30min` têm a mesma leitura; `10:30:15`, `10h30min15s` e `10h30min15sec` incluem segundos. Minutos e segundos zerados são omitidos, `00:00` vira `meia-noite` e as unidades concordam em singular e plural. Os sufixos de horário não substituem a lista de durações: `30min`, `15s` e `500ms` continuam passando pelas regras de `units.durations`.

A extração de Markdown remove hashes por uma função central: em prosa, tokens hexadecimais autônomos de 7 a 64 caracteres precisam misturar letras e dígitos; um trecho inteiro de código inline com 7 a 64 caracteres hexadecimais é descartado mesmo quando contém só letras ou só números. Números e palavras hexadecimais em prosa não são descartados por essa regra. Uma lista explícita de símbolos visuais, como setas, marcadores geométricos e marcas de status, é substituída por espaços, sem remover categorias Unicode inteiras.

## Caso aprovado para regressão

O texto natural aprovado em áudio pelo usuário está em `tests/fixtures/approved-stock-reply.txt`, e a saída esperada da limpeza está em `tests/fixtures/approved-stock-reply.speech.txt`. O teste em `tests/libra-clean.test.mjs` compara o texto completo, uma variação com operadores, horário, duração e caminho em código inline e a preservação das palavras na divisão em trechos. C++ permanece em prosa nas duas versões, como no texto aprovado.

Esses testes validam a entrada enviada à voz, não a qualidade da síntese. A aprovação auditiva do texto é uma referência manual, não uma garantia de que toda geração futura terá a mesma pronúncia. Uma transcrição automática que deixe de registrar uma palavra não comprova, por si só, que o áudio a omitiu.

`tests/source-classification.test.mjs` cobre a classificação global e seus conflitos. O texto completo de rede está em `tests/fixtures/network-commands-reply.md`, com a saída textual esperada em `tests/fixtures/network-commands-reply.speech.txt`; isso não declara aprovação auditiva das pronúncias dos programas.

## Abreviações

Abreviações também ficam em `words`, com o ponto ou o marcador ordinal na chave. O valor é o texto falado:

```json
{
  "words": {
    "ex.": "exemplo",
    "obs.": "observação",
    "pág.": "página",
    "nº": "número"
  }
}
```

Como a chave termina em ponto ou ordinal, ela é reconhecida antes da normalização de números, então funciona no texto normal e também dentro de código inline.

No pipeline completo, a leitura antecipada de uma abreviação fica protegida até o fim: `p.s.` produz `post scriptum`, sem reaplicar a entrada `POST` ao resultado. Os marcadores temporários não contêm letras nem números e são removidos antes do envio ao sintetizador. Substituições contextuais junto de quantidades também mantêm separação: o padrão de `cores` transforma `2cores` em `2 córs` antes da normalização do número. A limpeza de pausas só remove pontuação antes de pontos inseridos em quebras de linha; não cola palavras ou arquivos a dotfiles como `.env`.

`tests/text-audit-regressions.test.mjs` cobre os sete grupos de problemas encontrados na auditoria textual, todas as entradas de `words` em prosa e inline e taxas compactas com todos os denominadores configurados. Essas verificações aprovam texto, não áudio.

## Outra língua

Crie `lang/<língua>.json` com a mesma estrutura e registre o arquivo em `PACKS`, dentro de `pronunciations.ts`. Hoje a camada manual só roda para português explícito; habilitar outra língua também exige liberar essa língua no fluxo de fala.

Depois de editar o JSON ou substituir o WebAssembly recompilado, reinicie o serviço ou recarregue o aplicativo: tanto o dicionário quanto a instância do normalizador ficam carregados na memória.
