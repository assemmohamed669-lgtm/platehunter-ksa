-- ═══════════════════════════════════════════════════════════════════════════
-- 📧 إيميل الشهايد التالت («سفروت») — ٢٦ ديسمبر ٢٠٢٦
--
-- جدولين جداد بس (الشهايد + آخر إشعار)، ومفيش أي جدول قديم بيتلمس. للسيرفر بس: RLS مقفول ومفيش أي سياسة،
-- والمنح صريح. شغّله مرة واحدة على Supabase (SQL editor). آمن لو اتشغّل مرتين.
-- ═══════════════════════════════════════════════════════════════════════════

create table if not exists public.cert_daily_safrot (
  file_id     text primary key,
  day         date not null,
  created_at  timestamptz not null,
  name        text not null default '',
  uploader    text not null default '',
  plate       text not null default '',
  plate_text  text not null default '',
  vin         text not null default '',
  bank        text not null default '',
  make        text not null default '',
  model       text not null default '',
  year        text not null default '',
  color       text not null default '',
  status      text not null default '',
  cert_date   text not null default '',
  cert_no     text,
  tenant      text,
  parsed      boolean not null default false,
  tries       int not null default 0,
  updated_at  timestamptz not null default now()
);
create index if not exists cert_daily_safrot_day_idx on public.cert_daily_safrot (day, created_at);
create index if not exists cert_daily_safrot_plate_idx on public.cert_daily_safrot (plate);

alter table public.cert_daily_safrot enable row level security;
revoke all on public.cert_daily_safrot from public, anon, authenticated;
grant select, insert, update, delete on public.cert_daily_safrot to service_role;

-- العلامة بتبدأ من دلوقتي ⇒ القديم مايتبعتش عنه، وأول دفعة جديدة يتبعت عنها عادي
create table if not exists public.cert_push_state_safrot (
  id               int primary key default 1 check (id = 1),
  last_created_at  timestamptz,
  last_sent_at     timestamptz
);
insert into public.cert_push_state_safrot (id, last_created_at)
values (1, date_trunc('milliseconds', now())) on conflict do nothing;

alter table public.cert_push_state_safrot enable row level security;
revoke all on public.cert_push_state_safrot from public, anon, authenticated;
grant select, insert, update on public.cert_push_state_safrot to service_role;

select 'سفروت تمام' as done;
