# Camada de fala

As regras foram separadas por tipo. Cada arquivo cuida de uma coisa só:

- `units.ts` — unidades, durações, velocidades, taxas e versões, antes da normalização de números.
- `operators.ts` — operadores de comparação e atribuição.
- `pronunciations.ts` — carrega o JSON da língua, monta as tabelas e cuida de camelCase e código inline.
- `spelling.ts` — aplica os nomes de letras e dígitos que vêm do JSON.
- `numbers.ts` — padroniza separadores numéricos sem soletrar números, versões ou endereços.
- `acronyms.ts` — quando uma palavra em maiúsculas é soletrada e quando é lida como palavra.
- `paths.ts` — caminhos, rotas, URLs e nomes de arquivo.
- `text.ts` — snake_case e limpeza de espaços.
- `index.ts` — junta tudo na ordem correta.

O `tts.ts` importa direto de `speech/index.ts`; não existe mais um arquivo intermediário de regras.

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

O texto não é convertido para minúsculas, nem dentro de código inline. Identificadores camelCase são separados em palavras sem mudar suas letras: `cleanForSpeech` vira `clean For Speech`. Termos cadastrados, como `iPhone`, continuam inteiros antes da aplicação da pronúncia. Dentro de código inline, um trecho feito só de letras isoladas é lido pelo nome de cada letra da chave `letters`: `A, E, I, O, U` vira `á, é, í, ó, ú`.

As chaves `letters` e `digits` guardam o nome falado de cada letra e de cada dígito e fornecem as leituras usadas pelo módulo de soletração. Não cadastre em `words` entradas como `PR: "pê érre"` ou `HTTP: "agá tê tê pê"`. O módulo de siglas soletra automaticamente apenas o que não se lê como palavra: tokens sem vogal, com dígito ou com até três caracteres, como `HTTP`, `CSS`, `E2E` e `ID`. Tokens em maiúsculas com vogal e mais de três letras, como `README`, `FAIL` e `DADOS`, são lidos como palavra e não são soletrados. O módulo também reconhece plurais com `s` minúsculo, como `IDs`, e combinações de letras e números, como `E2E`, `M1` e `Q5`. A soletração roda depois da extração de caminhos e da separação de camelCase, mas antes do normalizador, para preservar a informação de maiúsculas e de cada dígito. Sequências hexadecimais de seis ou mais caracteres continuam intactas.

Pronúncias próprias, como `GPU: "gêpêú"`, `JSON: "jêisôn"` e `WAV: "uêiv"`, continuam em `words` e têm prioridade. A comparação sem distinguir maiúsculas e minúsculas vale para esse dicionário; texto desconhecido em minúsculas não é tratado automaticamente como sigla. Por exemplo, `ID` é soletrado, mas `id` permanece como está. Isso evita soletrar palavras comuns do texto.

O nome da letra `E` na soletração usa o som aberto de `letters`: `é`. Isso vale dentro de siglas soletradas, como `E2E`, e dentro de código inline quando o trecho contém só letras isoladas. Em texto comum, o `E` isolado e a conjunção `e` não recebem essa substituição; a leitura contextual fica a cargo do TTS. Os nomes de outras letras, como `bê`, `cê` e `dê`, não são alterados.

A soletração separa os nomes das letras apenas com espaços, sem inserir vírgulas ou pausas artificiais, mesmo entre letras repetidas: `CSS` vira `cê ésse ésse`, e `HTTP` vira `agá tê tê pê`. Também não há pausa adicional antes da palavra seguinte: `CSS está pronto` vira `cê ésse ésse está pronto`. A pontuação original do texto é preservada.

Siglas ligadas por hífen, como `NSU-ID`, são soletradas dos dois lados, preservando o hífen no texto comum. Caminhos e nomes de arquivo continuam protegidos até a extração dos seus nomes. Caixa alta, por si só, não distingue uma sigla de uma palavra comum: a regra usa a presença de vogal e o tamanho do token, sem classificação linguística completa nem dicionário externo. Por isso siglas institucionais com vogal, como `IBGE`, são lidas como palavra; quem precisar da soletração pode cadastrar a pronúncia em `words`, como já ocorre com `INSS`, `MED` e `GMUD`.

A chave `units` reúne tudo o que a regra de unidades precisa: `storage` para tamanhos, `rates` para taxas já escritas como `Mbps`, `durations`, `speeds`, `rateTimes`, `rateLeft` e `rateCountable`. As palavras de ligação ficam em `per`, `version`, `point`, `range` e `multiplier`. Para acrescentar uma unidade, inclua o símbolo e as formas singular e plural; `Kb/s` não precisa de entrada própria porque a regra combina qualquer símbolo de `storage` com `/s`. Um símbolo sozinho também é falado: `Kb` vira `kilobit`, e `Kb/s` vira `kilobits por segundo`, inclusive dentro de código inline.

