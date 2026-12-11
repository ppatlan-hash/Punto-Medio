-- Pega esto en Supabase → SQL Editor → New query → Run

create table if not exists public.negociaciones (
  id uuid primary key default gen_random_uuid(),
  titulo text not null,
  analisis jsonb not null,
  creado_en timestamptz not null default now()
);

alter table public.negociaciones enable row level security;

-- Para el hackatón (sin login): cualquiera con la liga puede leer y guardar.
-- Por eso la app guarda solo el análisis y nunca el texto original.
create policy "lectura publica" on public.negociaciones for select using (true);
create policy "insercion publica" on public.negociaciones for insert with check (true);
