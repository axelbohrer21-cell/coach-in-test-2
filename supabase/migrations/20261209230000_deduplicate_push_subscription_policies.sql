-- The ALL policy already applies the same per-user predicate to SELECT, INSERT,
-- UPDATE and DELETE. These three operation-specific policies duplicate it exactly.
-- Removing only the duplicates preserves the effective RLS access rules.
drop policy if exists "Users can register their own push subscriptions" on public.push_subscriptions;
drop policy if exists "Users can read their own push subscriptions" on public.push_subscriptions;
drop policy if exists "Users can refresh their own push subscriptions" on public.push_subscriptions;
