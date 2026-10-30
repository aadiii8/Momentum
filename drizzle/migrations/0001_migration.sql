drop index if exists public.activity_dedupe;
alter table public.activity_segments add constraint activity_segments_device_start_key unique (device_id, started_at);