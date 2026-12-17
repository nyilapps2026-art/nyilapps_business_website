CREATE TABLE IF NOT EXISTS public.knowledge_article_views (
  id bigserial PRIMARY KEY,
  article_slug text NOT NULL,
  visitor_hash char(64) NOT NULL,
  viewed_on date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT knowledge_article_views_daily_unique UNIQUE (article_slug, visitor_hash, viewed_on)
);

CREATE INDEX IF NOT EXISTS knowledge_article_views_slug_date_idx
  ON public.knowledge_article_views (article_slug, viewed_on DESC);
