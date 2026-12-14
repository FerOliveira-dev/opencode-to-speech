import assert from "node:assert/strict"
import { test } from "node:test"
import { build } from "esbuild"

const bundled = await build({ entryPoints: ["src/tts.ts"], bundle: true, platform: "node", format: "esm", write: false })
const { cleanForSpeech, normalizeForSpeech, stripMarkdown, splitForSpeech } = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString("base64")}`
)

test("tables are layout, never speech, with or without outer pipes", () => {
  const piped = "Resumo:\n\n| Arquivo | Status |\n|---|---|\n| src/a.ts | ok |\n| src/b.ts | falhou |\n\nFim."
  const bare = "Resumo:\n\nArquivo | Status\n--- | ---\na.ts | ok\nb.ts | falhou\n\nFim."
  for (const input of [piped, bare]) {
    assert.equal(cleanForSpeech(input), "Resumo.\n\nFim.")
    assert.deepEqual(splitForSpeech(input), ["Resumo.", "Fim."])
  }
})

test("fenced code blocks are layout, never speech", () => {
  assert.equal(cleanForSpeech("Antes.\n\n```js\nconsole.log(1)\n```\n\nDepois."), "Antes.\n\nDepois.")
  assert.deepEqual(splitForSpeech("Antes.\n\n```js\nconsole.log(1)\n```\n\nDepois."), ["Antes.", "Depois."])
})

test("Markdown structure becomes Portuguese prose, not English labels", () => {
  assert.equal(stripMarkdown("## Título\n\n**Negrito** e *itálico*."), "Título\n\nNegrito e itálico.")
  assert.equal(cleanForSpeech("## Título\n\n**Negrito** e *itálico*."), "Título.\n\nNegrito e itálico.")
  assert.equal(cleanForSpeech("Veja [docs](https://example.com)."), "Veja docs.")
  assert.equal(cleanForSpeech("1. Build\n2. Test"), "bíld.\n\nTest")
  for (const output of [
    cleanForSpeech("## Título\n\n**Negrito** e *itálico*."),
    cleanForSpeech("1. Build\n2. Test"),
    cleanForSpeech("![diagrama](img.png) e texto."),
  ]) {
    assert.doesNotMatch(output, /\b(?:One|Two|Image|divided by|code block)\b/)
  }
})

test("tts-normalize writes dates, money and numbers in pt-BR", () => {
  assert.equal(
    cleanForSpeech("Em 10/12/2026: R$ 1.234,56."),
    "Em dez de dezembro de dois mil e vinte e seis: mil duzentos e trinta e quatro reais e cinquenta e seis centavos.",
  )
  assert.equal(
    cleanForSpeech("Paguei R$ 15,50 às 10h30. Deploy em 3 minutos."),
    "Paguei quinze reais e cinquenta centavos às dez horas e trinta. diplói em três minutos.",
  )
  assert.equal(cleanForSpeech("O valor é 100% e o ID é 42."), "O valor é cem por cento e o i dê é quarenta e dois.")
})

test("paths are spoken as words, English terms keep their hint", () => {
  assert.equal(
    cleanForSpeech("Arquivos `src/tts.ts`, `src/pocket.ts` e `src/voice.ts` revisados."),
    "Arquivos tts, pocket e voice revisados.",
  )
  assert.equal(cleanForSpeech("Salvei em ~/Downloads/sample.wav. Pode ouvir."), "Salvei em sample. Pode ouvir.")
  assert.equal(cleanForSpeech("Está na branch fix/manual-sync, sem deploy."), "Está na bréntch fix manual sínc, sem diplói.")
  assert.equal(cleanForSpeech("O arquivo tests/speech-rules.test.mjs foi alterado."), "O arquivo speech rules test foi alterado.")
  assert.equal(cleanForSpeech("Veja [docs](https://example.com/docs) e pronto."), "Veja docs e pronto.")
  assert.equal(cleanForSpeech("Use src/components na explicação."), "Use components na explicação.")
  assert.equal(cleanForSpeech("a<=2 e a>=1. a!=b."), "a menor ou igual a 2 e a maior ou igual a 1. a diferente de b.")
  assert.equal(cleanForSpeech("Ok ✅ feito 🚀 agá_emoji."), "Ok ✅ feito 🚀 agá_emoji.")
})

test("dotfiles are spoken by name only, directories and the leading dot are silent", () => {
  assert.equal(cleanForSpeech("/var/www/html/.htaccess"), "agá tê áquices")
  assert.equal(cleanForSpeech("o /var/www/html/.htaccess novo"), "o agá tê áquices novo")
  assert.equal(cleanForSpeech("o `/var/www/html/.htaccess` novo"), "o agá tê áquices novo")
  assert.equal(cleanForSpeech("o .gitignore novo"), "o guiti ignór novo")
  assert.equal(cleanForSpeech("o `.env` novo"), "o env novo")
})

test("directories keep only the last segment, files keep only the name", () => {
  assert.equal(cleanForSpeech("/var/www/html"), "agá tê ême éle")
  assert.equal(cleanForSpeech("/usr/local/bin/node"), "nôde")
  assert.equal(cleanForSpeech("/home/fernando/Projetos/opencode-plugin-voice"), "opencode plâguin voice")
  assert.equal(cleanForSpeech("/var/www/html/index.html"), "index")
  assert.equal(cleanForSpeech("src/userProfile.tsx"), "user profile")
  assert.equal(cleanForSpeech("~/.config/opencode/opencode.json"), "opencode")
})

test("routes read every segment, parameters included", () => {
  assert.equal(cleanForSpeech("/api/users/:id"), "api users i dê")
  assert.equal(cleanForSpeech("/api/users/{userId}"), "api users user i dê")
  assert.equal(cleanForSpeech("/api/users/[id]"), "api users i dê")
  assert.equal(cleanForSpeech("GET /v1/users/{userId}"), "GET versão um users user i dê")
  assert.equal(cleanForSpeech("users/:id"), "users i dê")
  assert.equal(cleanForSpeech("/api/users.json"), "users")
})

test("www inside a spoken segment is spelled out", () => {
  assert.equal(cleanForSpeech("/var/www"), "dáblio dáblio dáblio")
  assert.equal(cleanForSpeech("GET /www/dashboard"), "GET dáblio dáblio dáblio dashboard")
})

test("URLs keep the last path segment; host, query and fragment are silent", () => {
  assert.equal(cleanForSpeech("https://example.com/docs"), "docs")
  assert.equal(cleanForSpeech("https://example.com/docs/index.html?x=1#top"), "index")
  assert.equal(cleanForSpeech("www.example.com/docs"), "docs")
  assert.equal(cleanForSpeech("https://example.com"), "")
})

test("dates, versions, fractions, rates and slash words are never paths", () => {
  assert.equal(cleanForSpeech("10/12/2026"), "dez de dezembro de dois mil e vinte e seis")
  assert.equal(cleanForSpeech("v1.2.3"), "versão um ponto dois ponto três")
  assert.equal(cleanForSpeech("3/4"), "três quartos")
  assert.equal(cleanForSpeech("100 km/h"), "cem quilômetros por hora")
  assert.equal(cleanForSpeech("MB/s"), "megabytes por segundo")
  assert.equal(cleanForSpeech("dia/mês"), "dia mês")
  assert.equal(cleanForSpeech("dez/2026"), "dez dois mil e vinte e seis")
  assert.equal(cleanForSpeech("e/ou"), "e ou")
  assert.equal(cleanForSpeech("and/or"), "and or")
})

test("splitForSpeech keeps paragraphs separate and drops table/code", () => {
  assert.deepEqual(
    splitForSpeech("Primeiro parágrafo com uma frase.\n\nSegundo parágrafo com outra frase."),
    ["Primeiro parágrafo com uma frase.", "Segundo parágrafo com outra frase."],
  )
})

test("line breaks become full stops without duplicating punctuation", () => {
  assert.equal(cleanForSpeech("Primeira linha\nsegunda linha."), "Primeira linha.\nsegunda linha.")
  assert.equal(cleanForSpeech("Primeira frase.\nSegunda frase."), "Primeira frase.\nSegunda frase.")
  assert.equal(cleanForSpeech("Primeira linha,\nsegunda linha."), "Primeira linha.\nsegunda linha.")
  assert.equal(cleanForSpeech("Primeira linha;\nsegunda linha."), "Primeira linha.\nsegunda linha.")
  assert.equal(cleanForSpeech("Resumo:\nFim."), "Resumo.\nFim.")
  assert.equal(cleanForSpeech("Primeira linha\n\nsegunda linha."), "Primeira linha.\n\nsegunda linha.")
  assert.deepEqual(splitForSpeech("Primeira linha\nsegunda linha."), ["Primeira linha.", "segunda linha."])
})

test("inline file names follow the path rule, extensions are never spoken", () => {
  assert.equal(cleanForSpeech("o `speech-rules.ts` novo"), "o speech rules novo")
  assert.equal(cleanForSpeech("o `tts.ts` novo"), "o tts novo")
  assert.equal(cleanForSpeech("o `src/tts.ts` final"), "o tts final")
})

test("file locations speak the name, then the line and column", () => {
  assert.equal(cleanForSpeech("tests/libra-clean.test.mjs:165"), "libra clean test, cento e sessenta e cinco")
  assert.equal(cleanForSpeech("`tests/libra-clean.test.mjs:165`"), "libra clean test, cento e sessenta e cinco")
  assert.equal(cleanForSpeech("src/tts.ts:42"), "tts, quarenta e dois")
  assert.equal(cleanForSpeech("`src/tts.ts:42:7`"), "tts, quarenta e dois, sete")
})

test("inline code is read as words, lowercase, with separators as pauses", () => {
  assert.equal(cleanForSpeech("`~/.env`"), "env")
  assert.equal(cleanForSpeech("o `a-b_c.d` final"), "o a, b, c, d final")
  assert.equal(cleanForSpeech("`9a29792 extra`"), cleanForSpeech("9a29792 extra"))
})

test("units and versions inside inline code keep their spoken form", () => {
  assert.equal(cleanForSpeech("A taxa é `Kb/s`."), "A taxa é kilobits por segundo.")
  assert.equal(cleanForSpeech("`Kb`"), "kilobit")
  assert.equal(cleanForSpeech("`64 Kb/s`"), "sessenta e quatro kilobits por segundo")
  assert.equal(cleanForSpeech("`100 Mbps` e `v2.1`"), "cem megabits por segundo e versão dois ponto um")
  assert.equal(cleanForSpeech("`Mbps`"), "megabits por segundo")
})

test("hyphenated accented words in plain text are not touched by camel splitting", () => {
  assert.equal(cleanForSpeech("o pré-processamento é bom"), "o pré-processamento é bom")
  assert.equal(cleanForSpeech("pré-processamento de dados"), "pré-processamento de dados")
  assert.equal(cleanForSpeech("o pré-aquecimento funciona"), "o pré-aquecimento funciona")
  assert.equal(cleanForSpeech("o auto-atendimento abriu"), "o auto-atendimento abriu")
  assert.equal(cleanForSpeech("o anti-vírus atualizou"), "o anti-vírus atualizou")
})

test("camelCase identifiers are spoken as words, inline and in plain text", () => {
  assert.equal(cleanForSpeech("o `cleanForSpeech` novo"), "o clean for speech novo")
  assert.equal(cleanForSpeech("o cleanForSpeech novo"), "o clean for speech novo")
  assert.equal(cleanForSpeech("o `applySpeechRules` novo"), "o apply speech rules novo")
  assert.equal(cleanForSpeech("o `getCPU` novo"), "o get cêpêu novo")
  assert.equal(cleanForSpeech("o getCPU novo"), "o get cêpêu novo")
  assert.equal(cleanForSpeech("o `parse2JSON` novo"), "o parse2 jêisôn novo")
  assert.equal(cleanForSpeech("o `iPhone` novo"), "o aifôun novo")
  assert.equal(cleanForSpeech("o `MacBook` novo"), "o méqui búqui novo")
})

test("lowercased inline code still matches the exact-case pronunciations from the list", () => {
  assert.equal(cleanForSpeech("O `CPU` responde."), "O cêpêu responde.")
  assert.equal(cleanForSpeech("o `id` é 42."), "o i dê é quarenta e dois.")
  assert.equal(cleanForSpeech("a `mac` está ok"), "a méqui está ok")
  assert.equal(cleanForSpeech("o `PR` foi aberto"), "o pê érre foi aberto")
  assert.equal(cleanForSpeech("o `gpu` é bom"), "o gêpêu é bom")
  assert.equal(cleanForSpeech("a `ong` local"), "a ôngui local")
  assert.equal(cleanForSpeech("o `e2e` passou"), "o é dois é passou")
  assert.equal(cleanForSpeech("o `wav` toca"), "o uêiv toca")
  assert.equal(cleanForSpeech("o `CPU-ID` final"), "o cêpêu, i dê final")
})

test("a whole hexadecimal inline code span is a commit hash and is dropped", () => {
  assert.equal(cleanForSpeech("Integrado e publicado, no commit `9a29792`."), "Integrado e publicado, no co mit.")
  assert.equal(cleanForSpeech("Publicado: `9A29792`."), "Publicado.")
  assert.equal(cleanForSpeech("`1234567`"), "")
  assert.equal(cleanForSpeech("`abcdefa`"), "")
  assert.equal(cleanForSpeech("``9a29792``"), "")
  for (const length of [40, 64]) {
    const hash = "0".repeat(length)
    assert.equal(cleanForSpeech(`\`${hash}\``), "")
  }
  assert.deepEqual(splitForSpeech("Publicado: `9a29792`."), ["Publicado."])
})

