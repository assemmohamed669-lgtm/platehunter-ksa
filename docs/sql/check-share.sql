-- ═══════════════════════════════════════════════════════════════════════════
-- 📤 «مشاركة التشييك» — محمد عفيفي بس، للي هو يختارهم (١٩ ديسمبر ٢٠٢٦)
-- ═══════════════════════════════════════════════════════════════════════════
-- المالك: «عند الادمن محمد عفيفي فقط … يقدر يشارك شيت التشييك اللي بيرفعه … ويختار من قايمه المستركين مين اللي لما يختار
-- اسمه يظهر عندة التشييك دة … وكنهم هما اللي رافعين الملفات دي». الكود: lib/appCheck.ts.
--
-- بيبني على جداول «تشييك البرنامج» القديمة (docs/sql/app-check.sql — اتشغّل ٢٥ أكتوبر):
--   · app_check_set ياخد عمود «recipients» = اللي عفيفي اختارهم.
--   · الصف والملفات بيتقروا للي في القايمة + عفيفي + السوبر أدمن **بس** (كانت لأي حد داخل).
--   · الرفع/الاختيار لعفيفي بس (الحساب 5659243d…) — النشر القديم (أي أدمن ⇒ لكل الناس) اتقفل.
--
-- شغّل الملف ده **مرة واحدة** في Supabase → SQL Editor. آمن: مابيمسحش أي ملف عند أي حد، ومابيلمسش أي جدول تاني.
-- النسخة القديمة اللي من أكتوبر بتتصفّر **أول مرة بس** (عشان ماتنزلش عند الناس لما عفيفي يختارهم قبل ما يرفع).
-- ═══════════════════════════════════════════════════════════════════════════

-- ── (١) مين؟ ────────────────────────────────────────────────────────────────
create or replace function public.check_share_is_publisher() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() = '5659243d-8298-4e6d-88ef-42571491d162'::uuid;
$$;
revoke all on function public.check_share_is_publisher() from public;
grant execute on function public.check_share_is_publisher() to authenticated;

create or replace function public.check_share_is_super() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_super = true);
$$;
revoke all on function public.check_share_is_super() from public;
grant execute on function public.check_share_is_super() to authenticated;

-- ── (٢) القايمة (أول مرة بس: عمود جديد + تصفير نسخة أكتوبر) ────────────────
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'app_check_set' and column_name = 'recipients'
  ) then
    alter table public.app_check_set add column recipients uuid[] not null default '{}';
    update public.app_check_set
      set files = '[]'::jsonb, version = 'share-start', updated_at = now(), updated_by = null
      where id = 1;
  end if;
end $$;

-- في القايمة؟ (definer ⇒ قواعد المخزن تقدر تسأل من غير ما تعدّي على RLS الجدول)
create or replace function public.check_share_can_read() returns boolean
language sql stable security definer set search_path = public as $$
  select public.check_share_is_publisher() or public.check_share_is_super() or exists (
    select 1 from public.app_check_set c where c.id = 1 and auth.uid() = any(c.recipients)
  );
$$;
revoke all on function public.check_share_can_read() from public;
grant execute on function public.check_share_can_read() to authenticated;

-- ── (٣) مين يقرا الصف (والإشعار الفوري ماشي على نفس القاعدة) ───────────────
drop policy if exists "signed in reads app check" on public.app_check_set;
drop policy if exists "check share readers" on public.app_check_set;
create policy "check share readers" on public.app_check_set for select to authenticated
  using (
    (select auth.uid()) = any(recipients)
    or (select public.check_share_is_publisher())
    or (select public.check_share_is_super())
  );

-- ── (٤) الرفع: عفيفي بس، والقايمة زي ما هي ─────────────────────────────────
create or replace function public.publish_check_share(p_version text, p_files jsonb) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_at timestamptz := now();
begin
  if not public.check_share_is_publisher() then
    raise exception 'not allowed';
  end if;
  insert into public.app_check_set (id, version, files, updated_at, updated_by)
  values (1, p_version, coalesce(p_files, '[]'::jsonb), v_at, auth.uid())
  on conflict (id) do update
    set version = excluded.version, files = excluded.files,
        updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  return v_at;
