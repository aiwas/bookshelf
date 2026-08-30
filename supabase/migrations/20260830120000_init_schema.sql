-- 蔵書スキャナ 初期スキーマ
--
-- 方針
--   * 所有の事実は user_id ではなく library_id にぶら下げる。身内公開を
--     後から足すときの RLS 書き換えとデータ移行を避けるため
--   * 書誌(books)は原則として全ユーザーで共有するキャッシュ。書き込みは
--     Edge Function（service_role）からのみ
--   * 公開ページに出す列はビューで絞る。列を足してもビューに書かない限り
--     公開されない（既定が非公開に倒れる）

-- ============================================================
-- books : 書誌
-- ============================================================
-- ISBN は実務上ユニークではない。岩波文庫のように、翻訳者が変わって内容が
-- 一新された新訳版でも旧訳版と同じ ISBN を使い続けた例があり、版元による
-- 振り間違いや誤植も存在する。よって主キーは uuid とする。
--
-- isbn13 と isbn_version の2列の関係
--   * isbn13 が null  … ISBN を持たない本（同人誌、古い本、洋雑誌）
--   * isbn_version    … 同じ ISBN に複数の本が割り当てられていたときの通し番号。
--                       既定は 1 で、2 以上は「その ISBN が使い回されている」印。
--                       後から重複を洗い出すときの目印にもなる
--   * unique(isbn13, isbn_version) … null 同士は重複と見なされないため、
--                       ISBN の無い本は何行でも作れる。ISBN のある本は版ごとに1行
--
-- 書誌キャッシュを引くときは isbn_version = 1 を既定の1件として扱う。
create table books (
  id             uuid primary key default gen_random_uuid(),
  isbn13         text,
  isbn_version   smallint not null default 1,
  title          text not null,
  authors        text[] not null default '{}',
  publisher      text,
  published_year smallint,
  cover_url      text,
  -- 丸善ジュンク堂の商品ページ。取扱が無い ISBN は 404 になるため、
  -- 存在確認が取れたものだけ入れる
  purchase_url   text,
  -- openbd / ndl / google / manual ... プロバイダは足し引きする前提なので
  -- 値の集合を DB 側では縛らない
  source         text not null,
  -- 元レスポンスを丸ごと。後から項目を増やせる
  raw            jsonb,
  -- 手入力で作られた行の作成者。ISBN を持たない行の可視範囲を決めるのに使う
  created_by     uuid references auth.users (id) on delete set null,
  fetched_at     timestamptz not null default now(),

  constraint books_isbn13_format check (isbn13 is null or isbn13 ~ '^97[89][0-9]{10}$'),
  constraint books_isbn_version_positive check (isbn_version >= 1),
  constraint books_isbn_unique unique (isbn13, isbn_version)
);

-- isbn13 での検索と ISBN の使い回しの洗い出しは、
-- books_isbn_unique が作る (isbn13, isbn_version) の索引で足りる

