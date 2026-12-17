-- Link each catalogue product to one existing public website section.
-- Existing products are preserved and default to the Product catalogue.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS related_section text NOT NULL DEFAULT 'products';

-- API validation restricts this value to the existing public sections.
-- Keep the database migration simple and safely splittable by Neon tooling.
CREATE INDEX IF NOT EXISTS products_related_section_idx
  ON public.products (related_section);
