# Camada de fala

## Contrato

A preparação separa estrutura da fonte, regras linguísticas e saneamento final.
O texto exibido no chat não muda; só a entrada enviada ao sintetizador.

1. `../reading/synthesis.ts` extrai prosa do Markdown. Tabelas, blocos de código e imagens são
   silenciosos. Código inline conserva a fonte e usa as mesmas regras da prosa,
   inclusive para hashes e letras. Um tilde dentro de identificador não vira
   tachado Markdown.
2. `tokens.ts` é a fonte única de classificação estrutural e da decisão
   lexical: `classifySpeechToken(source, policy, previous, previousKind?)`
   devolve `source`, `kind` e `reading`. Tipos: `prose`, `path`, `url`,
   `route`, `file`, `identifier`, `number`, `operator`, `punctuation`. Letras,
   siglas, componentes, opções e operadores são decididos aqui — operadores
   pela leitura compartilhada `readOperatorRuns` (`operators.ts`) e letras pela
   decisão compartilhada `shapeLetterRuns` (`lexical.ts`), nunca por um passe
   paralelo. A lista de letras solitárias (`A, E, I, O, U`) também é uma
   decisão única, com contexto de sequência: `letterListReading` (`tokens.ts`)
   é consumida pela entrada comum e pelos helpers com contexto de texto; a
   extração Markdown nunca soletra sozinha. O contexto de quantidade usa a
   consulta central de papel numérico (`numericRole`, `numbers.ts`) — sobre a
   gramática numérica do pack selecionado (`numbers`) — na fonte INTEIRA do
   token anterior: letra solitária após quantidade pura
   (sinal, decimal, agrupamento de dígitos ou faixa) é símbolo de unidade
   (`1 h`, `5 km`, `10-20 kg`) — e só quando `words` não curar a leitura;
   versão (`v1.2`), relógio (`10:30`), década (`1990s`), quantidade compacta
   com unidade (`32GB`), taxa (`2MB/s`) e identificador terminado em dígito
   (`file42`, `arquivo.ts:42:7`) nunca criam esse contexto — o tipo coarse
   `number` cobre todos eles e não é licença universal, e a última palavra
   isolada (`v1.2` → `2`, `10:30` → `30`) destruiria o contexto numérico. O
   tipo do token anterior permanece como proteção adicional. Leituras
   configuradas em `words` têm prioridade sobre nome de letra e sobre
   contexto de unidade. Quantidades completas permanecem intactas para
   concordância com unidades.
3. `source.ts` injeta no classificador as políticas do idioma: reconhecimento de
   palavras, nomes das letras, leituras explícitas, normalizador e rótulos, e
   acompanha o tipo do token anterior como contexto; conduz também a decisão
   da lista de letras solitárias. `paths.ts` reexporta os tipos de `tokens.ts`.
4. Após a classificação, os passes aplicam somente pronúncia e tabelas
   (`applyTerms`, frases protegidas), unidades (`expandUnits`), normalização
   numérica e de data/hora (WASM + adaptador), concordância de gênero e
   saneamento — sem reidentificar letras, siglas, underscores, operadores ou
   caminhos no texto já convertido. Leituras de dicionário de palavra inteira
   ficam protegidas durante o passe de unidades (`withCuratedReadingsProtected`):
   a prioridade de `words` vale no pipeline inteiro, e o dicionário lê a
   leitura protegida depois, sem reinterpretação. O camelCase
   pós-classificação foi removido: o classificador já o decide via
   `policy.camel`. O helper `applySpeechRules` mantém escopo word-level
   com mascaramento documentado e delega cada decisão às mesmas entradas
   compartilhadas.
5. `sanitize.ts` é a última barreira: `_`, `/`, `\`, `@`, `#`, `~`, dois-pontos
   entre caracteres alfanuméricos e pontos entre letras não chegam crus à voz.
   Hífens de prosa, pontuação de frases e endereços IPv4 continuam distintos.
   A barreira é idempotente e não detecção: não reclassifica nem apaga
   significado para passar em teste.

