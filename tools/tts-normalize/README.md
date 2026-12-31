# tts-normalize (WebAssembly)

Vendored from `tts-normalize-wasm-0.1.6.tar.gz`, published by
[paradoxe35/pocket-tts-server](https://github.com/paradoxe35/pocket-tts-server/releases/tag/v0.1.6).

- Upstream: https://github.com/paradoxe35/pocket-tts-server/tree/main/crates/tts-normalize
- Version: 0.1.6
- License: MIT (see `LICENSE`)
- Files: `tts_normalize.js`, `tts_normalize.d.ts`, `tts_normalize.wasm`, `VERSION`

## Local modifications

The WASM is rebuilt from upstream v0.1.6, commit
`8bd39f25a505e43b37ad79c6ee4ce5dbe1f40922`, with three patches:

- `preserve-case.patch` removes the `case::restore` pass before scanning. Unchanged words keep
their original case; number, date, time, money and abbreviation expansion remains
enabled. No JavaScript case-restoration layer is needed.
- `portuguese-time.patch` adds optional seconds to clock parsing and explicit
Portuguese units: `10h30` and `10:30` become `dez horas e trinta minutos`;
`10:50:15` becomes `dez horas, cinquenta minutos e quinze segundos`.
Zero minute/second components are omitted, `00:00` is `meia-noite`, and singular
and plural units agree with their values. Invalid clock values are not expanded.
Other languages retain their existing time formatting and do not opt into seconds.
The plugin's Portuguese adapter overrides the generated midnight label with
`zero horas` when preparing explicit clock source. The vendored WASM itself
retains `meia-noite`; prose that already says `meia-noite` is not rewritten.
- `clock-suffixes.patch` accepts Portuguese clock notation with explicit suffixes:
`10h30min`, `10h30min15s` and `10h30min15sec`. These use the same formatting as
`10:30` and `10:30:15`. Minutes have two digits; suffixed seconds may have one or
two digits. Other languages do not opt into these suffixes. Standalone durations
and the plugin's duration-unit dictionary are unchanged.

The upstream version in `VERSION` is unchanged; the patches identify the local modifications.

To rebuild, install Rust with the `wasm32-unknown-unknown` target, then run:

```sh
bash tools/tts-normalize/build.sh
```

The script downloads the pinned source, applies the patches, builds using the
upstream lockfile and WASM profile, and replaces only `tts_normalize.wasm`.
It retains the temporary source directory for inspection. The checked-in binary
was compiled with Rust 1.100.1, without the optional `wasm-opt` step.

`tts-normalize` rewrites numbers, dates, times, money and abbreviations as words in the
selected explicit language. The plugin maps Portuguese locales to `pt-BR`; the manual
TypeScript speech layer runs only for explicitly Portuguese locales. An empty or
`auto` locale bypasses WASM normalization. The normalizer does not process Markdown
or read the plugin's pronunciation JSON. Reload the running plugin after replacing
the WASM: the module's normalizer instance is initialized once and stays in memory.

Third-party data in the normalizer: the `short_words` lists in the seven Kyutai languages,
including Portuguese, were selected from Tatoeba sentence frequencies (CC BY 2.0 FR,
© Tatoeba contributors). The Rust crate also inherits the licences of its dependencies;
see the upstream repository and its `THIRD_PARTY.md`.
