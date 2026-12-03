drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.handle_updated_at();

create or replace function public.prevent_profile_privilege_changes()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.id <> old.id
     or new.account_status <> old.account_status
     or new.role <> old.role
     or new.username <> old.username
     or new.username_normalized <> old.username_normalized then
    raise exception 'profile identity and privileges cannot be changed';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_privileges on public.profiles;
create trigger profiles_protect_privileges
before update on public.profiles
for each row execute function public.prevent_profile_privilege_changes();
