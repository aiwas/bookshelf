import json
X, Y2 = 470, 1044
canvas = {
  "artboards": [
    {"file": "Empty.dc.html",       "x": 0,     "y": 0,  "w": 390, "h": 844, "title": "空状態"},
    {"file": "Main.dc.html",        "x": X,     "y": 0,  "w": 390, "h": 844, "title": "連続スキャン"},
    {"file": "Review.dc.html",      "x": X*2,   "y": 0,  "w": 390, "h": 844, "title": "一括レビュー"},
    {"file": "ManualEntry.dc.html", "x": X*3,   "y": 0,  "w": 390, "h": 844, "title": "手入力"},
    {"file": "Shelf.dc.html",       "x": 0,     "y": Y2, "w": 390, "h": 844, "title": "本棚一覧"},
    {"file": "BookDetail.dc.html",  "x": X,     "y": Y2, "w": 390, "h": 844, "title": "書籍詳細"},
    {"file": "PublicShelf.dc.html", "x": X*2,   "y": Y2, "w": 390, "h": 844, "title": "公開ページ"},
  ],
  "annotations": [
    {"id": "flow-add", "x": 0, "y": -150, "w": 420,
     "text": "登録の導線\n空状態 → 連続スキャン → まとめてレビュー → 本棚へ。ISBNのない本は手入力に逃がす。"},
    {"id": "flow-read", "x": 0, "y": 894, "w": 420,
     "text": "閲覧と公開の導線\n公開ページに出るのは本の情報と購入リンクだけ。メモ・評価・置き場所は載せない。"},
    {"id": "tokens", "x": X*3, "y": Y2, "w": 390,
     "text": "Tailwind v4 での書き方\n\n余白  4px刻み（p-4 = 16px, gap-3 = 12px）\n角丸  rounded-lg 8px / rounded-xl 12px / rounded-full\n文字  text-xs 12 / text-sm 14 / text-base 16 / text-lg 18\n\naccent  oklch(0.52 0.09 165)  = #2e6f5e\n地色    #f7f8f7   面 #ffffff   罫 #e2e7e4\n文字    #1b2320 / #4a5551 / #7b8783\n\n本文は Zen Kaku Gothic New、ISBNなど数字は IBM Plex Mono。\nタップ領域は最小44px。"},
  ],
  "launch": {"view": "canvas"},
}
open("canvas.json", "w", encoding="utf-8").write(json.dumps(canvas, ensure_ascii=False, indent=2))
print("canvas.json written")
