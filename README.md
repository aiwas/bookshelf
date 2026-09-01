# 蔵書スキャナ

スマホのカメラで本の裏表紙のバーコードを読み取り、蔵書ライブラリを作るウェブアプリ。

**PHASE 0（実機スパイク）は完了。** カメラでISBNが実用速度・実用精度で読めることを
両OSの実機で確認済み。次は PHASE 1（MVP）。

## コマンド

```bash
npm install
npm run dev        # 開発サーバ
npm test           # Vitest（1回実行）
npm run test:watch # Vitest（監視）
npm run build      # 型チェック + 本番ビルド
```

## PHASE 0 の結果

合格条件は「Android実機とiPhone実機の両方で、10冊を1分以内・誤りゼロ」。

| 環境 | デコーダ | 結果 |
| --- | --- | --- |
| Android | ネイティブ BarcodeDetector | 10冊 / 47.6秒 / 10ms per frame・誤読なし |
| iPhone | zxing-wasm | 読み取り確認済み |

読み取った10件は全数を openBD に問い合わせ、実在する書籍と一致することを
確認した（チェックディジット不一致・重複ともになし）。

`barcode-detector` のポリフィルが、Android ではネイティブ実装を使い
iOS では wasm に落ちるという想定どおりの分岐をすることが実機で確認できた。
これで設計上いちばん大きい未知が解消されたので、PHASE 1 に進む。

## 実機で試す

カメラ（`getUserMedia`）は **HTTPS か localhost でしか動かない**。
`npm run dev` を LAN 経由でスマホから開いても、カメラは起動しない。

- **Vercel に上げる**（推奨）: このリポジトリを Vercel に接続すれば、
  Vite プロジェクトとして自動で認識される。設定ファイルは不要。
- **手元でHTTPSを立てる**: `@vitejs/plugin-basic-ssl` を入れると
  `npm run dev` が自己署名証明書で HTTPS になる。証明書の警告を
  1回踏む必要はあるが、毎回デプロイせずに実機で試せる。

## あとでやる

- **favicon の差し替え**: `public/favicon.svg` は Solid テンプレート付属のロゴ
  （紫の三角形）のまま。差し替えるか、`index.html` の `<link rel="icon">` ごと外す

## 構成

```
src/lib/isbn.ts        ISBN-13 の検証（978/979 + チェックディジット）
src/lib/scanner.ts     カメラを知らないスキャナコア。デコーダを注入する
src/lib/roi.ts         映像中央の帯を切り出す矩形の計算
src/lib/decoder.ts     barcode-detector のアダプタ。wasm の自前配信も担う
src/lib/camera.ts      getUserMedia とライト（Android のみ）
src/lib/shelf.ts       読み取り結果の一括解決と本棚への追加
src/lib/api.ts         Supabase 側の問い合わせ
src/ScanScreen.tsx     スキャン画面
src/ReviewScreen.tsx   一括登録画面
supabase/              マイグレーションと Edge Function
```

### テストの方針

カメラと wasm のデコード精度は自動テストの対象外。それ以外は純粋関数として
切り出してあり、Vitest だけで検証できる。

スキャナはデコーダを外から受け取る形にしてあるので、
「上下2段からISBNだけを選ぶ」「連続2フレームで確定する」
「確定済みは二重登録しない」といった振る舞いを、カメラなしで確かめられる。

## 実装上の注意

日本の書籍は裏表紙のバーコードが**上下2段**ある。上段が `978`/`979` で始まる
ISBN、下段が `192` で始まる日本図書コード（分類と価格）。カメラを向けると
ほぼ確実に下段も読めるため、プレフィックスとチェックディジットの両方で絞る。

- `<video>` は `playsinline` `muted` `autoplay` の3点セット。
  `playsinline` が無いと iOS で全画面再生に乗っ取られる
- 読み取りの合図は `navigator.vibrate` のみで、音は鳴らさない。
  ただし Safari に `navigator.vibrate` は無いため、読み取り枠を一瞬光らせる
  視覚フィードバックを併用する
- ライト（torch）は Android のみ。iOS では部屋の照明に頼る
- zxing の wasm は既定で jsdelivr から取得される。自前でバンドルして配信し、
  カメラを開ける前にプリロードしている

## 設計資料

いずれも Artifact 側が原本。リポジトリには置いていない。

- [設計プラン](https://claude.ai/code/artifact/654e44ad-30c3-4d85-8438-3b25db900553) —
  技術選定と PHASE 0〜3 の計画
- [画面モックアップ](https://claude.ai/code/artifact/efb3f686-591c-4754-bf09-308877fcbbf6) —
  7画面。編集して Save すると新しい版が公開される
