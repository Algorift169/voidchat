create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username varchar(24) not null,
  username_normalized varchar(24) not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  account_status varchar(20) not null default 'active',
  role varchar(20) not null default 'member'
);

create table if not exists public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  name varchar(50) not null unique,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms(id),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content varchar(2000) not null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  is_deleted boolean not null default false
);

create table if not exists public.message_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason varchar(500) not null,
  status varchar(20) not null default 'pending',
  created_at timestamptz not null default now(),
  unique (message_id, reporter_id)
);