test("plain hashes are unchanged and non-hash inline code is lowercased before speech", () => {
  assert.equal(stripMarkdown("Publicado: `9a29792`."), "Publicado: .")
  for (const text of ["9a29792", "1234567", "abcdefa"]) {
    assert.equal(cleanForSpeech(text), normalizeForSpeech(text))
  }
  for (const text of ["g123456", "9a29792 extra", "abc12", "hello world"]) {
    assert.equal(cleanForSpeech(`\`${text}\``), cleanForSpeech(text.toLowerCase()))
  }
  assert.equal(cleanForSpeech("'9a29792'"), cleanForSpeech(stripMarkdown("'9a29792'")))
  assert.equal(cleanForSpeech("\\`9a29792\\`"), "`9a29792`")
  assert.equal(cleanForSpeech("`9a29792`", "en-US"), "")
  assert.equal(cleanForSpeech("**Publicado: `9a29792`.**"), "Publicado.")
})

test("technical terms use their curated spoken forms after normalization", () => {
  assert.equal(cleanForSpeech("Node e Node.js."), "nôde e nôde.")
  assert.equal(cleanForSpeech("GitHub"), "guitirrâbe")
  assert.equal(cleanForSpeech("git e Git."), "guiti e guiti.")
  assert.equal(cleanForSpeech("Git e GitHub."), "guiti e guitirrâbe.")
  assert.equal(cleanForSpeech("Hugging Face"), "râguim feice")
  assert.equal(cleanForSpeech("Python"), "páitom")
  assert.equal(cleanForSpeech("PyTorch"), "paitórti")
  assert.equal(cleanForSpeech("model"), "mó dêl")
  assert.equal(cleanForSpeech("venv, whisper.cpp ou llama.cpp."), "venvi, whisper cê pê pê ou llama cê pê pê.")
  assert.equal(cleanForSpeech("arquivo.cpp"), "arquivo cê pê pê")
  assert.equal(cleanForSpeech("cpp e C++."), "cê pê pê e cê mais mais.")
  assert.equal(cleanForSpeech("tokenizer"), "toquenáizer")
  assert.equal(cleanForSpeech("toolkit"), "tôlquite")
  assert.equal(cleanForSpeech("typecheck e Typecheck."), "táipe tchék e táipe tchék.")
  assert.equal(cleanForSpeech("setup e Setup."), "sé tâp e sé tâp.")
  assert.equal(cleanForSpeech("commit e Commit."), "co mit e co mit.")
  assert.equal(cleanForSpeech("SHA e sha."), "chá e chá.")
  assert.equal(cleanForSpeech("SHA-256"), "chá duzentos e cinquenta e seis")
  assert.equal(cleanForSpeech("`SHA-256`"), "chá, duzentos e cinquenta e seis")
  assert.equal(cleanForSpeech("sha-512"), "chá quinhentos e doze")
  assert.equal(
    cleanForSpeech("Node.js com .venv, PyTorch, model, codec, tokenizer e CMake + C++ compiler."),
    "nôde com venvi, paitórti, mó dêl, códec, toquenáizer e cê mêique mais cê mais mais compiler.",
  )
  assert.equal(cleanForSpeech("PyTorch/MLX."), "paitórti ême éle chiz.")
})

