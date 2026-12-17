-- ═══════════════════════════════════════════════════════════════════════════
-- 🔒 فحص الأمان ١٧ ديسمبر ٢٠٢٦ — قفل حاجتين (اختبار: __tests__/recordsTeamGuardSql.test.ts)
-- ═══════════════════════════════════════════════════════════════════════════
-- المالك: «كل مندوب ب سجلاته وكل مجموعه بسجلاتها مش عايز شغل شخص او مجموعه يروح ل شغل شخص او مجموعه تاني»
-- وعن سجل رفع الداتا: «خليك فاكر ان فيه مجموعات شغاله بنظام ان مسئول المجموعه بيرفع الداتا ف تظهر عند باقي
-- المجموعه علشان منقفلش الميزة دي».
--
-- (١) السجلات والشاص: المندوب كان يقدر يكتب على سجله اسم مجموعة **مش عضو فيها** فيظهر عندهم كأنه من شغلهم.
--     دلوقتي: اسم مجموعة مش بتاعته ⇒ في الحفظ الجديد بيتحفظ على مجموعته هو، وفي التعديل بيفضل الختم القديم.
--     **الحفظ عمره ما بيترفض** — فاللوحة ماتضيعش أبداً (حتى من موبايل مندوب اتشال من مجموعة وهو أوفلاين).
--     السيرفر (نقل/إضافة مندوب من صفحة المجموعات) مش بيتأثر — القفل على طلبات المناديب من التطبيق بس.
-- (٢) سجل «رفع للداتا» (data_uploads): كان أي مسجّل يقدر يقرا لوحات ملفات كل المناديب. دلوقتي:
--     رفعي + رفع أعضاء مجموعاتي + الأدمن. (ملفات داتا المجموعة اللي المسئول بيرفعها للأعضاء في جداول تانية خالص
--     ومش بتتلمس هنا.)
--
-- آمن تشغّله أكتر من مرة. مابيعدّلش ولا سجل موجود — بس بيحمي الحفظ والتعديل من دلوقتي.
-- الرجوع (لو احتجنا): الجزء اللي في آخر الملف.

-- ── (١) قفل ختم المجموعة على السجلات والشاص ──────────────────────────────────────────────────
-- invoker عن قصد: `current_user` = الدور اللي باعت الطلب. المندوب من التطبيق = authenticated (عليه القفل).
-- السيرفر (service_role) ودوال المجموعات (security definer) ومحرّر SQL = أدوار تانية ⇒ مايتأثروش.
create or replace function public.guard_record_team() returns trigger
  language plpgsql set search_path = public as $$
declare
  my_team text;
begin
  if current_user <> 'authenticated' then return new; end if;            -- السيرفر / دوال المجموعات
  if new.team is null then return new; end if;                           -- من غير مجموعة = زي الأول
  if tg_op = 'UPDATE' and new.team is not distinct from old.team then return new; end if;
  -- عضو فيها (حتى لو في أكتر من مجموعة) ⇒ تمام
  if exists (select 1 from public.team_members tm where tm.agent_id = new.agent_id and tm.team = new.team) then
    return new;
  end if;
  select p.team into my_team from public.profiles p where p.id = new.agent_id;
  if new.team is not distinct from my_team then return new; end if;       -- مجموعته الحالية
  -- مجموعة مش بتاعته: الجديد ⇒ مجموعته هو · التعديل ⇒ الختم القديم يفضل
  if tg_op = 'UPDATE' then new.team := old.team; else new.team := my_team; end if;
  return new;
end $$;

-- الاسم بيبدأ بـ«…_team_guard» عشان يشتغل **بعد** الختم التلقائي (`…_stamp_team`) و«الختم مايتمسحش»
-- (`…_keep_team`) — Postgres بيشغّل الـtriggers بترتيب الحروف.
drop trigger if exists field_checks_team_guard on public.field_checks;
create trigger field_checks_team_guard before insert or update of team on public.field_checks
  for each row execute function public.guard_record_team();
drop trigger if exists chassis_records_team_guard on public.chassis_records;
create trigger chassis_records_team_guard before insert or update of team on public.chassis_records
  for each row execute function public.guard_record_team();

-- ── (٢) سجل رفع الداتا: رفعي + أعضاء مجموعاتي + الأدمن ──────────────────────────────────────────
-- `my_groups_members()` = كل أعضاء المجموعات اللي أنا فيها (موجودة من «أكتر من مجموعة» — مرحلة ٥).
drop policy if exists data_uploads_read on public.data_uploads;
create policy data_uploads_read on public.data_uploads for select to authenticated
  using (
    uploaded_by = (select auth.uid())
    or (select public.is_admin())
    or uploaded_by in (select m.id from public.my_groups_members() m)
  );

-- ── الرجوع (ماتشغّلوش غير لو احتجنا نرجع زي الأول) ─────────────────────────────────────────────
-- drop trigger if exists field_checks_team_guard on public.field_checks;
-- drop trigger if exists chassis_records_team_guard on public.chassis_records;
-- drop policy if exists data_uploads_read on public.data_uploads;
-- create policy data_uploads_read on public.data_uploads for select to authenticated using (true);

-- ── تأكيد (النتيجة اللي هتظهر تحت بعد Run) ─────────────────────────────────────────────────────
select 'قفل ختم المجموعة' as "البند",
       (select count(*) from pg_trigger where tgname in ('field_checks_team_guard', 'chassis_records_team_guard'))::text || ' من 2' as "النتيجة"
union all
select 'سجل رفع الداتا',
       case when exists (select 1 from pg_policies where tablename = 'data_uploads' and policyname = 'data_uploads_read'
                          and qual ilike '%my_groups_members%') then 'اتقفل ✅' else 'لسه ❌' end;
