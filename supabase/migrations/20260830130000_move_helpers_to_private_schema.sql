-- 権限判定のヘルパーを API に晒さない
--
-- public スキーマの関数は PostgREST が /rest/v1/rpc/<name> として公開する。
-- security definer のヘルパーがそこに並ぶと、ログインしていない相手からも
-- 呼べてしまう（例: 適当な library_id を投げて所属の有無を当てられる）。
-- handle_new_user に至ってはトリガ用の関数が RPC として並んでいた。
--
-- Supabase が PostgREST に公開するのは public と graphql_public だけなので、
-- 別スキーマへ移すだけで API から外れる。alter function ... set schema は
-- 関数の OID を保つため、参照している RLS ポリシーとトリガはそのまま動く。

create schema if not exists private;

-- ポリシーの評価時に authenticated がこのスキーマの関数を呼べる必要がある。
-- スキーマ自体が公開対象ではないため、RPC としては到達できない
grant usage on schema private to authenticated, service_role;

alter function public.is_library_member(uuid) set schema private;
alter function public.can_write_library(uuid) set schema private;
alter function public.book_is_on_my_shelf(uuid) set schema private;
alter function public.handle_new_user() set schema private;