test("abbreviations are spoken as words, inline and in plain text", () => {
  assert.equal(cleanForSpeech("ex. de uso"), "exemplo de uso")
  assert.equal(cleanForSpeech("Obs.: veja o ex. 2"), "observação: veja o exemplo dois")
  assert.equal(cleanForSpeech("p.ex. isso"), "por exemplo isso")
  assert.equal(cleanForSpeech("aprox. 10 itens"), "aproximadamente dez itens")
  assert.equal(cleanForSpeech("pág. 3 e págs. 10–12"), "página três e páginas dez a doze")
  assert.equal(cleanForSpeech("Dr. Silva e Dra. Ana"), "doutor Silva e doutora Ana")
  assert.equal(cleanForSpeech("nº 5"), "número cinco")
  assert.equal(cleanForSpeech("fig. 2 e tab. 1"), "figura dois e tabela um")
  assert.equal(cleanForSpeech("qtd. 10 e vlr. 20"), "quantidade dez e valor vinte")
  assert.equal(cleanForSpeech("`ex.`"), "exemplo")
  assert.equal(cleanForSpeech("`obs.`"), "observação")
  assert.equal(cleanForSpeech("`p.ex.`"), "por exemplo")
  assert.equal(cleanForSpeech("`etc.`"), "etcétera")
  assert.equal(cleanForSpeech("`Av.`"), "avenida")
})