end;
$$;
revoke all on function public.publish_check_share(text, jsonb) from public;
grant execute on function public.publish_check_share(text, jsonb) to authenticated;

-- النشر القديم («أي أدمن ⇒ لكل الناس») اتقفل خالص
create or replace function public.publish_app_check(p_version text, p_files jsonb) returns timestamptz
language plpgsql security definer set search_path = public as $$
begin
  raise exception 'closed';
end;
$$;

-- ── (٥) الاختيار: عفيفي بس — الحسابات الموجودة فعلاً، من غير تكرار ────────────
create or replace function public.set_check_share_recipients(p_recipients uuid[]) returns integer
language plpgsql security definer set search_path = public as $$
declare v_ids uuid[];
begin
  if not public.check_share_is_publisher() then
    raise exception 'not allowed';
  end if;
  select coalesce(array_agg(distinct p.id), '{}') into v_ids
  from public.profiles p
  where p.id = any(coalesce(p_recipients, '{}')) and p.id <> auth.uid();
  insert into public.app_check_set (id, version, files, updated_at, updated_by, recipients)
  values (1, 'share-start', '[]'::jsonb, now(), auth.uid(), v_ids)
  on conflict (id) do update set recipients = excluded.recipients;
  return coalesce(array_length(v_ids, 1), 0);
end;
$$;
revoke all on function public.set_check_share_recipients(uuid[]) from public;
grant execute on function public.set_check_share_recipients(uuid[]) to authenticated;

-- ── (٦) «كل المشتركين» — للقايمة اللي عفيفي بيختار منها ─────────────────────
create or replace function public.check_share_people()
returns table (id uuid, username text, team text)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.team
  from public.profiles p
  where (public.check_share_is_publisher() or public.check_share_is_super())
    and coalesce(p.is_active, true)
    and p.id <> auth.uid()
  order by p.username;
$$;
revoke all on function public.check_share_people() from public;
grant execute on function public.check_share_people() to authenticated;

-- ── (٧) ✓/✗ — حالة كل واحد في القايمة (من app_check_status اللي كل موبايل بيبعتها) ──
create or replace function public.check_share_report()
returns table (agent_id uuid, username text, mode text, version text, files smallint, updated_at timestamptz, last_seen timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, s.mode, s.version, s.files, s.updated_at, p.last_seen
  from public.app_check_set c
  cross join lateral unnest(c.recipients) as r(id)
  join public.profiles p on p.id = r.id
  left join public.app_check_status s on s.agent_id = p.id
  where c.id = 1 and (public.check_share_is_publisher() or public.check_share_is_super())
  order by p.username;
$$;
revoke all on function public.check_share_report() from public;
grant execute on function public.check_share_report() to authenticated;

-- ── (٨) الملفات نفسها (مخزن app-check الخاص) ────────────────────────────────
drop policy if exists "signed in reads app check files" on storage.objects;
drop policy if exists "check share reads files" on storage.objects;
create policy "check share reads files" on storage.objects for select to authenticated
  using (bucket_id = 'app-check' and (select public.check_share_can_read()));

drop policy if exists "admins upload app check files" on storage.objects;
drop policy if exists "check share publisher uploads" on storage.objects;
create policy "check share publisher uploads" on storage.objects for insert to authenticated
  with check (bucket_id = 'app-check' and (select public.check_share_is_publisher()));

drop policy if exists "admins replace app check files" on storage.objects;
drop policy if exists "check share publisher replaces" on storage.objects;
create policy "check share publisher replaces" on storage.objects for update to authenticated
  using (bucket_id = 'app-check' and (select public.check_share_is_publisher()))
  with check (bucket_id = 'app-check' and (select public.check_share_is_publisher()));

drop policy if exists "admins delete app check files" on storage.objects;
drop policy if exists "check share publisher deletes" on storage.objects;
create policy "check share publisher deletes" on storage.objects for delete to authenticated
  using (bucket_id = 'app-check' and (select public.check_share_is_publisher()));

-- ═══════════════════════════════════════════════════════════════════════════
-- بعد التشغيل: محدش بيستقبل حاجة لحد ما عفيفي يختار ناس من كارت «مشاركة التشييك» تحت صفحة التشييك ويرفع.
-- ═══════════════════════════════════════════════════════════════════════════
