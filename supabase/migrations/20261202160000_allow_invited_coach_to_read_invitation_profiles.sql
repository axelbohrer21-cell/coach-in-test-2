-- Allow only the invited coach to read the two profiles needed to
-- understand a pending coach-to-player invitation.
-- This does not grant access to unrelated profiles or player training data.

drop policy if exists profiles_select_invitation_participant on public.profiles;

create policy profiles_select_invitation_participant
on public.profiles
for select
to authenticated
using (
  private.is_coach()
  and exists (
    select 1
    from public.coach_player_invitations i
    where i.invited_coach_id = (select auth.uid())
      and i.status = 'pending'
      and (
        i.player_id = profiles.id
        or i.inviter_coach_id = profiles.id
      )
  )
);

comment on policy profiles_select_invitation_participant on public.profiles is
  'An invited coach can read only the player and inviting coach profiles for their own pending invitation.';