test("published setup reply drops the commit hash without changing existing pronunciations", () => {
  const text = "**Integrado e publicado**, no commit `9a29792`.\n\nAgora o setup baixa o Whisper pronto, verifica o SHA-256 e testa a GPU antes de ativá-lo. **Não compila nem exige CUDA Toolkit.** Também mostra porcentagem, tamanho e velocidade dos downloads."
  assert.equal(
    cleanForSpeech(text),
    "Integrado e publicado, no co mit.\n\nAgora o sé tâp baixa o Whisper pronto, verifica o chá duzentos e cinquenta e seis e testa a gêpêu antes de ativá-lo. Não compila nem exige CUDA tôlquite. Também mostra porcentagem, tamanho e velocidade dos downloads.",
  )
  const chunks = splitForSpeech(text)
  for (const chunk of chunks) assert.equal(cleanForSpeech(chunk), chunk)
})

test("Portuguese corrections require an explicitly Portuguese language", () => {
  const text = "Node e Node.js, setup, commit, SHA-256 e o hash `9a29792`."
  const expected = "nôde e nôde, sé tâp, co mit, chá duzentos e cinquenta e seis e o hash."
  for (const language of ["pt", "pt-BR", "pt-PT", "PT", "PT-br", "pt_BR", " pt "]) {
    assert.equal(cleanForSpeech(text, language), expected, language)
    assert.deepEqual(splitForSpeech(text, 320, language), [expected], language)
  }
})

