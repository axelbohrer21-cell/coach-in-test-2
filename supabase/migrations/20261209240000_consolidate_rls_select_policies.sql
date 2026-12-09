-- Consolidate permissive SELECT policies without changing effective access.
-- Where a table previously had an ALL coach policy plus a player SELECT policy,
-- split the coach ALL policy into command-specific write policies and one combined
-- SELECT predicate. USING/WITH CHECK expressions are preserved verbatim in meaning.

-- booking_requests: coach sees own requests; player sees own requests.
drop policy if exists booking_coach_select on public.booking_requests;
drop policy if exists booking_player_select on public.booking_requests;
drop policy if exists booking_requests_select_coach_or_player on public.booking_requests;
create policy booking_requests_select_coach_or_player
on public.booking_requests for select to authenticated
using (
  ((coach_id = (select auth.uid())) and private.is_coach())
  or (player_id = (select auth.uid()))
);

-- player_access_requests: recipient coach or originating player.
drop policy if exists access_request_coach_select on public.player_access_requests;
drop policy if exists access_request_player_select on public.player_access_requests;
drop policy if exists player_access_requests_select_coach_or_player on public.player_access_requests;
create policy player_access_requests_select_coach_or_player
on public.player_access_requests for select to authenticated
using (
  exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'coach'
      and p.archived_at is null
      and lower(p.email) = lower(player_access_requests.coach_email)
  )
  or (player_id = (select auth.uid()))
);

-- profiles: preserve admin, pending-invitation, self and linked coach/player reads.
drop policy if exists profiles_admin_select_coaches on public.profiles;
drop policy if exists profiles_select_invitation_participant on public.profiles;
drop policy if exists profiles_select_self_or_linked_player on public.profiles;
drop policy if exists profiles_select_authorized_participants on public.profiles;
create policy profiles_select_authorized_participants
on public.profiles for select to authenticated
using (
  (private.is_admin() and profiles.role = 'coach')
  or (
    private.is_coach()
    and exists (
      select 1 from public.coach_player_invitations i
      where i.invited_coach_id = (select auth.uid())
        and i.status = 'pending'
        and (i.player_id = profiles.id or i.inviter_coach_id = profiles.id)
    )
  )
  or (
    profiles.id = (select auth.uid())
    or (
      profiles.role = 'player'
      and profiles.archived_at is null
      and (
        exists (
          select 1 from public.coach_players cp
          where cp.coach_id = (select auth.uid())
            and cp.player_id = profiles.id
        )
        or exists (
          select 1 from public.booking_requests b
          where b.coach_id = (select auth.uid())
            and b.player_id = profiles.id
            and b.status = 'pending'
        )
      )
    )
    or (
      profiles.role = 'coach'
      and (
        exists (
          select 1 from public.coach_players cp
          where cp.player_id = (select auth.uid())
            and cp.coach_id = profiles.id
        )
        or exists (
          select 1 from public.training_sessions s
          where s.player_id = (select auth.uid())
            and s.created_by = profiles.id
        )
        or exists (
          select 1 from public.evaluations e
          where e.player_id = (select auth.uid())
            and e.created_by = profiles.id
        )
      )
    )
  )
);

-- coach_weekly_availability: one combined read policy; coach-only writes remain.
drop policy if exists coach_weekly_availability_owner_all on public.coach_weekly_availability;
drop policy if exists coach_weekly_availability_player_read on public.coach_weekly_availability;
drop policy if exists coach_weekly_availability_select_coach_or_linked_player on public.coach_weekly_availability;
create policy coach_weekly_availability_select_coach_or_linked_player
on public.coach_weekly_availability for select to authenticated
using (
  ((coach_id = (select auth.uid())) and private.is_coach())
  or (
    active
    and private.is_player()
    and exists (
      select 1 from public.coach_players cp
      where cp.coach_id = coach_weekly_availability.coach_id
        and cp.player_id = (select auth.uid())
    )
  )
);
drop policy if exists coach_weekly_availability_coach_insert on public.coach_weekly_availability;
create policy coach_weekly_availability_coach_insert
on public.coach_weekly_availability for insert to authenticated
with check ((coach_id = (select auth.uid())) and private.is_coach());
drop policy if exists coach_weekly_availability_coach_update on public.coach_weekly_availability;
create policy coach_weekly_availability_coach_update
on public.coach_weekly_availability for update to authenticated
using ((coach_id = (select auth.uid())) and private.is_coach())
with check ((coach_id = (select auth.uid())) and private.is_coach());
drop policy if exists coach_weekly_availability_coach_delete on public.coach_weekly_availability;
create policy coach_weekly_availability_coach_delete
on public.coach_weekly_availability for delete to authenticated
using ((coach_id = (select auth.uid())) and private.is_coach());

