# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

スマホのカメラで本の裏表紙のバーコードを読み取り、蔵書を管理するウェブアプリ。
Vite + SolidJS + TypeScript、データは Supabase。ホスティングは Vercel。

## コマンド

```bash
npm run dev                          # 開発サーバ
npm test                             # Vitest（1回）
npm test -- src/lib/isbn.test.ts     # ファイルを絞って実行
npm test -- -t '空白とハイフンを落とす'  # テスト名で絞って実行
npm run build                        # tsc -b + vite build（型チェック込み）
npx tsc -b                           # 型チェックだけ
```

Edge Function は Deno なので、npm のテストとは別に確認する。

```bash
cd supabase/functions/<name> && deno check index.ts
npx supabase functions deploy <name>                  # JWT 検証あり
npx supabase functions deploy <name> --no-verify-jwt  # 検証なし
```

## ブランチ

`main` がリリース、`dev` が開発版。修正は dev から作業ブランチを切り、
コミットを積み、**マージしてよいかを確認してから** dev に入れる。
main へ上げるのはリリースのときだけ。デプロイも勝手に実行しない。

## 全体の作り

### 画面と遷移

`App.tsx` が `View` という判別可能ユニオンを1つ持つだけのルータ。URL は使わない。

```
本棚（空状態） ──スキャンをはじめる──→ スキャン ──→ 一括登録 ──→ 本棚
      └────────ISBNを入力────────→ 手動で入力 ──→ 一括登録
本棚（1冊以上） ──＋──→ ポップアップ ──→ スキャン / 手動で入力
本棚 ──本を選択──→ 書籍詳細
```

手動入力と一括登録は入口が複数あるので、戻り先を自分では決められない。
呼んだ側が `View` の `back` に画面ごと持たせる。空の本棚から手入力に入った人を
スキャン画面に落とすと、頼んでいないカメラの許可を求めることになる。

本棚が0冊のときは `ShelfScreen` が `BlankShelf` に分岐する。別ルートにしない
のは、最後の1冊を消したら空状態に戻る、を自分で書かずに済ませるため。

### 依存の注入

画面コンポーネントは `deps` を prop で受け取り、渡されなければ本番の実装
（`supabaseXxxDeps()`）を自分で組む。テストは `deps` を差し替えるだけで
Supabase もネットワークも無しに書ける。lib 側の関数も同じ方針で、
`fetch` や `update` を引数で受ける。

### 書誌の引き方

ISBN から1冊を引くのと、書名から候補を並べるのは別物として作ってある。

- **ISBN → 1冊**: `resolver.ts` のチェーン。`providers.ts` に並べた相手を
  前から試し、最初に見つかった1件で打ち止め。openBD → 国会図書館サーチ。
- **書名 → 複数**: `search.ts` のチェーン。楽天ブックスを先に引き、
  **空振りしたときだけ**国会図書館サーチへ降りる。混ぜないのは並び順の質が
  違うため。国会図書館サーチの OpenSearch は書名の五十音順で返してくるので、
  該当の多い書名では先頭が無関係な本で埋まる。

どちらも外部APIは Edge Function 経由で呼ぶ。CORS を気にしなくてよくなる／
サービスロールの鍵をクライアントに置かずに済む／一度引いた書誌を全ユーザーで
共有キャッシュできる／提供元の停止に1箇所で対応できる、の4つが理由。
実際、国立国会図書館の書影APIは 2026-03-31 に提供が終了している。

失敗を黙って握り潰さない。「見つからなかった」と「探せなかった」を同じ
空値にすると、相手の不調が「候補が少ない」としか見えず気づけない。
飛ばしたときは必ず理由を残す。

### Supabase

- Edge Function は `resolve-book-by-isbn`（JWT検証あり）と
  `search-books-by-title`（検証なし）。名前に引き方を入れてある。
- 各関数の `lib/` は `src/lib` へのシンボリックリンク。ブラウザ側と同じ
  コードを Deno で動かすので、相対 import には拡張子が付いている。
- **検索は JWT を要求しない。** 探すだけの人に匿名アカウントと本棚の行を
  作らせないため。アカウントを作るのは一括登録に入った時点（`ReviewScreen`）。
