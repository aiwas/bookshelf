-- 書誌と楽天の商品情報には別々の取得日時を持たせる。
alter table public.books add column rakuten_fetched_at timestamptz;

create or replace view public.public_shelf_items with (security_invoker = true) as
  select i.library_id,
         i.added_at,
         b.id as book_id,
         b.isbn13,
         b.title,
         b.authors,
         b.publisher,
         b.published_year,
         b.cover_url,
         b.purchase_url,
         b.rakuten_fetched_at
  from public.items i
  join public.books b on b.id = i.book_id;

-- 表示期限を過ぎた楽天のURLをキャッシュから取り除く。書誌と蔵書は保存する。
select cron.schedule(
  'expire-rakuten-book-products',
  '25 19 * * *',
  $cron$
    update public.books
    set cover_url = null, purchase_url = null, rakuten_fetched_at = null
    where rakuten_fetched_at <= now() - interval '60 days'
  $cron$
);