As regras manuais são uma capacidade do pack: um idioma com pack registrado
(`pt`, `pt-BR`, `pt-PT`, `pt_BR` e qualquer tag registrada) roda a preparação
completa com os dados do seu pack; `auto` e idiomas sem pack conservam a
normalização nativa, sem pronúncias ou rótulos. O gate é a capacidade do
pack, nunca o nome do idioma, e o reconhecendor de `word-shape.ts` é
compilado dos dados do pack selecionado — sem fallback embutido. A seleção
central padrão aplica-se só na fronteira, com o idioma OMITIDO: um idioma
EXPLICITAMENTE sem pack não recebe decisão linguística nenhuma — sem guarda
de abreviações nos blocos, sem decisão camelCase, sem tabelas do pack pt.
Dentro do pipeline a política camel lê a engine selecionada diretamente
(`splitCamelWordsWithEngine`): a língua declarada do pack é o alvo do
normalizador, nunca uma chave de re-resolução da seleção ou do dicionário; o
plural de unidades no splitter também lê `lexical.pluralSuffix` — ausente,
não há sufixo.

## Política estrutural

- **Caminhos:** todos os segmentos são falados, inclusive diretórios. Extensões
  conhecidas não são anunciadas, exceto leituras de extensão explicitamente
  cadastradas. `src/speech` vira “sórs speech”; `tools/tts-normalize` conserva
  todos os segmentos de “tools tts normalize”, aplicando depois as pronúncias
  do JSON. `arquivo.ts:42:7` conserva linha e coluna.
- **URLs:** domínio e caminho inteiro são falados; pontos do domínio são
  anunciados como “ponto”. Protocolo, credenciais,
  consulta e fragmento não são lidos. Nenhuma URL é acessada. Uma URL sem
  caminho ainda fala seu domínio. As barras são separadores, não “dividido por”.
- **Rotas e branches:** mantêm todos os segmentos; parâmetros `:id`, `{id}` e
  `[id]` anunciam “variável” e seu nome, sem ler os delimitadores.
  `{userId}` vira “variável user í dê”.
- **Pacotes com escopo:** `@opencode/plugin` vira “pacote opencode plâguin”,
  sem anunciar “escopo”. **Variáveis:** `$HOME/.config` e `${HOME}/.config`
  anunciam “variável HOME config”: o nome mantém as maiúsculas; componentes
  não reconhecidos como palavra usam as letras do JSON. Pronúncias próprias
  cadastradas têm prioridade. Marcador fechado (`{id}`) anuncia um
  identificador; marcador aberto (`$VAR`, `~/VAR`) anuncia a estrutura que
  vem depois. `~/` anuncia “diretório pessoal”, inclusive em dotfiles:
  `~/.env` vira “diretório pessoal envi”.
- **Identificadores:** underscore é sempre separador, inclusive nas pontas e
  junto de letras acentuadas. Dois-pontos separam componentes; pontos entre
  membros são anunciados: `process.env.FOO` contém dois “ponto”.
  Opções `--dry-run` e `-br` não anunciam os hífens.
- **Hífens:** compostos normais, como `pré-processamento` e `foo-bar`,
  ficam intactos. Em tokens técnicos com dígitos, siglas maiúsculas ou outros
  separadores, o hífen separa componentes. Intervalos e negativos conservam
  suas regras numéricas.
- **Siglas minúsculas:** não existe lista embutida de siglas no código. Um token
  minúsculo curto ou sem vogal, sem forma de palavra na fonologia do pack, é
  lido letra a letra com `letters` e `digits`; entradas em `words` têm
  prioridade. Tokens com forma de palavra, como `run`, seguem a leitura
  normal.
