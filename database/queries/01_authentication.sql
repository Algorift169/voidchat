-- Register-related profile retrieval
select id, username, username_normalized, created_at, account_status
from public.profiles
order by created_at desc;

-- Case-insensitive identity lookup demonstration
select * from public.profiles
where username_normalized = lower('Alice');

-- Trigger timestamp demonstration: execute only on a disposable test profile update
-- update public.profiles set username = username where id = auth.uid();
