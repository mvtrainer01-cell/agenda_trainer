-- =============================================================================
-- Grade real da MV Trainer (enviada pelo cliente).
--
-- Cria o local "MV Trainer", as 4 modalidades e os horários fixos da semana,
-- e já gera as aulas da janela de agendamento.
-- Segunda a sexta: Funcional, Funcional Soccer e Musculação. Sábado: só HIIT.
-- Domingo: sem aula.
-- Pode rodar mais de uma vez: o que já existe não é duplicado.
--
-- Como rodar: Supabase → SQL Editor → cole tudo → Run.
-- =============================================================================

begin;

-- 1. Local
insert into public.locations (name) values ('MV Trainer') on conflict do nothing;

-- 2. Modalidades (vagas, duração, cor e local padrão)
insert into public.modalities (id, name, color, capacity, duration_min, sort_order, location_id, active)
select v.id, v.name, v.color, v.capacity, v.duration_min, v.sort_order,
       (select id from public.locations where lower(name) = 'mv trainer'), true
from (values
  ('func',   'Funcional',        '#0a0a0a', 18, 60, 1),   -- preto
  ('soccer', 'Funcional Soccer', '#22c55e', 15, 60, 2),   -- verde
  ('musc',   'Musculação',       '#ffffff', 10, 60, 3),   -- branco
  ('hiit',   'HIIT',             '#65a30d', 18, 30, 4)    -- cor não informada: verde-limão
) as v (id, name, color, capacity, duration_min, sort_order)
on conflict (id) do update set
  name         = excluded.name,
  color        = excluded.color,
  capacity     = excluded.capacity,
  duration_min = excluded.duration_min,
  sort_order   = excluded.sort_order,
  location_id  = excluded.location_id,
  active       = true;

-- 3. Grade semanal (weekday: 1 = segunda ... 6 = sábado, 7 = domingo)
insert into public.schedule_templates (weekday, start_time, modality_id)
select g.weekday, g.start_time::time, g.modality_id
from (
  -- Funcional: 06, 07, 08, 16, 17 e 20h de segunda a sexta
  select d as weekday, h as start_time, 'func' as modality_id
  from unnest(array[1,2,3,4,5]) d, unnest(array['06:00','07:00','08:00','16:00','17:00','20:00']) h
  union all
  -- Funcional: 18h terça e quinta
  select d, '18:00', 'func' from unnest(array[2,4]) d
  union all
  -- Funcional: 19h segunda, quarta e sexta
  select d, '19:00', 'func' from unnest(array[1,3,5]) d
  union all
  -- Funcional Soccer: 09h todos os dias úteis (segunda a sexta)
  select d, '09:00', 'soccer' from unnest(array[1,2,3,4,5]) d
  union all
  -- Funcional Soccer: 18h segunda, quarta e sexta
  select d, '18:00', 'soccer' from unnest(array[1,3,5]) d
  union all
  -- Funcional Soccer: 19h terça e quinta
  select d, '19:00', 'soccer' from unnest(array[2,4]) d
  union all
  -- Musculação: aulas de 1h das 06 às 11 e das 15 às 21, segunda a sexta
  select d, h, 'musc'
  from unnest(array[1,2,3,4,5]) d,
       unnest(array['06:00','07:00','08:00','09:00','10:00',
                    '15:00','16:00','17:00','18:00','19:00','20:00']) h
  union all
  -- HIIT: sábado 07:00 e 07:30 (30 min)
  select 6, h, 'hiit' from unnest(array['07:00','07:30']) h
) as g
on conflict (weekday, start_time, modality_id) do nothing;

-- 4. Gera as aulas da janela de agendamento
select public.ensure_class_sessions(public.booking_window_start(), public.booking_window_end());

commit;

-- Conferência: horários por modalidade (esperado: Funcional 35, Soccer 10, Musculação 55, HIIT 2)
select m.name as modalidade, m.capacity as vagas, m.duration_min as minutos, m.color as cor,
       count(t.id) as horarios_na_grade,
       (select count(*) from public.class_sessions s where s.modality_id = m.id) as aulas_geradas
from public.modalities m
left join public.schedule_templates t on t.modality_id = m.id
group by m.id order by m.sort_order;
