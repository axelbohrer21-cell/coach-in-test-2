-- Allow each authenticated account to register and refresh only its own push devices.
alter table public.push_subscriptions enable row level security;

drop policy if exists "Users can read their own push subscriptions" on public.push_subscriptions;
create policy "Users can read their own push subscriptions"
on public.push_subscriptions for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Users can register their own push subscriptions" on public.push_subscriptions;
create policy "Users can register their own push subscriptions"
on public.push_subscriptions for insert to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists "Users can refresh their own push subscriptions" on public.push_subscriptions;
create policy "Users can refresh their own push subscriptions"
on public.push_subscriptions for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