- `private` スキーマに `security definer` の補助関数。匿名アカウントの
  後始末は `pg_cron` が毎日 04:00 JST に回す。期限は作成日ではなく
  **最終利用日**で測る。作成日で測ると使い続けている本棚まで消える。
- `cron.job` は直接 UPDATE できない（`supabase_admin` の持ち物）。
  スケジュールの変更も `cron.schedule()` を同じジョブ名で呼び直す。

### スタイル

Tailwind CSS v4。`src/index.css` は `@theme` のトークン定義と土台だけで、
見た目は JSX のユーティリティに全部書く。素の CSS には戻さない。
クラス名の衝突で意図しない見た目になる事故を無くすのが移行の目的だった。

**文字サイズは `text-[14px]` の形で書く。** `text-sm` などの既定の
ユーティリティは行間も一緒に付けてくるので、行間を指定していないこの画面の
組み方とは合わない。

## 実装上の注意

日本の書籍は裏表紙のバーコードが**上下2段**ある。上段が `978`/`979` で始まる
ISBN、下段が `192` で始まる日本図書コード。カメラを向けるとほぼ確実に下段も
読めるため、プレフィックスとチェックディジットの両方で絞る。

- カメラ（`getUserMedia`）は HTTPS か localhost でしか動かない。
  `npm run dev` を LAN 経由でスマホから開いてもカメラは起動しない。
- `<video>` は `playsinline` `muted` `autoplay` の3点セット。`playsinline` が
  無いと iOS で全画面再生に乗っ取られる。
- 読み取りの合図は `navigator.vibrate` のみで音は鳴らさない。ただし Safari に
  `navigator.vibrate` は無いので、読み取り枠を一瞬光らせる合図を併用する。
- ライト（torch）は Android のみ。
- zxing の wasm は自前でバンドルして配信し、カメラを開ける前にプリロードする。
  iOS では初回ロードが数百KB分かかり、最初の1冊だけ極端に遅く見える。
- 楽天ウェブサービスはアプリIDとアクセスキーの両方が要り、さらに届け出た
  サイトの `Referer` と `Origin` が付いていないと 403 を返す。サーバから
  呼ぶときは自分で付ける。
- 楽天は 1req/秒 で弾く。実運用は1操作1リクエストなので問題にならないが、
  検証で連投すると失敗する。

## テストの方針

カメラと wasm のデコード精度は自動テストの対象外。それ以外は純粋関数として
切り出してあり、Vitest だけで検証できる。画面コンポーネント以外の関数は
RED-GREEN-REFACTOR で作る。

テストは role とテキストだけで引いていて **class を一切見ていない**。
そのぶん壊れにくいが、**見た目の崩れは検知できない**。スタイルを触るときは
別途スクリーンショットで確かめること。

`vite.config.ts` の `test.include` を `src/**` に絞ってあるのは、
`supabase/functions/*/lib` が `src/lib` へのシンボリックリンクで、
既定の探索範囲だと同じテストを二重に拾うため。タイムゾーンは
`Asia/Tokyo` に固定してある。日付の表示が実行環境で変わるのを防ぐため。

## 未実装

- 公開ページ（`public_shelf_items` ビューはあるが画面が無い）
- メールでの本アカウント昇格。**いまの蔵書は匿名アカウントの上にあり、
  30日使わないと後始末の対象になる。**
- 一括登録画面の「まとめて設定」（場所・状態・タグ）。追加した本は
  status=unread、場所もタグも空で入る
- `public/favicon.svg` が SolidJS のテンプレート付属のロゴのまま

## 設計資料

いずれも Artifact 側が原本。リポジトリには置いていない。

- [設計プラン](https://claude.ai/code/artifact/654e44ad-30c3-4d85-8438-3b25db900553)
- [画面モックアップ](https://claude.ai/code/artifact/efb3f686-591c-4754-bf09-308877fcbbf6) —
  7画面。編集して Save すると新しい版が公開される
- `.claude/screen-flow.md` — 画面遷移図（mermaid）
