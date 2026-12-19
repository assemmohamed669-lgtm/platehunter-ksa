-- ═══════════════════════════════════════════════════════════════════════════
-- 👥👥 أكتر من مسئول للمجموعة (المالك ٢٠ ديسمبر ٢٠٢٦):
--   «اقدر اخلي مثلا 2 مسئولين ل مجموعه واحد يعني اللي اختارهم ك مسئولين يبقي ليهم الصلاحيه بتاع المسئول»
-- شغّله مرة واحدة في Supabase → SQL Editor. آمن لو اتشغّل مرتين.
--
--   • group_settings.co_leader_ids — المسئولين التانيين (فاضي لكل المجموعات ⇒ **مفيش أي حاجة بتتغيّر** لحد ما
--     السوبر أدمن يختار مسئول تاني من صفحة المجموعات).
--   • المسئول التاني بياخد **كل** صلاحيات المسئول في مجموعته هو بس: «السجلات للمسئول بس»، «إشعار المطلوب للمسئول
--     بس»، تقرير النشاط وشغل الأعضاء، الأقفال مابتتطبّقش عليه، ورفع/استبدال/مسح ملف داتا وتشييك المجموعة
--     (الملف واحد لكل مجموعة ⇒ آخر واحد رفع يكسب — قرار المالك).
--   • المسئول الأساسي (leader_id) لازم يبقى موجود — من غيره المسئولين التانيين مالهمش صلاحية.
--
-- الدوال اللي بتتعاد هنا = آخر نسخة شغّالة من كل واحدة بالحرف، والفرق الوحيد: «أنا المسئول؟» بقت
-- public.is_leader_of(المجموعة، المندوب) بدل leader_id = المندوب. الاختبار (__tests__/coLeadersSql.test.ts)
-- بيقارن كل مندوب قبل/بعد على كل الملفات دي ولازم يطلع نفس النتيجة.
-- ═══════════════════════════════════════════════════════════════════════════

alter table public.group_settings
  add column if not exists co_leader_ids uuid[] not null default '{}';

-- ── المندوب ده مسئول المجموعة دي؟ (الأساسي أو واحد من التانيين) ──────────────────────────────
-- للدوال اللي جوّه السيرفر بس — المندوب مايقدرش يسأل عن مجموعات غيره.
create or replace function public.is_leader_of(p_team text, p_uid uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce((
    select g.leader_id is not null and (g.leader_id = p_uid or p_uid = any(coalesce(g.co_leader_ids, '{}')))
    from public.group_settings g where g.team = p_team
  ), false)
$$;
revoke execute on function public.is_leader_of(text, uuid) from public, anon, authenticated;

-- أنا مسئول المجموعة دي؟ (لقواعد القراءة اللي بتشتغل بصلاحية المندوب نفسه)
create or replace function public.i_lead_team(p_team text) returns boolean
  language sql stable security definer set search_path = public as $$
  select public.is_leader_of(p_team, (select auth.uid()))
$$;
revoke execute on function public.i_lead_team(text) from public, anon;
grant execute on function public.i_lead_team(text) to authenticated;

-- ── ملف داتا / تشييك المجموعة (كل سياسات الجدول والتخزين بتعدّي على الدالتين دول) ─────────────
create or replace function public.is_team_leader() returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce((
    select g.shared_data_enabled and public.is_leader_of(g.team, (select auth.uid()))
    from public.group_settings g
    where g.team = (select p.team from public.profiles p where p.id = (select auth.uid()))
  ), false)
$$;
grant execute on function public.is_team_leader() to authenticated;

create or replace function public.is_team_check_leader() returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce((
    select g.shared_check_enabled and public.is_leader_of(g.team, (select auth.uid()))
    from public.group_settings g
    where g.team = (select p.team from public.profiles p where p.id = (select auth.uid()))
  ), false)
$$;
grant execute on function public.is_team_check_leader() to authenticated;

-- ── أشوف سجلات باقي مجموعتي الحالية؟ (multi-group-2-functions.sql) ───────────────────────────
create or replace function public.my_team_sees_all() returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when coalesce(g.records_leader_only, false) then (public.is_leader_of(p.team, p.id) or p.role = 'admin')
                else coalesce(g.share_records_enabled, true) end
    from public.profiles p
    left join public.group_settings g on g.team = p.team
    where p.id = (select auth.uid()) and p.team is not null
  ), false)
$$;
grant execute on function public.my_team_sees_all() to authenticated;

-- ── السجلات مقفولة على المندوب ده في المجموعة دي؟ (multi-group-4-add.sql) ─────────────────────
create or replace function public.records_locked_for(p_agent uuid, p_team text) returns boolean
  language sql stable security definer set search_path = public as $$
  select coalesce((
    select g.lock_member_records and g.leader_id is not null and not public.is_leader_of(p_team, p_agent)
    from public.group_settings g where g.team = p_team
  ), false)
  and coalesce((select p.role <> 'admin' from public.profiles p where p.id = p_agent), true)
