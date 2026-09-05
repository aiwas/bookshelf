# 蔵書スキャナ

スマホのカメラで本の裏表紙のバーコードを読み取り、蔵書を管理するウェブアプリ。

読み取った ISBN から書誌を引いて本棚に並べ、読了状態・評価・メモ・置き場所を
記録できる。バーコードが読めない本は ISBN を手で打つか、書名から探せる。

## できること

| | |
| --- | --- |
| 連続スキャン | カメラを向けたまま何冊でも読み取る。重複は自動で除く |
| 一括登録 | 読み取った本の書誌をまとめて引き、確認してから本棚に入れる |
| 手動入力 | ISBN-10 / ISBN-13 の手入力。チェックディジットをその場で判定 |
| 書名で探す | ISBN が手元に無い本を書名から探して選ぶ |
| 本棚 | 表紙で並べる。書名・著者・出版社・ISBN で絞り込み、状態で分類 |
| 書籍詳細 | 読了状態・5段階評価・メモ・置き場所を編集して保存 |

まだ無いもの。

- 蔵書の公開ページ（DB側のビューはあるが画面が無い）
- メールでのアカウント登録。いまはブラウザごとの匿名アカウントで、
  **30日使わないと蔵書ごと消える**
- 一括登録時のまとめて設定（場所・状態・タグ）

## 技術

- **Vite + SolidJS + TypeScript** — 画面
- **Tailwind CSS v4** — スタイル。素の CSS は書かない
- **barcode-detector** — Android ではネイティブの `BarcodeDetector`、
  iOS では zxing-wasm に自動で落ちる
- **Supabase** — Postgres（RLS）、匿名認証、Edge Function（Deno）、pg_cron
- **Vercel** — ホスティング
- 書誌は **openBD** と **国立国会図書館サーチ**、書影と書名検索は
  **楽天ブックス**（楽天ウェブサービス）

## 動かす

```bash
npm install
npm run dev        # 開発サーバ
npm test           # Vitest
npm run build      # 型チェック + 本番ビルド
```

Supabase への接続情報は `.env.local` に置く。リポジトリには含めていない。

```
VITE_SUPABASE_URL=...
VITE_SUPABASE_PUBLISHABLE_KEY=...
```

### 実機で試す

カメラ（`getUserMedia`）は **HTTPS か localhost でしか動かない**。
`npm run dev` を LAN 経由でスマホから開いても、カメラは起動しない。

- **Vercel に上げる**（推奨）: Vite プロジェクトとして自動で認識される
- **手元で HTTPS を立てる**: `@vitejs/plugin-basic-ssl` を入れると
  `npm run dev` が自己署名証明書で HTTPS になる。証明書の警告を1回踏む

## 日本の書籍のバーコード

裏表紙のバーコードは**上下2段**ある。上段が `978` / `979` で始まる ISBN、
下段が `192` で始まる日本図書コード（分類と価格）。カメラを向けるとほぼ確実に
下段も読めてしまうため、プレフィックスとチェックディジットの両方で絞っている。

読み取りの精度は実機で確かめた。合格条件は「Android と iPhone の両方で
10冊を1分以内・誤りゼロ」。

| 環境 | デコーダ | 結果 |
| --- | --- | --- |
| Android | ネイティブ `BarcodeDetector` | 10冊 / 47.6秒 / 10ms per frame・誤読なし |
| iPhone | zxing-wasm | 読み取り確認済み |

読み取った10件は全数を openBD に問い合わせ、実在する書籍と一致することを
確認している。

## 構成

```
src/*.tsx          画面。App.tsx が遷移をまとめて持つ
src/lib/           画面を知らない部品。カメラ・デコード・書誌・本棚
supabase/          マイグレーションと Edge Function
```

`src/lib` はブラウザと Edge Function の両方から使う。
Edge Function 側の `lib/` は `src/lib` へのシンボリックリンク。

設計の意図や実装上の決めごとは [CLAUDE.md](./CLAUDE.md) に書いてある。
画面遷移図は [.claude/screen-flow.md](./.claude/screen-flow.md)。

## ブランチ

`main` がリリース、`dev` が開発版。

## 設計資料

いずれも Artifact 側が原本。リポジトリには置いていない。

- [設計プラン](https://claude.ai/code/artifact/654e44ad-30c3-4d85-8438-3b25db900553) —
  技術選定と PHASE 0〜3 の計画
- [画面モックアップ](https://claude.ai/code/artifact/efb3f686-591c-4754-bf09-308877fcbbf6) —
  7画面

## ライセンス

MIT
