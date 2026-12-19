-- Reconcile Coach A's confirmed court counts. Keep history intact:
-- only future extra parallel series are deactivated/cancelled.
update public.group_course_series
set active = false
where id in (
  '26d08cd3-8079-482e-a6c4-d5daff6bc63a',
  'e1f43446-e04b-455e-bd9b-ace4ed72b735',
  'b0c4fe49-d0ff-48b7-a331-0517e86adabc',
  '41100ff5-dba8-4d5e-b25f-51f415d8e3ec',
  '020f7fc0-71d0-448c-a7bc-47a362a4ddaf',
  'f5ccb002-280a-4581-9176-6e0e36b74be9',
  '08085ff8-5d4f-4364-a614-ae5cd97064da'
);

update public.group_sessions
set status = 'cancelled'
where series_id in (
  '26d08cd3-8079-482e-a6c4-d5daff6bc63a',
  'e1f43446-e04b-455e-bd9b-ace4ed72b735',
  'b0c4fe49-d0ff-48b7-a331-0517e86adabc',
  '41100ff5-dba8-4d5e-b25f-51f415d8e3ec',
  '020f7fc0-71d0-448c-a7bc-47a362a4ddaf',
  'f5ccb002-280a-4581-9176-6e0e36b74be9',
  '08085ff8-5d4f-4364-a614-ae5cd97064da'
)
and session_date >= date '2026-12-05'
and status = 'scheduled';

-- Friday Coach A is split into two exact blocks, both using two courts.
update public.group_course_series
set start_time = time '17:30:00', end_time = time '18:30:00', court_count = 1
where id in (
  '55e5cc9e-c62e-439e-84d4-c3d55e18db61',
  '246e5f03-2f8a-430f-966e-a76591d2acb5'
);
update public.group_sessions
set start_time = time '17:30:00', end_time = time '18:30:00', court_count = 1
where series_id in (
  '55e5cc9e-c62e-439e-84d4-c3d55e18db61',
  '246e5f03-2f8a-430f-966e-a76591d2acb5'
)
and session_date >= date '2026-12-05' and status = 'scheduled';

update public.group_course_series
set start_time = time '18:30:00', end_time = time '20:00:00', court_count = 1
where id in (
  '3d09dc4a-b1c7-4a08-80d2-f3998d21ef3d',
  '1d562fcd-433d-458a-8fbd-3f32171b8f84'
);
update public.group_sessions
set start_time = time '18:30:00', end_time = time '20:00:00', court_count = 1
where series_id in (
  '3d09dc4a-b1c7-4a08-80d2-f3998d21ef3d',
  '1d562fcd-433d-458a-8fbd-3f32171b8f84'
)
and session_date >= date '2026-12-05' and status = 'scheduled';

-- Margaux's Saturday 09:30–11:00 collective uses two courts.
update public.group_course_series
set court_count = 2
where id = 'fb766dbf-9f5f-44c0-bb48-ed6ca7c579f3';
update public.group_sessions
set court_count = 2
where series_id = 'fb766dbf-9f5f-44c0-bb48-ed6ca7c579f3'
  and session_date >= date '2026-12-05'
  and status = 'scheduled';

-- Keep the occupancy index in sync with the authoritative group sessions.
update public.shared_court_occupancy o
set start_time = g.start_time,
    end_time = g.end_time,
    court_count = g.court_count,
    shared_activity_id = g.shared_activity_id,
    audience = g.audience,
    status = g.status
from public.group_sessions g
where o.source_kind = 'group_session'
  and o.source_id = g.id
  and g.session_date >= date '2026-12-05'
  and (
    o.start_time is distinct from g.start_time
    or o.end_time is distinct from g.end_time
    or o.court_count is distinct from g.court_count
    or o.shared_activity_id is distinct from g.shared_activity_id
    or o.audience is distinct from g.audience
    or o.status is distinct from g.status
  );