-- evaluation_criteria: keep coach CRUD limited to their own evaluations and linked players.
drop policy if exists evaluation_criteria_coach_own_all on public.evaluation_criteria;
drop policy if exists evaluation_criteria_player_select on public.evaluation_criteria;
drop policy if exists evaluation_criteria_select_coach_or_player on public.evaluation_criteria;
create policy evaluation_criteria_select_coach_or_player
on public.evaluation_criteria for select to authenticated
using (
  (
    private.is_coach()
    and exists (
      select 1
      from public.evaluations e
      join public.coach_players cp on cp.player_id = e.player_id
      where e.id = evaluation_criteria.evaluation_id
        and e.created_by = (select auth.uid())
        and cp.coach_id = (select auth.uid())
    )
  )
  or exists (
    select 1 from public.player_evaluations pe
    where pe.id = evaluation_criteria.evaluation_id
  )
);
drop policy if exists evaluation_criteria_coach_insert on public.evaluation_criteria;
create policy evaluation_criteria_coach_insert
on public.evaluation_criteria for insert to authenticated
with check (
  private.is_coach()
  and exists (
    select 1
    from public.evaluations e
    join public.coach_players cp on cp.player_id = e.player_id
    where e.id = evaluation_criteria.evaluation_id
      and e.created_by = (select auth.uid())
      and cp.coach_id = (select auth.uid())
  )
);
drop policy if exists evaluation_criteria_coach_update on public.evaluation_criteria;
create policy evaluation_criteria_coach_update
on public.evaluation_criteria for update to authenticated
using (
  private.is_coach()
  and exists (
    select 1
    from public.evaluations e
    join public.coach_players cp on cp.player_id = e.player_id
    where e.id = evaluation_criteria.evaluation_id
      and e.created_by = (select auth.uid())
      and cp.coach_id = (select auth.uid())
  )
)
with check (
  private.is_coach()
  and exists (
    select 1
    from public.evaluations e
    join public.coach_players cp on cp.player_id = e.player_id
    where e.id = evaluation_criteria.evaluation_id
      and e.created_by = (select auth.uid())
      and cp.coach_id = (select auth.uid())
  )
);
drop policy if exists evaluation_criteria_coach_delete on public.evaluation_criteria;
create policy evaluation_criteria_coach_delete
on public.evaluation_criteria for delete to authenticated
using (
  private.is_coach()
  and exists (
    select 1
    from public.evaluations e
    join public.coach_players cp on cp.player_id = e.player_id
    where e.id = evaluation_criteria.evaluation_id
      and e.created_by = (select auth.uid())
      and cp.coach_id = (select auth.uid())
  )
);

-- player_achievements: coach writes own achievements; player reads own achievements.
drop policy if exists player_achievements_coach_own_all on public.player_achievements;
drop policy if exists achievements_player_select on public.player_achievements;
drop policy if exists player_achievements_select_coach_or_player on public.player_achievements;
create policy player_achievements_select_coach_or_player
on public.player_achievements for select to authenticated
using (
  (
    private.is_coach()
    and coach_id = (select auth.uid())
    and exists (
      select 1 from public.coach_players cp
      where cp.coach_id = (select auth.uid())
        and cp.player_id = player_achievements.player_id
    )
  )
  or (player_id = (select auth.uid()))
);
drop policy if exists player_achievements_coach_insert on public.player_achievements;
create policy player_achievements_coach_insert
on public.player_achievements for insert to authenticated
with check (
  private.is_coach()
  and coach_id = (select auth.uid())
  and exists (
    select 1 from public.coach_players cp
    where cp.coach_id = (select auth.uid())
      and cp.player_id = player_achievements.player_id
  )
);
drop policy if exists player_achievements_coach_update on public.player_achievements;
create policy player_achievements_coach_update
on public.player_achievements for update to authenticated
using (
  private.is_coach()
  and coach_id = (select auth.uid())
  and exists (
    select 1 from public.coach_players cp
    where cp.coach_id = (select auth.uid())
      and cp.player_id = player_achievements.player_id
  )
)
with check (
  private.is_coach()
  and coach_id = (select auth.uid())
  and exists (
    select 1 from public.coach_players cp
    where cp.coach_id = (select auth.uid())
      and cp.player_id = player_achievements.player_id
  )
);
drop policy if exists player_achievements_coach_delete on public.player_achievements;
create policy player_achievements_coach_delete
on public.player_achievements for delete to authenticated
using (
  private.is_coach()
  and coach_id = (select auth.uid())
  and exists (
    select 1 from public.coach_players cp
    where cp.coach_id = (select auth.uid())
      and cp.player_id = player_achievements.player_id
  )
);

-- player_challenges: coach writes own challenges; player reads own challenges.
drop policy if exists player_challenges_coach_own_all on public.player_challenges;
drop policy if exists challenges_player_select on public.player_challenges;
drop policy if exists player_challenges_select_coach_or_player on public.player_challenges;
create policy player_challenges_select_coach_or_player
on public.player_challenges for select to authenticated
using (
  (
    private.is_coach()
    and coach_id = (select auth.uid())
    and exists (
      select 1 from public.coach_players cp
      where cp.coach_id = (select auth.uid())
        and cp.player_id = player_challenges.player_id
    )
  )
  or (player_id = (select auth.uid()))
);
drop policy if exists player_challenges_coach_insert on public.player_challenges;
create policy player_challenges_coach_insert
on public.player_challenges for insert to authenticated
with check (
  private.is_coach()
  and coach_id = (select auth.uid())
  and exists (
    select 1 from public.coach_players cp
    where cp.coach_id = (select auth.uid())
      and cp.player_id = player_challenges.player_id
  )
);
drop policy if exists player_challenges_coach_update on public.player_challenges;
create policy player_challenges_coach_update
on public.player_challenges for update to authenticated
using (
  private.is_coach()
  and coach_id = (select auth.uid())
  and exists (
    select 1 from public.coach_players cp
    where cp.coach_id = (select auth.uid())
      and cp.player_id = player_challenges.player_id
  )
)
with check (
  private.is_coach()
  and coach_id = (select auth.uid())
  and exists (
    select 1 from public.coach_players cp
    where cp.coach_id = (select auth.uid())
      and cp.player_id = player_challenges.player_id
  )
);
drop policy if exists player_challenges_coach_delete on public.player_challenges;
create policy player_challenges_coach_delete
on public.player_challenges for delete to authenticated
using (
  private.is_coach()
  and coach_id = (select auth.uid())
  and exists (
    select 1 from public.coach_players cp
    where cp.coach_id = (select auth.uid())
      and cp.player_id = player_challenges.player_id
  )
);
