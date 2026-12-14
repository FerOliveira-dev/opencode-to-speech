# Camada de fala

As regras foram separadas por tipo. Cada arquivo cuida de uma coisa só:

- `units.ts` — unidades, durações, velocidades, taxas e versões, antes da normalização de números.
- `operators.ts` — operadores de comparação e atribuição.
- `pronunciations.ts` — carrega o JSON da língua, monta as tabelas e cuida de camelCase e código inline.
- `spelling.ts` — aplica os nomes de letras e dígitos que vêm do JSON.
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

A chave é falada como palavra inteira, então `header` não casa dentro de `headers`. Por padrão a comparação ignora maiúsculas e minúsculas. A chave `exactCase` diz quais palavras de `words` só casam na grafia exata, como `CPU` e `Mac`. Palavras que aparecem em maiúsculas mas devem ser lidas como palavras, como `GET`, `OK` e `DE`, ficam em `words` com a forma falada em minúsculas; por isso só casam em maiúsculas e o módulo de siglas não as soletra.

As chaves `letters` e `digits` guardam o nome falado de cada letra e de cada dígito. Elas são usadas quando uma sigla desconhecida precisa ser soletrada.

A chave `units` reúne tudo o que a regra de unidades precisa: `storage` para tamanhos, `rates` para taxas já escritas como `Mbps`, `durations`, `speeds`, `rateTimes`, `rateLeft` e `rateCountable`. As palavras de ligação ficam em `per`, `version`, `point`, `range` e `multiplier`. Para acrescentar uma unidade, inclua o símbolo e as formas singular e plural; `Kb/s` não precisa de entrada própria porque a regra combina qualquer símbolo de `storage` com `/s`. Um símbolo sozinho também é falado: `Kb` vira `kilobit`, e `Kb/s` vira `kilobits por segundo`, inclusive dentro de código inline.

A chave `patterns` guarda exceções que precisam de contexto, como `.cpp`, `.venv`, `C++` e `SHA-` seguido de número. Cada item tem `source`, que é uma expressão regular, `spoken`, que é o texto falado, e `phase`, que pode ser `before` ou `after` a normalização de números. Só mexa aqui se a pronúncia depender do contexto.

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