- **Letras isoladas:** uma letra sozinha é lida pelo nome em `letters`.
  Consoantes soltas viram nomes — `K` é “cá”, `W` é “dáblio”, o `s` de `enp3s0`
  é “ésse”; vogais soltas continuam palavras funcionais, então “a letra E”
  permanece “E”. Leituras já configuradas em `words` nunca são soletradas de
  novo — a prioridade vale para letras também, inclusive maiúsculas. Após uma
  quantidade pura, a letra solitária é símbolo de unidade apenas quando a
  caixa exata é uma unidade do pacote (`1 h`, `5 b`, `12 m`, `5 x`) e `words`
  não cura a leitura (`5 b` com `words.b` curado segue palavra do
  dicionário): `m` é metro, um `M` solto não é unidade e é lido pelo nome
  (`5 M` → “cinco ême”). Versão (`v1.2 b`), relógio (`10:30 h`), década
  (`1990s b`), quantidade compacta com unidade (`32GB b`) e taxa (`2MB/s h`)
  não criam licença de unidade — o símbolo lê o nome da letra. `h` é unidade de
  duração no pacote (singular `hora`, plural `horas`): toda quantidade —
  alta (`25 h`, `500 h`), decimal (`1.5 h`), negativa (`-2 h`) ou faixa
  (`10-20 h`) — lê horas com concordância de gênero (`42 h` → “quarenta e
  duas horas”). Sequência de unidade seguida de quantidade nua é candidata
  a relógio (`10 h 30`): o reconhecedor compartilhado — a gramática do
  normalizador nativo, consultada em fragmentos da fonte antes da expansão —
  decide: relógio válido permanece intacto (`10 h 30`, `10h30`, `às
  14h30`); sequência de duração (`5 s 2 min`, `500 ms 2 s`, `2 min 5 s`)
  fala todas as unidades; relógio inválido (`50 h 30`, `10 h 90`) expande como
  duração. O limite é a sequência, não a fala inteira: sufixo natural não
  veta o relógio (`Reunião às 10 h 30 amanhã` lê 10:30, com o mesmo texto
  que a forma compacta `10h30`) e uma unidade encadeada mantém a duração
  (`10 h 30 min` fala “horas” e “minutos”). Uma sequência só de letras
  solitárias com pontuação de lista
  (`A, E, I, O, U`) é lida pelos nomes do pacote na decisão compartilhada
  `letterListReading`, com contexto entre tokens.
- **IPv4:** cada octeto é um número completo, com “ponto” entre octetos:
  `192.168.0.1` vira “cento e noventa e dois ponto cento e sessenta e oito ponto
  zero ponto um”. A validação limita octetos ao intervalo de zero a 255.
- **IPv4 com porta:** `100.127.226.127:3306` é um endpoint, não uma cadeia
  numérica: cada octeto mantém a leitura completa, separada por “ponto”, e a
  porta é anunciada com o rótulo do pack (`units.port`, “porta” em pt-BR).
  O mesmo vale para o host de uma URL com porta, como
  `https://example.com:8080/api`. Qualquer forma de porta com um a cinco
  dígitos é anunciada como porta, mesmo fora da faixa válida — o valor é a
  intenção de quem escreveu, nunca um número descartado.
- **IPv6 entre colchetes:** `[::1]:3306` e `[2001:db8::1]` perdem os
  colchetes e os dois-pontos; cada grupo recebe a mesma decisão de letra ou
  número de qualquer outro componente, e a porta colada é anunciada com o
  mesmo rótulo. Em uma URL, o host entre colchetes mantém esse tratamento.
- **Letras e números:** cada sequência numérica de um identificador segue para
  o normalizador como número completo, não para a soletração de dígitos.
  `x86_64` vira “chiz oitenta e seis sessenta e quatro”; `eth0`, “é tê agá zero”.
  As letras vêm de `letters`, no JSON.
- **Palavras:** `words` no JSON da língua é a única fonte de pronúncias próprias.
  A aproximação silábica do reconhecendor genérico — compilada da fonologia do
  pack — reconhece palavras pronunciáveis, mas não adiciona leituras nem
  exceções. Termos fora do JSON seguem as regras gerais do classificador.
  `eth`, por exemplo, não é palavra reconhecida e é soletrado quando está num
  identificador misto. Palavras minúsculas isoladas não ganham soletração
  indiscriminada.

## Pronúncias e números

`lang/pt-BR.json` contém:

- `words`: pronúncias por palavra/frase, sem distinção de caixa; as entradas
  mais específicas ganham de entradas parciais. Entradas idênticas preservam a
  grafia original.
- `letters` e `digits`: nomes dos caracteres. Soletração não injeta vírgulas.
- `units`: armazenamento, duração, velocidades, taxas, intervalos, versões e
  o rótulo de porta de endpoints de rede. `MB` e `Mb` mantêm sua diferença.
  Unidades rodam antes de soletrar siglas.
- `operators` e `symbols`: operações e símbolos literais são categorias
  separadas; `||` é operação e `|` é barra vertical. Sequências desconhecidas
  não são decompostas em operações inventadas.
