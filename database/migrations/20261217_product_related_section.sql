-- Link each catalogue product to one existing public website section.
-- Existing products are preserved and default to the Product catalogue.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS related_section text NOT NULL DEFAULT 'products';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'products_related_section_check'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_related_section_check
      CHECK (related_section IN (
        'products',
        'about',
        'app-development',
        'website-development',
        'global-platform',
        'contact'
      ));
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS products_related_section_idx
  ON public.products (related_section);