-- ============================================================
-- libraries : 本棚そのもの
-- ============================================================
create table libraries (
  id         uuid primary key default gen_random_uuid(),
  name       text not null default 'わたしの本棚',
  owner_id   uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ============================================================
-- library_members : 誰がどの本棚に入れるか
-- ============================================================
create table library_members (
  library_id uuid not null references libraries (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       text not null check (role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null default now(),

  primary key (library_id, user_id)
);

create index library_members_user_idx on library_members (user_id);

-- ============================================================
-- items : 「この本棚のこの本」= 所有の事実
-- ============================================================
create table items (
  id         uuid primary key default gen_random_uuid(),
  library_id uuid not null references libraries (id) on delete cascade,
  book_id    uuid not null references books (id),
  location   text,
  status     text not null default 'unread'
             check (status in ('unread', 'reading', 'read', 'lent')),
  tags       text[] not null default '{}',
  rating     smallint check (rating between 1 and 5),
  memo       text,
  added_at   timestamptz not null default now(),

  -- 同じ本棚に同じ本は1行だけ。実際に2冊持っていても「持っている」という
  -- 1件として扱う。重複読み取りに対する最後の砦でもある
  constraint items_unique_book unique (library_id, book_id)
);

create index items_library_idx on items (library_id);
create index items_book_idx on items (book_id);

-- ============================================================
-- library_shares : ログイン不要の閲覧リンク
-- ============================================================
create table library_shares (
  token      text primary key default replace(gen_random_uuid()::text, '-', ''),
  library_id uuid not null references libraries (id) on delete cascade,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index library_shares_library_idx on library_shares (library_id);

-- ============================================================
-- 権限判定のヘルパー
-- ============================================================
-- library_members のポリシーの中から library_members を引くと再帰で落ちる。
-- security definer で切り出して RLS を経由させない。

create function is_library_member(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from library_members
    where library_id = target and user_id = auth.uid()
  );
$$;

create function can_write_library(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from library_members
    where library_id = target
      and user_id = auth.uid()
      and role in ('owner', 'editor')
  );
$$;

-- その書誌を自分の本棚のどれかが持っているか。
-- books のポリシーから呼ぶため、books 自身は参照しない（自己参照にすると
-- 所有者権限で RLS を迂回できているかどうかに挙動が依存してしまう）
create function book_is_on_my_shelf(target uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from items i
    join library_members m on m.library_id = i.library_id
    where i.book_id = target and m.user_id = auth.uid()
  );
$$;

-- ============================================================
-- 公開ビュー
-- ============================================================
-- 閲覧リンクで外に出すのは「その本棚がその本を持っている」という事実だけ。
-- memo / rating / location / status / tags はここに書かないことで非公開になる。
-- 列を足してもこのビューを変えない限り公開されない。
create view public_shelf_items with (security_invoker = true) as
  select library_id, book_id, added_at from items;

-- 閲覧リンクの配信は Edge Function（service_role）が担う。
-- クライアントから直接読ませない
revoke all on public_shelf_items from anon, authenticated;

-- ============================================================
-- RLS
-- ============================================================
alter table books enable row level security;
alter table libraries enable row level security;
alter table library_members enable row level security;
alter table items enable row level security;
alter table library_shares enable row level security;

-- books は読み取りのみ開放する。書き込みポリシーを一切作らないことで、
-- RLS を迂回できる service_role（Edge Function）だけが書ける状態にする。
--
-- ISBN のある書誌は公開されている書誌情報なので全員が読める。ISBN を持たない
-- 行は手入力で作られた私的なレコードなので、それを本棚に入れているメンバーだけ。
-- 閲覧リンクの配信は Edge Function が担うので anon には開けない
create policy books_select on books
  for select to authenticated
  using (isbn13 is not null or book_is_on_my_shelf(id));

create policy libraries_select on libraries
  for select to authenticated
  using (is_library_member(id));

create policy libraries_update on libraries
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy library_members_select on library_members
  for select to authenticated
  using (is_library_member(library_id));

create policy items_select on items
  for select to authenticated
  using (is_library_member(library_id));

create policy items_insert on items
  for insert to authenticated
  with check (can_write_library(library_id));

create policy items_update on items
  for update to authenticated
  using (can_write_library(library_id))
  with check (can_write_library(library_id));

create policy items_delete on items
  for delete to authenticated
  using (can_write_library(library_id));

create policy library_shares_select on library_shares
  for select to authenticated
  using (can_write_library(library_id));

create policy library_shares_insert on library_shares
  for insert to authenticated
  with check (can_write_library(library_id));

create policy library_shares_delete on library_shares
  for delete to authenticated
  using (can_write_library(library_id));

-- ============================================================
-- 新規ユーザーに本棚をひとつ用意する
-- ============================================================
-- 匿名サインインで入ってきた直後からスキャンできる状態にするため
create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  created_library uuid;
begin
  insert into libraries (owner_id) values (new.id) returning id into created_library;
  insert into library_members (library_id, user_id, role)
    values (created_library, new.id, 'owner');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();