- `currencies`: símbolos de moeda cujo sinal é falado antes deles, pela
  leitura compartilhada de operadores: o `-` só é falado antes de moeda — um
  hífen de composto nunca precede uma moeda — e o `+` também é falado antes
  de um símbolo de moeda puro (`+$ 10`). Sem a seção, nenhum sinal é falado
  antes de moeda; a leitura da moeda em si é do normalizador nativo.
- `currencyAliases`: grafias monetárias aceitas na entrada e convertidas para
  o símbolo que o normalizador nativo reconhece, somente quando seguidas de
  um valor. No pack pt-BR, `US$` vira `$`, permitindo que `US$ 5` seja lido
  como “cinco dólares”, sem alterar `US$` fora de um valor monetário.
- `nomenclature`: vocabulário usado pela detecção de caminhos, rotas e
  numerais — meses, pares como `e/ou`, palavras que anunciam rota, extensões
  de arquivo, extensões faladas, contextos de numeral romano e rótulos.
  Cada rótulo é um marcador legível: `${VAR}`, `$VAR`, `:VAR`, `{VAR}`,
  `[VAR]`, `@VAR/VAR` e `~/VAR`. Sequências de letras/números no marcador
  valem “qualquer identificador”, aceitando ponto inicial para dotfiles;
  o código monta a regex a partir do template, então adicionar um marcador
  ao JSON basta para funcionar, sem lista de palavras no código.
- `agreement`: vocabulário e regras de concordância de contagem — numerais na
  ordem de leitura, escalas, conectivos, modificadores de quantidade, a
  leitura de um, o zero, conversões de gênero, exceções de singular e as
  transformações morfológicas (regras ordenadas de sufixo, stripping da forma
  de palavra e sufixos femininos). O algoritmo genérico de `agreement.ts`
  executa esses dados; o código não guarda numerais, conectivos, sufixos nem
  exceções.
- `lexical`: política lexical da língua — vogais, letras candidatas,
  parâmetros de run (mínimos, sufixo plural, hex) e a fonologia silábica
  (onsets, consoantes, codas) compilada pelo reconhecendor genérico.
- `contextual`: leituras contextuais de dígitos — gatilho e grupos do número
  lido dígito a dígito (como o CEP). Sem a seção, o algoritmo não roda.
- `clocks`: leituras do relógio — substituições ordenadas aplicadas à leitura
  de meia-noite do normalizador — e os aliases de unidade das formas de
  relógio zero (hora, minuto, segundo), compilados genericamente; o formato
  dois-pontos é estrutural. Sem a seção, o relógio fica como o normalizador
  lê e nenhuma forma com alias é reconhecida.
- `respelling`: notação de re-spelling — caracteres e dígrafos que marcam uma
  leitura como fonética e precisam de proteção terminal.
- `abbreviations`: marcas de abreviação — uma chave de `words` terminada em
  qualquer marca aceita (como `.`) é abreviação; a guarda de fronteiras dos
  blocos lê os mesmos dados. Sem a seção, nenhuma chave é abreviação — o
  motor não guarda conjunto de marcas próprio.
- `decades`: notação de décadas — séculos, dígito terminal e sufixo; uma
  regra única compila esses dados e anos nessa forma anunciam década (o
  sufixo é silencioso). Sem a seção não há convenção de década: o sufixo lê
  estruturalmente (unidade de duração), sem marca de locale escondida.
- `numbers`: gramática numérica — separador e tamanho de agrupamento,
  separador decimal alvo e entradas aceitas; UMA política compartilhada por
  unidades, classificador e passe standalone. Sem a seção, a gramática
  estrutural neutra (sinal e dígitos) e nada é convertido.

O dicionário não possui seções de configuração de regras e o código não guarda
lista de palavras com pronúncia própria. SHA seguido de número, `CMake +`,
`.venv` e os rótulos estruturais vêm do JSON ou de regras globais no
classificador e nas unidades. Leituras de palavras vêm apenas de `words`.
Soletrações usam `letters` e `digits` do pacote, sem inventar fonética, e não
existe lista de exceções em JSON para selecionar siglas.

