-- Roles
CREATE TYPE public.app_role AS ENUM ('admin', 'user');

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE POLICY "Users read own roles" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- Profiles
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Profiles own select" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "Profiles own insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
CREATE POLICY "Profiles own update" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, avatar_url)
  VALUES (NEW.id,
          COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
          NEW.raw_user_meta_data->>'avatar_url')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'user') ON CONFLICT DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin') THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin') ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

-- Catalog
CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  image_url text,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.titles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  reelscine_id text,
  title text NOT NULL,
  description text,
  description_source text NOT NULL DEFAULT 'reelscine',
  poster_url text,
  banner_url text,
  genres text[] NOT NULL DEFAULT '{}',
  content_type text NOT NULL DEFAULT 'vertical_drama',
  orientation text NOT NULL DEFAULT 'vertical',
  episode_count int,
  popularity_rank int,
  hero_rank int,
  published_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  reelshort_book_id text,
  reelshort_read_count bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX titles_rank_idx ON public.titles (popularity_rank);
CREATE INDEX titles_published_idx ON public.titles (published_at DESC NULLS LAST);
CREATE INDEX titles_title_trgm_idx ON public.titles (lower(title));
CREATE TRIGGER titles_touch BEFORE UPDATE ON public.titles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.title_categories (
  title_id uuid NOT NULL REFERENCES public.titles(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  position int NOT NULL DEFAULT 0,
  PRIMARY KEY (title_id, category_id)
);
CREATE INDEX title_categories_cat_idx ON public.title_categories (category_id, position);

CREATE TABLE public.episodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title_id uuid NOT NULL REFERENCES public.titles(id) ON DELETE CASCADE,
  number int NOT NULL,
  name text,
  kind text NOT NULL DEFAULT 'chapter',
  source_type text NOT NULL,
  bunny_video_id text,
  bunny_library_id text,
  reelshort_chapter_id text,
  thumbnail_url text,
  duration_seconds int,
  is_playable boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (title_id, kind, number)
);
CREATE INDEX episodes_title_idx ON public.episodes (title_id, kind, number);

GRANT SELECT ON public.categories, public.titles, public.title_categories, public.episodes TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.categories, public.titles, public.title_categories, public.episodes TO authenticated;
GRANT ALL ON public.categories, public.titles, public.title_categories, public.episodes TO service_role;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.titles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.title_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.episodes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read categories" ON public.categories FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public read titles" ON public.titles FOR SELECT TO anon, authenticated USING (is_active OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Public read title_categories" ON public.title_categories FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public read episodes" ON public.episodes FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Admins write categories" ON public.categories FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins write titles" ON public.titles FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins write title_categories" ON public.title_categories FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins write episodes" ON public.episodes FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Admin-only integration tables
CREATE TABLE public.title_source_map (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title_id uuid NOT NULL UNIQUE REFERENCES public.titles(id) ON DELETE CASCADE,
  reelscine_slug text NOT NULL UNIQUE,
  reelscine_title_id text,
  reelshort_book_id text,
  reelshort_slug text,
  match_score numeric,
  title text NOT NULL,
  cover_url text,
  description text,
  episode_count int,
  categories text[] NOT NULL DEFAULT '{}',
  episodes jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'reelscine_only',
  last_error text,
  last_checked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX title_source_map_book_idx ON public.title_source_map (reelshort_book_id);
CREATE TRIGGER tsm_touch BEFORE UPDATE ON public.title_source_map FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.sync_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  status text NOT NULL DEFAULT 'running',
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  report jsonb NOT NULL DEFAULT '{}'::jsonb,
  message text,
  triggered_by uuid
);
CREATE INDEX sync_logs_started_idx ON public.sync_logs (started_at DESC);

CREATE TABLE public.api_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  endpoint text,
  status_code int,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX api_errors_created_idx ON public.api_errors (created_at DESC);

CREATE TABLE public.integration_state (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.title_source_map, public.sync_logs, public.api_errors, public.integration_state TO authenticated;
GRANT ALL ON public.title_source_map, public.sync_logs, public.api_errors, public.integration_state TO service_role;
ALTER TABLE public.title_source_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_errors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read source map" ON public.title_source_map FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins read sync logs" ON public.sync_logs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins read api errors" ON public.api_errors FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins read integration state" ON public.integration_state FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

-- User data
CREATE TABLE public.watchlist (
  user_id uuid NOT NULL,
  title_id uuid NOT NULL REFERENCES public.titles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, title_id)
);
CREATE TABLE public.title_likes (
  user_id uuid NOT NULL,
  title_id uuid NOT NULL REFERENCES public.titles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, title_id)
);
CREATE TABLE public.watch_progress (
  user_id uuid NOT NULL,
  episode_id uuid NOT NULL REFERENCES public.episodes(id) ON DELETE CASCADE,
  title_id uuid NOT NULL REFERENCES public.titles(id) ON DELETE CASCADE,
  position_seconds int NOT NULL DEFAULT 0,
  duration_seconds int,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, episode_id)
);
CREATE INDEX watch_progress_user_idx ON public.watch_progress (user_id, updated_at DESC);
CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  plan text NOT NULL DEFAULT 'free',
  status text NOT NULL DEFAULT 'inactive',
  current_period_end timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subscriptions_user_idx ON public.subscriptions (user_id);

GRANT SELECT, INSERT, DELETE ON public.watchlist, public.title_likes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.watch_progress TO authenticated;
GRANT SELECT ON public.subscriptions TO authenticated;
GRANT ALL ON public.watchlist, public.title_likes, public.watch_progress, public.subscriptions TO service_role;
ALTER TABLE public.watchlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.title_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watch_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own watchlist select" ON public.watchlist FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Own watchlist insert" ON public.watchlist FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Own watchlist delete" ON public.watchlist FOR DELETE TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Own likes select" ON public.title_likes FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Own likes insert" ON public.title_likes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Own likes delete" ON public.title_likes FOR DELETE TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Own progress select" ON public.watch_progress FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Own progress insert" ON public.watch_progress FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Own progress update" ON public.watch_progress FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Own progress delete" ON public.watch_progress FOR DELETE TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Own subscription select" ON public.subscriptions FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