A expansão de unidades roda antes da separação de camelCase, da soletração de siglas e da normalização de números. Assim, `32 GB` vira `trinta e dois gigabytes`, e `32 kB` vira `trinta e dois kilobytes`, e não letras separadas ou soletradas. Unidades preservam a distinção de maiúsculas e minúsculas: `MB` é megabyte e `Mb` é megabit.

Quantidades aceitam sinal, agrupamento de milhares no padrão brasileiro (`1.000 GB`, `1.234,5 MB`) e decimais com vírgula ou ponto (`1,5 GB`, `1.5 GB`). Um ponto seguido por grupos completos de três dígitos é interpretado como agrupamento de milhares; `1.000 GB` usa o plural. Os separadores são padronizados antes de delegar a escrita dos números ao normalizador. Dentro de código inline, sinais numéricos e pontos internos de números não viram pausas.

Números isolados também recebem essa padronização: `1.5` vira `um vírgula cinco`. Versões, datas completas, endereços IPv4 válidos e números embutidos em identificadores ficam para suas regras específicas. Intervalos numéricos com hífen, meia-risca ou travessão (`10-20 GB`, `10–20 GB`) usam `range`, inclusive dentro de código inline. Um sinal negativo isolado não é um intervalo.

Frases cadastradas são reconhecidas antes dos separadores de código inline: `APPLE_SILICON` mantém a pronúncia de `APPLE SILICON`, independentemente da capitalização. Sublinhados que não pertencem a frases cadastradas continuam separadores. Taxas seguidas de um sufixo de identificador (`km/h_abc`) preservam a taxa e o sufixo; caminhos completos, como `src/km/h_abc`, continuam seguindo a regra de caminhos.

Taxas com quantidade combinam os símbolos de `storage` com qualquer denominador de `rateTimes`, como `1 GB/min` e `2 MB/h`. Listas de taxas separadas por vírgula ou ponto e vírgula são reconhecidas antes da extração de caminhos; `2 MB/s,3 GB/s` mantém as duas taxas. Vírgulas decimais e pontuação dentro de URLs não são divididas por essa regra.

A chave `patterns` guarda exceções que precisam de contexto, como `.cpp`, `.venv`, `C++` e `SHA-` seguido de número. Cada item tem `source`, que é uma expressão regular, `spoken`, que é o texto falado, e `phase`, que pode ser `before` ou `after` a normalização de números. Só mexa aqui se a pronúncia depender do contexto.

Para soletrar um padrão, use `spelling` no lugar de `spoken`: `.cpp` usa `"spelling": "CPP"` e passa pelo mesmo módulo das siglas, sem inserir pausas artificiais. Qualquer padrão com `spelling` é reconhecido antes de perder pontuação, separar camelCase ou normalizar números, tanto em texto comum quanto entre crases. Essa proteção é automática: não exige `inline: true` e independe de `phase`. Para padrões com `spoken`, como `SHA-` seguido de número, `inline: true` continua reconhecendo o padrão antes dos separadores entre crases.

O campo `spelling` recebe os caracteres originais, como `CPP`, e não seus nomes já escritos, como `cê pê pê`. Na extração de caminhos, a regra atua sobre os segmentos que serão falados, ainda com sua pontuação original. Uma extensão marcada para soletração tem prioridade sobre a omissão de extensões; diretórios descartados, domínio, consulta e fragmento de URLs continuam silenciosos. O mecanismo vale para qualquer padrão cadastrado, não só extensões. Não há exceção para a palavra isolada `cpp`: texto desconhecido em minúsculas continua sem soletração automática.

Em rotas, todos os segmentos serão falados, então os padrões são reconhecidos no caminho inteiro antes da divisão pelas barras. Um padrão como `tag/id` pode ser soletrado em `rota /api/tag/id`. Em arquivos, diretórios e URLs, só o último segmento é retido; um padrão que inclua trechos descartados não se aplica. Assim, cadastrar `tag/id` não faz o diretório `tag` voltar à fala em `pasta/tag/id.js`.

Datas completas com barras e ano de quatro dígitos, como `10/12/2026`, também são preservadas entre crases para o normalizador fazer a leitura contextual da data. Barras de outros identificadores continuam seguindo as regras de caminhos e separadores.

Palavras técnicas como `risc` e `powerpc` ficam em `words` como qualquer outra.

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

Como a chave termina em ponto ou ordinal, ela é reconhecida antes dos separadores virarem pausa, então funciona no texto normal e também dentro de código inline.

## Outra língua

Crie `lang/<língua>.json` com a mesma estrutura e registre o arquivo em `PACKS`, dentro de `pronunciations.ts`. Hoje a camada manual só roda para português explícito; habilitar outra língua também exige liberar essa língua no fluxo de fala.

Depois de editar o JSON, reinicie o serviço ou o aplicativo para o plugin recarregar o arquivo.
