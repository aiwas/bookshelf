## 画面遷移図

```mermaid
flowchart TD

p_shelf-empty[本棚（空状態）]
p_scan[スキャン]
p_bulk[一括登録]
p_manual[手動で入力]
p_shelf[本棚]
p_detail[書籍詳細]
p_account[設定]
p_switch[切り替えシート]
p_library[本棚の設定]

p_public[公開ページ]

p_shelf-empty--スキャンをはじめる-->p_scan-->p_bulk--N冊を本棚に追加-->p_shelf
p_shelf-empty--ISBNを入力-->p_manual--この本を本棚に追加-->p_shelf
p_shelf--本を選択-->p_detail
p_detail--戻る-->p_shelf
p_shelf--歯車アイコン-->p_account
p_shelf--本棚名（2つ以上のとき）-->p_switch--歯車-->p_library
p_account--本棚を選択-->p_library
p_library--戻る-->p_account

%% 公開ページだけは View のユニオンの外。別のエントリで、URL から開く
p_library--公開リンクを作る-->p_public
```
