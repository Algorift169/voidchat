create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  room_name varchar(60) not null,
  room_code varchar(64) not null unique,
  room_avatar_url text,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique (room_id, user_id)
);

-- Room message bodies are intentionally stored only in IndexedDB.
