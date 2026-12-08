-- 2026-12-08: language settings remembered per account, local-first Discover, profile photos.
-- Idempotent: safe to run again.

-- 1. Auto Detect (Settings → Language) remembered per account, like profiles.language.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS language_auto_detect boolean NOT NULL DEFAULT true;

-- 2. Room for each curiosity and film to keep the question's language and the asker's country
--    (a local-first Discover). Applied to prod 2026-12-08 but not filled or read yet: the
--    local-first request turned out to be for Explore (news, google-news function), not Discover.
ALTER TABLE public.curiosity_nodes ADD COLUMN IF NOT EXISTS language text;
ALTER TABLE public.curiosity_nodes ADD COLUMN IF NOT EXISTS country text;
ALTER TABLE public.movie_projects ADD COLUMN IF NOT EXISTS language text;
ALTER TABLE public.movie_projects ADD COLUMN IF NOT EXISTS country text;
CREATE INDEX IF NOT EXISTS curiosity_nodes_feed_locale_idx
  ON public.curiosity_nodes (language, country, created_at DESC) WHERE is_public;

-- The live view (checked 2026-12-08) with the two columns added at the end.
CREATE OR REPLACE VIEW public.discovery_feed AS
  SELECT
    n.id,
    'curiosity_node'::text AS source_table,
    n.share_slug           AS slug,
    n.query                AS title,
    COALESCE(n.short_summary, left(n.answer, 200)) AS summary,
    n.cover_image,
    n.mode                 AS type,
    n.view_count, n.like_count, n.share_count,
    n.created_at,
    n.language,
    n.country
  FROM public.curiosity_nodes n
  WHERE n.is_public = true
  UNION ALL
  SELECT
    m.id,
    'movie_project'::text  AS source_table,
    m.id::text             AS slug,
    COALESCE(NULLIF(m.title, ''), m.question) AS title,
    m.description          AS summary,
    m.thumbnail_url        AS cover_image,
    CASE WHEN m.video_mode = 'animation' THEN 'animation' ELSE 'movie' END AS type,
    m.view_count, m.like_count, m.share_count,
    m.created_at,
    m.language,
    m.country
  FROM public.movie_projects m
  WHERE m.status = 'complete' AND m.full_video_url IS NOT NULL AND m.is_public
  UNION ALL
  SELECT
    c.id,
    'cinematic_video'::text AS source_table,
    c.id::text             AS slug,
    COALESCE(NULLIF(c.title, ''), c.query) AS title,
    c.description          AS summary,
    c.thumbnail_url        AS cover_image,
    'cinematic'::text      AS type,
    c.view_count, c.like_count, c.share_count,
    c.created_at,
    NULL::text             AS language,
    NULL::text             AS country
  FROM public.cinematic_videos c
  WHERE c.full_video_url IS NOT NULL;

-- 3. Profile photos (Settings → Account): public bucket, one folder per user; only you write yours.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Avatars: users upload their own') THEN
    CREATE POLICY "Avatars: users upload their own" ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Avatars: users update their own') THEN
    CREATE POLICY "Avatars: users update their own" ON storage.objects FOR UPDATE TO authenticated
      USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Avatars: users delete their own') THEN
    CREATE POLICY "Avatars: users delete their own" ON storage.objects FOR DELETE TO authenticated
      USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;
END $$;