$$;
revoke execute on function public.records_locked_for(uuid, text) from public, anon, authenticated;

-- ── المجموعات اللي بشوف فيها سجلات الكل + اللي بتدخل فرزي (multi-group-5-sort-all.sql) ──────────
create or replace function public.my_record_teams() returns setof text
  language sql stable security definer set search_path = public as $$
  select tm.team
  from public.team_members tm
  join public.profiles me on me.id = (select auth.uid())
  left join public.group_settings g on g.team = tm.team
  where tm.agent_id = me.id
    and (case when coalesce(g.records_leader_only, false) then coalesce(public.is_leader_of(tm.team, me.id) or me.role = 'admin', false)
              else coalesce(g.share_records_enabled, true) end)
$$;
grant execute on function public.my_record_teams() to authenticated;

create or replace function public.my_sort_teams() returns setof text
  language sql stable security definer set search_path = public as $$
  select t.team from public.my_record_teams() as t(team)
  where not exists (
    select 1 from public.group_settings g, public.profiles me
    where g.team = t.team and me.id = (select auth.uid())
      and g.leader_id is not null and not public.is_leader_of(g.team, me.id) and me.role <> 'admin'
      and (coalesce(g.lock_member_sort, false) or coalesce(g.lock_member_records, false))
  )
$$;
grant execute on function public.my_sort_teams() to authenticated;

-- ── لقطات المطلوب (group-leader-page.sql) — «للمسئول بس» ⇒ المسئولين كلهم ─────────────────────
drop policy if exists "read own team finds" on public.group_finds;
create policy "read own team finds" on public.group_finds for select to authenticated
  using (
    team in (select tm.team from public.team_members tm where tm.agent_id = (select auth.uid()))
    and (
      finder_id = (select auth.uid())
      or (
        select case
          when coalesce(g.finds_leader_only, false) then public.i_lead_team(g.team)
          when g.notify_member_ids is not null then (select auth.uid()) = any(g.notify_member_ids)
          else true
        end
        from public.group_settings g where g.team = group_finds.team
      )
      or not exists (select 1 from public.group_settings g where g.team = group_finds.team)
    )
  );

-- ── تقرير النشاط (group-activity.sql + group-leader-page.sql) ───────────────────────────────
create or replace function public.my_team_daily_activity(p_days int default 14)
returns table (
  agent_id uuid, username text, day date,
  cars bigint, wanted bigint, first_at timestamptz, last_at timestamptz
)
language sql stable security definer set search_path = public
as $$
  with lead as (select g.activity_report_enabled from public.group_settings g where g.team = public.my_team())
  select
    fc.agent_id,
    coalesce(p.username, '؟') as username,
    (fc.checked_at at time zone 'Asia/Riyadh')::date as day,
    count(*) as cars,
    count(*) filter (where fc.extra is not null and jsonb_typeof(fc.extra::jsonb) = 'object' and fc.extra::jsonb <> '{}'::jsonb) as wanted,
    min(fc.checked_at) as first_at,
    max(fc.checked_at) as last_at
  from public.field_checks fc
  join public.profiles p on p.id = fc.agent_id
  where ( ( public.is_leader_of(public.my_team(), (select auth.uid())) and coalesce((select activity_report_enabled from lead), false) ) or public.is_group_admin() )
    and fc.agent_id in (select public.my_team_member_ids())
    and fc.checked_at >= (now() - make_interval(days => greatest(p_days, 1)))
  group by fc.agent_id, p.username, (fc.checked_at at time zone 'Asia/Riyadh')::date
  order by day desc, cars desc;
$$;
grant execute on function public.my_team_daily_activity(int) to authenticated;
revoke execute on function public.my_team_daily_activity(int) from anon;