O WebAssembly em `tools/tts-normalize` continua responsável por escrever números,
datas, valores e horários por extenso. Seus patches e a recompilação estão no
README desse diretório; ele não lê nosso JSON. A camada TypeScript padroniza os
separadores pela gramática numérica de `numbers` — uma política única para
unidades, classificador e passe standalone —, preserva versões/IPs e concorda
substantivos de contagem pelo algoritmo genérico de `agreement.ts` — todos os
dados de concordância vieram de `agreement`. Leituras contextuais de dígitos
(gatilho e formato) vêm de `contextual`; numerais romanos só são convertidos
em contextos explícitos de `nomenclature`. Em `normalizeForSpeech`, as leituras de
`clocks` substituem a leitura de meia-noite gerada pelo normalizador (como
`00:00` -> “zero horas”), sem mudar a palavra de meia-noite escrita na prosa
nem recompilar o WebAssembly; sem a seção `clocks`, o relógio fica como o
normalizador lê. Segundos válidos continuam sendo anunciados. Os sinais de
quantidade também são lidos por extenso, sem segundo leitor: a leitura
compartilhada de operadores fala o `+` mesmo colado — ele é o sinal
matemático e o sinal de quantidade (`a+b` → "a mais bê", `2+3`, `C+1`,
`+R$ 10`), e o símbolo cru chegaria à voz como "plus" — e o `-` antes de
uma moeda de `currencies` (`-R$ 5` → "menos cinco reais"), onde um hífen de
composto nunca alcança; o `-` antes de dígito fica com a gramática numérica
(negativos e faixas). O sinal de uma quantidade assinada (`+1 teste`,
`+2 kB`) é adaptação da fronteira do normalizador em `normalizeForSpeech`: o
normalizador verbaliza o sinal do próprio número — lê "-1" como "menos um" —
mas mantém "+" cru, então a leitura de operador do pack é suprida nessa
fronteira. Sem as leituras de operador no pack nada é inventado.
A gramática de horários desse normalizador é também o reconhecedor
compartilhado de sequência de relógio: o passe de durações consulta o
normalizador em fragmentos da fonte (`10 h 30`) antes de decidir expandir —
relógio válido permanece intacto para o normalizador ler por extenso;
sequência de duração (`5 s 2 min`, `2 min 5 s`) fala todas as unidades;
relógio inválido (`50 h 30`) expande como duração. Nenhuma lista lexical nova
no código e nenhum detector sobre saída já normalizada.

Abreviações e leituras multiword já renderizadas ficam protegidas por marcadores
temporários durante a preparação: `post scriptum` não vira `póust scriptum` ao
reaplicar a função. Os marcadores não chegam ao sintetizador. A pontuação final
de uma frase com abreviação é conservada também quando lida em bloco isolado.

## Transcrições fonéticas em validação

As transcrições fornecidas pelo usuário para framework, backend e frontend
são preservadas, incluindo os ajustes posteriores feitos no JSON. Sete outros
termos têm transcrições verificadas
em verbetes publicados por Encyclopedia.com: build, worker, queue, cache,
normalize, private e device. O padrão é a notação de dicionário com `ā`, `ō`,
`ə` e os dígrafos maiúsculos, padronizada pela tabela do Google Tradutor
fornecida pelo usuário, sem conversão para IPA estrito. A escuta rejeitou `ī`
em private e device; essas entradas mantêm as alternativas atuais sem `ī`.

Os testes conferem que as transcrições revisadas usam apenas os símbolos
dessa notação (`ˈ`, `ˌ`, `ə`, vogais acentuadas, `ā`, `ō` e dígrafos maiúsculos),
sem aplicar o alfabeto inglês às letras, números e expansões em português.

```json
{
  "framework": "ˈfrāmˌwərk",
  "backend": "ˈbakˌend",
  "frontend": "ˌfrəntˈend",
  "build": "bild",
  "queue": "quíu",
  "cache": "kéch",
  "normalize": "ˈnôrməˌláiz",
  "private": "ˈpráivit",
  "device": "diˈváis"
}
```

O `example` cadastrado pelo usuário foi preservado. GitHub conserva sua leitura
anterior. Letras, siglas, português e demais termos não foram convertidos. O lote
está **pendente de validação auditiva**: a fonte confirma a notação, não como a
voz vai interpretá-la.

As leituras fonéticas já renderizadas ficam protegidas quando contêm símbolos,
dígrafos especiais ou mais de uma palavra. Isso impede que os dígrafos virem
camelCase ou soletração e conserva os sinais combinantes e a tonicidade.
`speech-pronunciation-review.test.mjs` verifica preservação exata, caixa,
crases, caminhos e estabilidade do texto completo. `google-respelling.test.mjs`
confere a notação usada nas transcrições revisadas. O roteiro curto está em
`tests/fixtures/pronunciation-review.md`; recarregue o serviço após a mudança e
escute esse lote antes de converter outros termos.

