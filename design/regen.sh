#!/usr/bin/env bash
# 画面モックアップ（bookshelf-screens.html）を再生成する。
#
# 生成物は 2.5MB あるがその大半は Claude Design のエディタ本体で、
# こちらが書いたのは *.dc.html と canvas.json（合計 63KB）だけ。
# 入力が同じなら出力はバイト単位で一致する。
#
# 注意: エディタ本体は Claude Code に同梱されたキャッシュにあり、
# パスに CLI のバージョンが含まれる。Claude Code を入れ直すと消える。
set -euo pipefail

cd "$(dirname "$0")"

SKILL=$(ls -d "$HOME"/.cache/claude/claude-*/bundled-skills/*/*/design 2>/dev/null | head -1 || true)
if [[ -z "${SKILL:-}" ]]; then
  echo "design スキルのペイロードが見つかりません。" >&2
  echo "Claude Code のセッションで /design を一度実行すると展開されます。" >&2
  exit 1
fi

node "$SKILL/seed-canvas.mjs" \
  --template "$SKILL/payload.template.html" \
  --out bookshelf-screens.html \
  --title "蔵書スキャナ 画面モックアップ" \
  --artboard Main.dc.html \
  --artboard Empty.dc.html \
  --artboard Review.dc.html \
  --artboard ManualEntry.dc.html \
  --artboard Shelf.dc.html \
  --artboard BookDetail.dc.html \
  --artboard PublicShelf.dc.html \
  --canvas canvas.json

node "$SKILL/seed-canvas.mjs" --check bookshelf-screens.html
