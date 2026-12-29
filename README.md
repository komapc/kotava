# Kotava reader

Read texts in [Kotava](https://en.wikipedia.org/wiki/Kotava), a constructed language, in French or English.
Live at **https://kotava.lipu.dev**.

- **Word by word:** lemma, grammatical form and meaning of every word.
- **Rough translation:** made by grammar rules, without AI.
- **Spelling and agreement check.**
- **Fluent (AI):** optional; sends the text and its word analysis to an LLM.

There is no custom translation model. Everything except "Fluent (AI)" is a dictionary (about 37,000 lemmas) plus rules,
and runs in your browser. It only translates *from* Kotava.

## Run it locally

You need Node.js 22.18 or later.

```sh
git clone https://github.com/komapc/kotava.git
cd kotava/site
npm ci
npm run dev
```

This gives you everything except the AI button. The dictionary is included, so there is nothing else to download.

### With the AI button

Create `site/.dev.vars` (ignored by git) with an [OpenRouter](https://openrouter.ai/) key:

```
OPENROUTER_API_KEY=your-key
```

Then, in `site/`:

```sh
npm run build
npx wrangler dev --port 4180
```

The model and the daily spending cap (`MODEL`, `DAILY_USD`) are in `site/wrangler.toml`.

To use a model on your own machine, add `API_URL` (the full address of an OpenAI-compatible `/v1/chat/completions`
endpoint) and `MODEL` to `.dev.vars`; `OPENROUTER_API_KEY` must still be set, to any value. The request also carries
some OpenRouter-specific fields, which your server has to ignore. No local model has been tested yet.

### Before you publish your own copy

- Remove the analytics script from `site/index.html`; it reports to kotava.lipu.dev.
- Change `name` and `routes` in `site/wrangler.toml`, and the address in the canonical link, `robots.txt` and `sitemap.xml`.

## How good is it?

chrF on 450 held-out sentences, Kotava to French (higher is better):

| Method | chrF |
|---|---|
| Rules only | 42.3 |
| DeepSeek V4.1 Flash, text only | 26.9 |
| DeepSeek V4.1 Flash with the word analysis (used on the site) | 53.1 |

The rules have been extended a little since then. English has been checked less thoroughly.

## Layout

| Path | Contents |
|---|---|
| `site/src/engine.ts` | Word analysis, checks and rough translation |
| `site/worker/` | Cloudflare Worker: serves the site and calls the LLM |
| `site/public/data/` | Dictionary used by the site |
| `corpus/` | Scripts that download the sources and build the dictionary and corpus |
| `eval/` | Quality measurements |
| `data/` | Hand corrections and English glosses |
| `docs/notes.ru.md` | Working notes, in Russian |

Run the tests with `npm test` in `site/`. The scripts in `eval/` need the corpus, which is not included.

Corrections from Kotava speakers are very welcome: please open an issue.

## License

Code: [MIT](LICENSE). Dictionary data: CC BY-SA 4.0, adapted from French Wiktionary; see [DATA-LICENSE.md](DATA-LICENSE.md).
