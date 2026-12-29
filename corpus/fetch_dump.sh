#!/bin/bash
# Download the fr.wiktionary multistream dump + index (resumable) and verify the SHA-1 checksums.
set -euo pipefail
cd "$(dirname "$0")/../data/raw"
D=${1:-20261201}; B=https://dumps.wikimedia.org/frwiktionary/$D; UA="Mozilla/5.0 (compatible; corpus-research)"
for f in pages-articles-multistream-index.txt.bz2 pages-articles-multistream.xml.bz2; do
  curl -fsS --retry 5 -C - -A "$UA" -O "$B/frwiktionary-$D-$f"
done
curl -fsS -A "$UA" "$B/frwiktionary-$D-sha1sums.txt" | grep -E "pages-articles-multistream(-index.txt|.xml).bz2$" | sha1sum -c -
