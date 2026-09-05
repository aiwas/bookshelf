-- 1アカウントに複数の本棚
--
-- 方針
--   * 最初の1つは今までどおり handle_new_user のトリガが作る。使い始めの
--     手順を増やさないため、2つ目以降だけを新しい経路にする
--   * 本棚を増やせるのはメールを登録した本アカウントだけ。匿名アカウントの
--     本棚はブラウザの保存領域にしか紐づかず、purge の対象でもあるので、
--     そこに複数の本棚と共有リンクをぶら下げさせない
--   * その制限は画面ではなく DB で持つ。libraries に insert ポリシーを
--     作らないことで、下の create_library() だけが本棚を作れる状態にする
--     （books に書き込みポリシーを作らず Edge Function だけが書けるように
--     してあるのと同じ手）

-- ============================================================
-- 本アカウントかどうか
-- ============================================================
-- is_anonymous は auth.users を見る。JWT のクレームでも判定できるが、
-- 匿名サインインを入れる前に発行されたトークンにはそのクレームが無い。
-- ブラウザ側（account.ts）が既にその場合分けを抱えているので、
-- ここでは元の値を直接見る。
--
-- 引数を取らず、自分自身のことしか答えない。private スキーマは PostgREST に
-- 公開されないため RPC としては到達できないが、仮に呼べても漏れる情報は無い。
create function private.is_permanent_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users
    where id = auth.uid() and not is_anonymous
  );
$$;

-- ============================================================
-- libraries
-- ============================================================
-- 名前は編集できるようになるので、空文字と長すぎる名前を DB で止める。
-- 前後の空白は create_library / 画面側で落としてから入れるが、
-- 空白だけの名前をここでも弾いておく
alter table libraries
  add constraint libraries_name_length
  check (char_length(btrim(name)) between 1 and 40);

-- 所有者で引く経路が増える（一覧、最後の1つの判定、匿名アカウントの後始末）。
-- libraries は owner_id で auth.users を参照しているが、参照元の索引は
-- 自動では作られない
create index libraries_owner_idx on libraries (owner_id);

-- ------------------------------------------------------------
-- 本棚を作る
-- ------------------------------------------------------------
-- insert ポリシーを作らない代わりの、唯一の作成経路。security definer で
-- 入るので RLS を迂回でき、本棚とその所有者の行を1つの手続きで作れる。
--
-- 2つに分けてクライアントから順に叩かせると、libraries だけができて
-- library_members がまだ無い状態が生まれる。libraries_select は
-- is_library_member で判定するため、その隙間では作った本人が自分の本棚を
-- 読めない（insert ... returning もそこで空になる）。
create function public.create_library(library_name text) returns public.libraries
language plpgsql security definer set search_path = '' as $$
declare
  created public.libraries;
  trimmed text := btrim(coalesce(library_name, ''));
begin
  if auth.uid() is null then
    raise exception 'サインインしていません' using errcode = '42501';
  end if;

  if not private.is_permanent_user() then
    raise exception '本棚を増やせるのは、メールアドレスを登録したアカウントだけです'
      using errcode = '42501';
  end if;

  -- 名前は check 制約でも止まるが、そのままだと Postgres の文言が
  -- そのまま画面に出る。ここで読める形にして返す
  if char_length(trimmed) = 0 then
    raise exception '本棚の名前を入力してください' using errcode = 'P0001';
  end if;
  if char_length(trimmed) > 40 then
    raise exception '本棚の名前は40文字までです' using errcode = 'P0001';
  end if;

  insert into public.libraries (name, owner_id)
  values (trimmed, auth.uid())
  returning * into created;

  insert into public.library_members (library_id, user_id, role)
  values (created.id, created.owner_id, 'owner');

  return created;
end;
$$;

-- 匿名（anon）は呼べない。中でも弾いているが、到達させる理由が無い
revoke execute on function public.create_library(text) from public, anon;
grant execute on function public.create_library(text) to authenticated;

-- ------------------------------------------------------------
-- 本棚を消す
-- ------------------------------------------------------------
create policy libraries_delete on libraries
  for delete to authenticated
  using (owner_id = auth.uid());

-- 最後の1つは残す。0個になると「いまどの本棚を見ているか」が決まらず、
-- 蔵書を追加する先も無くなる
create function private.forbid_last_library() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- 止めるのは本人が画面から消そうとしたときだけ。
  -- purge_stale_anonymous_users() が auth.users を消すと、本棚は cascade で
  -- ここへ降りてくる。そちらは cron（auth.uid() を持たない）から動くので
  -- 素通しする。ここで止めると匿名アカウントの後始末が丸ごと失敗する
  if auth.uid() is distinct from old.owner_id then
    return old;
  end if;

  if (select count(*) from public.libraries where owner_id = old.owner_id) <= 1 then
    raise exception '最後の本棚は削除できません' using errcode = 'P0001';
  end if;

  return old;
end;
$$;

create trigger before_library_delete
  before delete on libraries
  for each row execute function private.forbid_last_library();

-- ============================================================
-- library_shares
-- ============================================================
-- 匿名アカウントには共有リンクを発行させない。
--
-- 匿名の本棚は最終利用から30日で purge の対象になり、消えるときは
-- cascade で library_shares の行も落ちる。配ったリンクが、配った先で
-- 何も言わずに死ぬことになる。
drop policy library_shares_insert on library_shares;

create policy library_shares_insert on library_shares
  for insert to authenticated
  with check (private.can_write_library(library_id) and private.is_permanent_user());