## Testes e streaming

`speech-tokens.test.mjs` confere tipos, exemplos escolhidos, invariantes de
idempotência, ausência de separadores/marcadores, equivalência entre prosa e
crase e preservação das palavras ao dividir a fala. O gerador determinístico
combina múltiplos tokens com contexto precedente (quantidade real versus
identificador terminado em dígito; quantidades altas, decimais, negativas e
faixas; antecessores numéricos não escalares — versão, relógio, década,
quantidade compacta com unidade, taxa), prefixos/sufixos repetidos, letras
isoladas, caixa, unidades, durações em sequência, caminhos, templates,
aspas/parênteses e pontuação final; nenhum subconjunto de contextos é
excluído — todas as combinações precisam satisfazer os invariantes. Cada
caso verifica idempotência, equivalência com pontuação externa em frase
natural, ausência de separador residual e preservação de conteúdo (cada
parte alfanumérica sobrevive na leitura em uma de suas formas legítimas —
não basta string vazia limpa): parte puramente numérica sobrevive como
número completo, nunca soletrada dígito a dígito, com a concordância
feminina quando o substantivo contado é feminino; parte de letra sobrevive
como ela mesma, minúscula, leitura curada, leitura de unidade quando o
pacote tem uma (`GB` → “gigabytes”) ou soletração. Símbolos de unidade e
multiplicador consumidos pelos mecanismos são isentos por dimensão, e um
teste próprio fixa a leitura falada exata de cada unidade isenta, inclusive
`h` em quantidades altas, decimais, negativas e faixas. A matriz do
contexto anterior × símbolo (`b`, `s`, `h`, `x`, `kg`) fixa que só quantidade
pura licencia unidade — versão, relógio, IPv4, década, quantidade compacta,
taxa, identificador terminado em dígito e localização de arquivo leem o nome
da letra — e um teste próprio fixa sequências de duração (`5 s 2 min`) x
relógios (`10 h 30`, `10h30min15sec`, horário com espaço e unidade final).
A semente é fixa (`0x513a`) e viaja com a entrada em toda mensagem de falha.
Também testa textos completos, não apenas exemplos pequenos.

`speech-curation.test.mjs` verifica a prioridade das leituras curadas com um
pacote sintético em memória (o `words` do JSON real nunca é editado): letra
curada é lida pelo dicionário, jamais soletrada, e o contexto de unidade não
atropela a curadoria — no classificador e no pipeline inteiro (após
quantidade, dentro de identificadores, isoladas e entre aspas; a leitura
curada é protegida enquanto o passe de unidades roda).
`lexical-structure.test.ts` confere que o helper word-level
e o pipeline decidem operadores, letras e a lista de letras com a mesma
precedência, e que os passes pós-classificação não invocam detector lexical
algum. `speech-sanitize`,
`source-classification`, `speech-rules`, `spelling-pipeline`,
`libra-clean`, `text-audit-regressions` e `portuguese-output` cobrem a migração e
conflitos entre regras. `speech-validation-story` mantém a cobertura do
dicionário pela história em `tests/fixtures/speech-validation-story.md`.

As fixtures históricas aprovadas em áudio **não foram regravadas nem
sobrescritas**. A mudança deliberada para caminhos inteiros é validada como
delta textual no teste; precisa de nova escuta para aprovação auditiva. Testes
de texto não aprovam qualidade de síntese nem uma transcrição automática prova
que a voz omitiu palavras.

`blocks.ts` só separa Markdown original em blocos estáveis; não normaliza fala.
As marcas que definem as abreviações que guardam fronteiras de frase vêm do
pack selecionado (`abbreviations.marks`, parâmetro `language` opcional); sem
idioma, aplica-se a seleção central padrão — o splitter não importa um JSON
concreto. `openReplyStream` prepara cada bloco uma vez e
`streamPreparedSpeech` não reaplica regras ao áudio. Os testes de blocos
conferem equivalência entre leitura inteira e fragmentada, inclusive pontuação
de títulos.

Depois de mudar o JSON ou o WebAssembly, recarregue o serviço: o pacote de
pronúncias e o normalizador ficam em memória.
