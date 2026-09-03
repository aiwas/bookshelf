-- 後始末の実行時刻を 03:17 JST から 04:00 JST に変える。
--
-- cron.job を直接 UPDATE することはできない。あのテーブルは supabase_admin の
-- 持ち物で RLS も効いており、postgres でも所有者ではないため permission denied
-- になる。cron.schedule() は security definer なので所有者の権限で動き、
-- 同じジョブ名で呼び直すと上書きになる。登録も変更もここを通す。
select cron.schedule(
  'purge-stale-anonymous-users',
  -- 19:00 UTC = 04:00 JST
  '0 19 * * *',
  $cron$select private.purge_stale_anonymous_users()$cron$
);