create or replace function public.my_team_member_status()
returns table (
  agent_id uuid, username text,
  last_seen timestamptz, last_lat double precision, last_lng double precision, last_loc_at timestamptz,
  cars_today bigint, cars_7d bigint, cars_30d bigint, wanted_30d bigint, active_days_30d bigint
)
language sql stable security definer set search_path = public
as $$
  with lead as (select g.activity_report_enabled from public.group_settings g where g.team = public.my_team()),
  allowed as (select ( ( public.is_leader_of(public.my_team(), (select auth.uid())) and coalesce((select activity_report_enabled from lead), false) ) or public.is_group_admin()) as ok),
  members as (
    select p.id, p.username, p.last_seen, p.last_lat, p.last_lng, p.last_loc_at
    from public.profiles p
    where (select ok from allowed) and p.id in (select public.my_team_member_ids())
  ),
  agg as (
    select fc.agent_id,
      count(*) filter (where (fc.checked_at at time zone 'Asia/Riyadh')::date = (now() at time zone 'Asia/Riyadh')::date) as cars_today,
      count(*) filter (where fc.checked_at >= (now() - interval '7 days'))  as cars_7d,
      count(*) as cars_30d,
      count(*) filter (where fc.extra is not null and jsonb_typeof(fc.extra::jsonb) = 'object' and fc.extra::jsonb <> '{}'::jsonb) as wanted_30d,
      count(distinct (fc.checked_at at time zone 'Asia/Riyadh')::date) as active_days_30d
    from public.field_checks fc
    where fc.agent_id in (select id from members) and fc.checked_at >= (now() - interval '30 days')
    group by fc.agent_id
  )
  select m.id, m.username, m.last_seen, m.last_lat, m.last_lng, m.last_loc_at,
    coalesce(a.cars_today, 0), coalesce(a.cars_7d, 0), coalesce(a.cars_30d, 0),
    coalesce(a.wanted_30d, 0), coalesce(a.active_days_30d, 0)
  from members m left join agg a on a.agent_id = m.id
  order by m.last_seen desc nulls last;
$$;
grant execute on function public.my_team_member_status() to authenticated;
revoke execute on function public.my_team_member_status() from anon;

create or replace function public.my_team_wanted_found(p_days int default 30)
returns table (agent_id uuid, username text, plate text, checked_at timestamptz, maps_link text)
language sql stable security definer set search_path = public
as $$
  with lead as (select g.activity_report_enabled from public.group_settings g where g.team = public.my_team())
  select fc.agent_id, coalesce(p.username, '؟'), fc.plate, fc.checked_at, fc.maps_link
  from public.field_checks fc
  join public.profiles p on p.id = fc.agent_id
  where ( ( public.is_leader_of(public.my_team(), (select auth.uid())) and coalesce((select activity_report_enabled from lead), false) ) or public.is_group_admin() )
    and fc.agent_id in (select public.my_team_member_ids())
    and fc.extra is not null and jsonb_typeof(fc.extra::jsonb) = 'object' and fc.extra::jsonb <> '{}'::jsonb
    and fc.checked_at >= (now() - make_interval(days => greatest(p_days, 1)))
  order by fc.checked_at desc
  limit 1000;
$$;
grant execute on function public.my_team_wanted_found(int) to authenticated;
revoke execute on function public.my_team_wanted_found(int) from anon;

create or replace function public.my_team_wanted_found_v2(p_days int default 30)
returns table (agent_id uuid, username text, plate text, checked_at timestamptz, maps_link text, method text, extra jsonb)
language sql stable security definer set search_path = public
as $$
  with lead as (select g.activity_report_enabled from public.group_settings g where g.team = public.my_team())
  select fc.agent_id, coalesce(p.username, '؟'), fc.plate, fc.checked_at, fc.maps_link, fc.method, fc.extra::jsonb
  from public.field_checks fc
  join public.profiles p on p.id = fc.agent_id
  where ( ( public.is_leader_of(public.my_team(), (select auth.uid())) and coalesce((select activity_report_enabled from lead), false) ) or public.is_group_admin() )
    and fc.agent_id in (select public.my_team_member_ids())
    and fc.extra is not null and jsonb_typeof(fc.extra::jsonb) = 'object' and fc.extra::jsonb <> '{}'::jsonb
    and fc.checked_at >= (now() - make_interval(days => greatest(p_days, 1)))
  order by fc.checked_at desc
  limit 1000;
$$;
grant execute on function public.my_team_wanted_found_v2(int) to authenticated;
revoke execute on function public.my_team_wanted_found_v2(int) from anon;

-- ── شغل أعضاء المجموعة (agent-events.sql) ──────────────────────────────────────────────────
create or replace function public.team_agent_events(p_team text, p_days int default 7)
returns table (id bigint, agent_id uuid, username text, kind text, at timestamptz, details jsonb, lat double precision, lng double precision)
language sql stable security definer set search_path = public as $$
  select e.id, e.agent_id, coalesce(p.username, '؟'), e.kind, e.at, e.details, e.lat, e.lng
  from public.agent_events e
  join public.profiles p on p.id = e.agent_id
  where ( public.is_leader_of(p_team, (select auth.uid()))
          or public.is_group_admin() )
    and e.agent_id in (select tm.agent_id from public.team_members tm where tm.team = p_team)
    and (e.team is null or e.team = p_team)
    and e.at >= now() - make_interval(days => least(greatest(p_days, 1), 7))
  order by e.at desc
  limit 3000;
$$;
revoke execute on function public.team_agent_events(text, int) from public, anon;
grant execute on function public.team_agent_events(text, int) to authenticated;

select 'أكتر من مسئول للمجموعة تمام' as done;