test("Apple nomenclature reaches the speech pipeline without undefined", () => {
  assert.equal(cleanForSpeech("Rosetta 2 no M1"), "rozêta dois no éme um")
  assert.equal(cleanForSpeech("O MacBook usa Apple Silicon, macOS e SwiftUI."), "O méqui búqui usa épou sílicom, méqui ôés e suífti iu ái.")
  assert.equal(cleanForSpeech("A IA respondeu."), "A i á respondeu.")
  assert.doesNotMatch(cleanForSpeech("IA, ID e iOS"), /undefined/)
})

test("other languages never receive manual Portuguese pronunciation or preprocessing", () => {
  const samples = [
    "Node Node.js setup commit typecheck git GitHub Python PyTorch Hugging Face model tokenizer toolkit CUDA C++ venv cpp",
    "SHA-256 ARM64 AArch64 RISC-V x86_64 `9a29792`",
    "`1234567` and `abcdefa`",
    "3 GB, 2 min, v1.2.3, src/tts.ts, a!=b, CPU GPU MLX",
  ]
  for (const language of ["en", "en-US", "de", "fr", "es", "it", "ru", "ja", "ko", "zh", "hi", "pa", "ar", "id", "bn", "ur", "auto", "", "AUTO"]) {
    for (const text of samples) {
      const expected = normalizeForSpeech(stripMarkdown(text), language).trim()
      assert.equal(cleanForSpeech(text, language), expected, `${language}: ${text}`)
      assert.deepEqual(splitForSpeech(text, 1000, language), [expected], `${language}: plan ${text}`)
    }
  }
})

test("auto preserves numbers and identifiers for language detection without Portuguese fallback", () => {
  const text = "**Node.js** and 256 and 3 GB."
  const expected = "Node.js and 256 and 3 GB."
  for (const language of ["auto", "", "AUTO"]) {
    assert.equal(cleanForSpeech(text, language), expected)
    assert.equal(normalizeForSpeech("Node.js SHA-256 ARM64 256", language), "Node.js SHA-256 ARM64 256")
  }
  assert.equal(cleanForSpeech("Before.\n\n```sh\necho hello\n```\n\nAfter.", "auto"), "Before.\n\nAfter.")
})
