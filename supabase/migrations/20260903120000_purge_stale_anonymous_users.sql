-- ============================================================
-- 匿名アカウントの後始末
--
-- 匿名サインインは「登録の前に使い始められる」ための入口だが、そのぶん
-- 使われなくなった本棚が残り続ける。期限を設けて毎日片付ける。
--
-- 期限は作成日ではなく最終利用日で測る。蔵書は匿名アカウントの上に
-- 乗っているため、作成日で測ると使い続けている本棚まで期限切れになり、
-- 利用者の蔵書を消してしまう。
--
-- 消すのは auth.users の1行だけでよい。libraries / library_members は
-- auth.users を on delete cascade で参照しており、items と library_shares は
-- libraries を同じく cascade で参照しているため、まとめて落ちる。
-- 書誌(books)は created_by が on delete set null なので残る。共有キャッシュ
-- なので、作った人がいなくなっても他の人の本棚がそれを指している。
-- ============================================================

create extension if not exists pg_cron;

-- ------------------------------------------------------------
-- 期限切れの匿名アカウントを挙げる。
--
-- 消す前に何が対象になるかを確かめられるよう、選ぶ処理だけを分けてある。
-- 期間を引数にしてあるのは、実際に消さずに条件を変えて試せるようにするため。
-- ------------------------------------------------------------
create or replace function private.stale_anonymous_users(
  -- 1冊も登録していない本棚は、消しても失うものが無い
  empty_after interval default '1 day',
  -- 本のある本棚は、持ち主が戻ってこないと判断できるまで待つ
  filled_after interval default '30 days'
)
returns table (user_id uuid, books integer, last_seen timestamptz, reason text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id,
         coalesce(counted.books, 0)::integer,
         seen.at,
         case when coalesce(counted.books, 0) = 0 then '空のまま放置' else '長期間の未利用' end
  from auth.users u
  -- セッションは失効すると消えるため、サインイン時刻と作成時刻も見て
  -- いちばん新しいものを最終利用とみなす。greatest は null を無視する
  cross join lateral (
    select greatest(
      u.created_at,
      u.last_sign_in_at,
      (select max(s.updated_at) from auth.sessions s where s.user_id = u.id)
    ) as at
  ) seen
  left join lateral (
    select count(*) as books
    from public.items i
    join public.libraries l on l.id = i.library_id
    where l.owner_id = u.id
  ) counted on true
  where u.is_anonymous
    and now() - seen.at >
        case when coalesce(counted.books, 0) = 0 then empty_after else filled_after end
$$;

-- ------------------------------------------------------------
-- 実際に片付ける。消した件数を返す
-- ------------------------------------------------------------
create or replace function private.purge_stale_anonymous_users()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed integer;
begin
  delete from auth.users u
  using private.stale_anonymous_users() doomed
  where u.id = doomed.user_id;

  get diagnostics removed = row_count;
  return removed;
end
$$;

-- private スキーマの関数は PostgREST から見えないが、既定の public 実行権限は
-- 残るため明示的に落とす。呼ぶのは cron（postgres）だけでよい
revoke execute on function private.stale_anonymous_users(interval, interval) from public;
revoke execute on function private.purge_stale_anonymous_users() from public;
