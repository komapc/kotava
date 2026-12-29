# Dictionary data

The MIT license in `LICENSE` covers the code. It does not cover these files, which are adapted from
[French Wiktionary](https://fr.wiktionary.org/wiki/Cat%C3%A9gorie:kotava) (© its contributors) and are available under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/):

- `site/public/data/dict.json`: Kotava lemmas, irregular forms and French glosses
- `site/public/data/en.json`: English glosses
- `data/en/`: the French glosses that were translated, and their English translations
- `data/fixes.tsv`: hand corrections

Changes made: entries were extracted from the dump of 2026-12-01, cleaned, shortened and partly corrected.
The English glosses were translated from the French ones by AI (Claude and DeepSeek).

The example "A cancelled bus" in `site/src/App.tsx` is a sentence quoted on French Wiktionary from a
[video](https://youtu.be/m9U4Ip7Lb5g) by Luce Vergneaux (*Jonvielera Den Veygadik*, 2020). It is not covered by the MIT license.

The sentence corpus used for evaluation (Wiktionary examples, Tatoeba) is not in this repository, because many examples
quote videos and books. The scripts in `corpus/` download and rebuild it.
