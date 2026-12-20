# Preparação de uma atualização

O OpenCode to Speech é mantido como projeto independente. A distribuição atual
usa o repositório `FerOliveira-dev/opencode-to-speech` no GitHub e o instalador
documentado nos READMEs. Este roteiro não publica nem modifica instalações.

## Checklist do checkout

- Confira a versão atual em `package.json` e `package-lock.json`.
- Preserve `LICENSE`, os créditos de origem e as atribuições de terceiros.
- Atualize os guias em português e inglês quando houver mudanças de uso.
- Execute:

```sh
npm install
npm run typecheck
npm test
node tests/smoke.mjs
npm run build:gui
npm run build:dist
git diff --check
```

O smoke padrão é offline e não exige pesos. Para testar também uma síntese real
com o Libra já instalado, execute `node tests/smoke.mjs --synthesize`.
Testes sintéticos não substituem a validação em hardware e no aplicativo.
Consulte [tests/README.md](tests/README.md).

## Artefatos e distribuição

Os dois artefatos de interface são versionados e precisam acompanhar as fontes:

- `gui/init.js`: entrada nativa, gerada por `npm run build:gui`.
- `dist/gui-experimental.cjs`: interface web experimental, gerada por
  `npm run build:dist`.

Revise o diff, incluindo os artefatos gerados, antes de fazer commit e enviar a
atualização. O instalador público acompanha `main`; alterações locais não chegam
aos usuários até serem publicadas no repositório.

O pacote está marcado como `"private": true`. Publicação no npm não faz parte do
fluxo atual. Não remova essa proteção apenas para seguir instruções antigas.

## Modelos, runtimes e licenças

O plugin não embute os pesos do Libra ou do Whisper. Os modelos são distribuídos
separadamente na release versionada indicada pelo instalador. Mudanças nesses
assets exigem atualização coerente de versões, tamanhos e checksums, além de
validação da instalação limpa e da reutilização de downloads.

Preserve as licenças de cada runtime e modelo; a licença MIT do plugin não cobre
automaticamente esses arquivos. Veja [PROJECT.md](PROJECT.md#licensing).
