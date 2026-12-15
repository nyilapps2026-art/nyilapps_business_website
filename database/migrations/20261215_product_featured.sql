-- Allow the NYIL administrator to select one featured product for the public homepage.
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS is_featured boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS products_single_featured_idx ON public.products (is_featured) WHERE is_featured = true;
