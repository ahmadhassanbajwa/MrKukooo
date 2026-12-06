ALTER TABLE public.branches
  ADD COLUMN IF NOT EXISTS delivery_zones JSONB NOT NULL
  DEFAULT '[{"maxRadius":5,"charge":0},{"maxRadius":15,"charge":150}]'::jsonb;
