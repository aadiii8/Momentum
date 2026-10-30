create table public.user_settings (
  user_id uuid primary key,
  display_name text,
  idle_threshold_minutes int not null default 5,
  track_titles boolean not null default true,
  track_urls boolean not null default false,
  tracking_paused boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  name text not null,
  color text not null default 'slate',
  counts_focus boolean not null default false,
  is_system boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
create table public.classification_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  match_type text not null check (match_type in ('domain','app_name','url_pattern','title_pattern')),
  pattern text not null,
  category_id uuid references public.categories(id) on delete cascade,
  exclude boolean not null default false,
  priority int not null default 0,
  created_at timestamptz not null default now()
);
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  kind text not null check (kind in ('browser','desktop')),
  name text not null,
  token_hash text not null unique,
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  title text not null,
  description text,
  horizon text not null default 'month' check (horizon in ('week','month','year','five_year')),
  target_date date,
  progress int not null default 0 check (progress between 0 and 100),
  status text not null default 'active' check (status in ('active','done','dropped')),
  created_at timestamptz not null default now()
);
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  title text not null,
  description text,
  status text not null default 'inbox' check (status in ('inbox','planned','in_progress','done','cancelled')),
  priority text not null default 'medium' check (priority in ('low','medium','high','urgent')),
  due_date date,
  planned_minutes int,
  tags text[] not null default '{}',
  goal_id uuid references public.goals(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.activity_segments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  device_id uuid references public.devices(id) on delete set null,
  source text not null check (source in ('browser','desktop','manual')),
  state text not null default 'active' check (state in ('active','idle','sleep','paused')),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  app_name text,
  domain text,
  url text,
  title text,
  category_id uuid references public.categories(id) on delete set null,
  task_id uuid references public.tasks(id) on delete set null,
  notes text,
  edited boolean not null default false,
  created_at timestamptz not null default now(),
  check (ended_at > started_at)
);
create unique index activity_dedupe on public.activity_segments (device_id, started_at) where device_id is not null;
create index activity_user_time on public.activity_segments (user_id, started_at);
create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  name text not null,
  target_per_week int not null default 7 check (target_per_week between 1 and 7),
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.habit_logs (
  habit_id uuid not null references public.habits(id) on delete cascade,
  user_id uuid not null,
  day date not null,
  primary key (habit_id, day)
);

do $$ declare t text; begin
  foreach t in array array['user_settings','categories','classification_rules','devices','goals','tasks','activity_segments','habits','habit_logs'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
  end loop;
end $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.user_settings (user_id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email,'@',1)))
  on conflict do nothing;
  insert into public.categories (user_id, name, color, counts_focus, is_system, sort) values
    (new.id,'Deep Work','emerald',true,false,1),
    (new.id,'Coding','sky',true,false,2),
    (new.id,'Learning','amber',true,false,3),
    (new.id,'Research','teal',true,false,4),
    (new.id,'Communication','violet',false,false,5),
    (new.id,'Entertainment','rose',false,false,6),
    (new.id,'Social Media','pink',false,false,7),
    (new.id,'Personal','lime',false,false,8),
    (new.id,'Break','stone',false,false,9),
    (new.id,'Unclassified','slate',false,true,10)
  on conflict do nothing;
  insert into public.classification_rules (user_id, match_type, pattern, category_id)
  select new.id, 'domain', d.pattern, c.id from (values
    ('github.com','Coding'),('leetcode.com','Learning'),('stackoverflow.com','Research'),
    ('developer.mozilla.org','Learning'),('youtube.com','Entertainment'),('instagram.com','Social Media'),
    ('x.com','Social Media'),('reddit.com','Social Media'),('mail.google.com','Communication'),
    ('discord.com','Communication'),('netflix.com','Entertainment'),('chatgpt.com','Research')
  ) as d(pattern, cat) join public.categories c on c.user_id = new.id and c.name = d.cat;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();