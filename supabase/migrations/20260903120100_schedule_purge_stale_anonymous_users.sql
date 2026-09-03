-- 匿名アカウントの後始末を毎日1回動かす。
--
-- 何が対象になるかは private.stale_anonymous_users() で消さずに確かめられる。
-- 期間を変えたくなったら purge 側の既定値ではなくこの呼び出しに引数を
-- 足すのではなく、関数の既定値を変えること（呼び出し元を1箇所に保つ）。
--
-- 18:17 UTC = 03:17 JST。利用の少ない時間帯に寄せてある。
select cron.schedule(
  'purge-stale-anonymous-users',
  '17 18 * * *',
  $cron$select private.purge_stale_anonymous_users()$cron$
);
