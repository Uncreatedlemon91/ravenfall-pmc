-- Bellum is round-based: the map situation isn't known before an op, so the
-- five-paragraph OPORD is dropped. Ops keep an optional short note for
-- practical details (muster time, server, comms channel).
alter table public.operations
  drop column situation,
  drop column mission,
  drop column execution,
  drop column sustainment,
  drop column command_signal,
  add column notes text constraint notes_length check (notes is null or char_length(notes) <= 2000);
