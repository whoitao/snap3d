-- 多人漫游：只允许携带 room claim 的 JWT 在对应私有频道收发消息。
-- Supabase 托管库自带 realtime.messages；本地纯 Postgres 没有该表时整段跳过。
-- 客户端订阅时需传 config.private = true，并先调用 realtime.setAuth(room token)。
DO $do$
BEGIN
  IF to_regclass('realtime.messages') IS NULL THEN
    RETURN;
  END IF;

  EXECUTE 'ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY';

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'realtime' AND tablename = 'messages' AND policyname = 'snap3d_room_read'
  ) THEN
    EXECUTE 'CREATE POLICY "snap3d_room_read" ON realtime.messages
      FOR SELECT TO authenticated
      USING ((SELECT auth.jwt() ->> ''room'') = realtime.topic())';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'realtime' AND tablename = 'messages' AND policyname = 'snap3d_room_write'
  ) THEN
    EXECUTE 'CREATE POLICY "snap3d_room_write" ON realtime.messages
      FOR INSERT TO authenticated
      WITH CHECK ((SELECT auth.jwt() ->> ''room'') = realtime.topic())';
  END IF;
END
$do$;
