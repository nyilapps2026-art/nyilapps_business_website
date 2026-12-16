CREATE TABLE IF NOT EXISTS public.website_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code text NOT NULL UNIQUE,
  project jsonb NOT NULL DEFAULT '{}'::jsonb,
  scope jsonb NOT NULL DEFAULT '{}'::jsonb,
  customer jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','under_review','quoted','approved','in_progress','completed','cancelled')),
  admin_notes text,
  quoted_amount numeric(12,2),
  quoted_currency text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS website_orders_created_at_idx ON public.website_orders (created_at DESC);
CREATE INDEX IF NOT EXISTS website_orders_status_idx ON public.website_orders (status);
