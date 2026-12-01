-- =============================================================================
-- Dados iniciais: grade do mock "Agenda academia".
-- RN-04: são EXEMPLOS. Substitua pela grade real da academia antes de usar.
-- Pode rodar mais de uma vez (idempotente).
-- =============================================================================

-- Local padrão (o admin cadastra outros em Gestão → Locais).
insert into public.locations (name) values ('MV Trainer') on conflict do nothing;

insert into public.modalities (id, name, color, capacity, duration_min, sort_order, location_id)
select v.id, v.name, v.color, v.capacity, v.duration_min, v.sort_order,
       (select id from public.locations where lower(name) = 'mv trainer')
from (values
  ('func', 'Funcional',  '#22c55e', 15, 50, 1),
  ('musc', 'Musculação', '#0a0a0a', 20, 60, 2),
  ('hib',  'Híbrido',    '#15803d', 12, 60, 3),
  ('hiit', 'HIIT',       '#65a30d', 16, 45, 4)
) as v (id, name, color, capacity, duration_min, sort_order)
on conflict (id) do update set
  name = excluded.name,
  color = excluded.color,
  capacity = excluded.capacity,
  duration_min = excluded.duration_min,
  sort_order = excluded.sort_order,
  location_id = excluded.location_id;

-- Segunda a sexta (weekday 1..5)
insert into public.schedule_templates (weekday, start_time, modality_id)
select d.weekday, g.start_time::time, g.modality_id
from generate_series(1, 5) as d (weekday)
cross join (values
  ('06:00', 'musc'),
  ('07:00', 'func'),
  ('08:00', 'hib'),
  ('12:00', 'musc'),
  ('17:00', 'func'),
  ('18:00', 'hib'),
  ('19:00', 'musc'),
  ('20:00', 'func')
) as g (start_time, modality_id)
on conflict (weekday, start_time, modality_id) do nothing;

-- Sábado (weekday 6): só HIIT. Domingo: fechado.
insert into public.schedule_templates (weekday, start_time, modality_id) values
  (6, '08:00', 'hiit'),
  (6, '09:00', 'hiit'),
  (6, '10:00', 'hiit')
on conflict (weekday, start_time, modality_id) do nothing;
