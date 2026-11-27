-- =============================================================================
-- Dados iniciais: grade do mock "Agenda academia".
-- RN-04: são EXEMPLOS. Substitua pela grade real da academia antes de usar.
-- Pode rodar mais de uma vez (idempotente).
-- =============================================================================

insert into public.modalities (id, name, color, capacity, coach, room, duration_min, sort_order) values
  ('func', 'Funcional',  '#22c55e', 15, 'Prof. Ana',   'Sala Funcional',    50, 1),
  ('musc', 'Musculação', '#0a0a0a', 20, 'Prof. Bruno', 'Salão de pesos',    60, 2),
  ('hib',  'Híbrido',    '#15803d', 12, 'Prof. Carla', 'Salão + Funcional', 60, 3),
  ('hiit', 'HIIT',       '#65a30d', 16, 'Prof. Diego', 'Sala Funcional',    45, 4)
on conflict (id) do update set
  name = excluded.name,
  color = excluded.color,
  capacity = excluded.capacity,
  coach = excluded.coach,
  room = excluded.room,
  duration_min = excluded.duration_min,
  sort_order = excluded.sort_order;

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
