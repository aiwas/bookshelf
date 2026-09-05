-- 公開ページの下ごしらえ
--
-- 方針
--   * 公開に出す列は SQL 側で確定させる。ビューに書かない限り外に出ない
--   * 1本棚につき閲覧リンクは1本

-- ============================================================
-- public_shelf_items : 公開ビュー
-- ============================================================
-- 元のビューは items の3列（library_id, book_id, added_at）だけを持ち、
-- 書誌は配信側が books から自分で引く形だった。配信は service_role で入って
-- RLS を迂回するため、その経路で books を select('*') すると raw（提供元の
-- レスポンス丸ごと）と created_by（ユーザーの uuid）まで外に出る。
-- 「列を足してもビューに書かない限り公開されない」という最初の約束が
-- books 側だけ守られていなかった。
--
-- books を join 済みにして、公開する列をここで確定させる。以後 books に列が
-- 増えても、このビューを書き換えない限り公開されない。
--
-- 出さない列は items の memo / rating / location / status / tags と、
-- books の raw / created_by / source / fetched_at / isbn_version。
--
-- create or replace は列の削除と並べ替えができないので作り直す。
drop view public_shelf_items;

-- ISBN を持たない書誌（手入力で作られた行）も出す。持ち主が自分の本棚を
-- 公開すると決めた以上、一部の本だけ黙って消えるほうが筋が悪い。
create view public_shelf_items with (security_invoker = true) as
  select i.library_id,
         i.added_at,
         b.id as book_id,
         b.isbn13,
         b.title,
         b.authors,
         b.publisher,
         b.published_year,
         b.cover_url,
         b.purchase_url
  from items i
  join books b on b.id = i.book_id;

-- 閲覧リンクの配信は Edge Function（service_role）が担う。
-- クライアントから直接読ませない
revoke all on public_shelf_items from anon, authenticated;

-- ============================================================
-- library_shares : 1本棚につき1本
-- ============================================================
-- 「リンクを作り直す」が失効＋新規の1手になり、複数のリンクが同時に
-- 生きている状態を考えずに済む。
alter table library_shares
  add constraint library_shares_one_per_library unique (library_id);

-- unique 制約が (library_id) の索引を作るので、元の索引は重複になる
drop index library_shares_library_idx;
