CREATE TABLE IF NOT EXISTS public.knowledge_article_comments (
 id bigserial PRIMARY KEY, article_slug text NOT NULL, visitor_hash char(64) NOT NULL,
 author_name varchar(80) NOT NULL, comment text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
 created_on date NOT NULL DEFAULT CURRENT_DATE, created_at timestamptz NOT NULL DEFAULT now(), moderated_at timestamptz,
 CONSTRAINT knowledge_article_comments_daily_unique UNIQUE (article_slug,visitor_hash,created_on),
 CONSTRAINT knowledge_article_comments_text_length CHECK (char_length(comment) BETWEEN 5 AND 2000)
);
CREATE INDEX IF NOT EXISTS knowledge_article_comments_status_date_idx ON public.knowledge_article_comments (status,created_at DESC);
CREATE INDEX IF NOT EXISTS knowledge_article_comments_slug_date_idx ON public.knowledge_article_comments (article_slug,created_at DESC);
CREATE TABLE IF NOT EXISTS public.knowledge_article_ratings (
 id bigserial PRIMARY KEY, article_slug text NOT NULL, visitor_hash char(64) NOT NULL,
 rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT knowledge_article_ratings_unique UNIQUE (article_slug,visitor_hash)
);
CREATE INDEX IF NOT EXISTS knowledge_article_ratings_slug_idx ON public.knowledge_article_ratings (article_slug);
