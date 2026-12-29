-- ============================================================
--  OBESOS ANÓNIMOS · esquema completo para Supabase
--  Pegar TODO en Supabase > SQL Editor > New query > Run.
--  Se puede volver a correr sin romper nada (es idempotente).
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- Tablas ----------
create table if not exists public.settings (
  id          int primary key default 1 check (id = 1),
  group_name  text not null default 'Obesos Anónimos',
  daily_reps  int  not null default 20,
  fine_amount int  not null default 2000,
  start_date  date not null default '2027-01-01',
  pay_holder  text not null default '',
  pay_alias   text not null default '',
  pay_cbu     text not null default '',
  pay_bank    text not null default '',
  pay_note    text not null default ''
);
insert into public.settings (id) values (1) on conflict do nothing;

create table if not exists public.secrets (
  id int primary key default 1 check (id = 1),
  invite_hash text
);
insert into public.secrets (id) values (1) on conflict do nothing;

create table if not exists public.members (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  is_admin   boolean not null default false,
  active     boolean not null default true,
  joined_on  date not null,
  left_on    date,
  created_at timestamptz not null default now()
);
create unique index if not exists members_name_uq on public.members (lower(name));

create table if not exists public.member_pins (
  member_id uuid primary key references public.members on delete cascade,
  pin_hash  text not null
);
create table if not exists public.pin_fails  (member_id uuid not null, at timestamptz not null default now());
create table if not exists public.join_fails (at timestamptz not null default now());

create table if not exists public.checkins (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references public.members on delete cascade,
  day        date not null,
  video_path text,
  manual     boolean not null default false,
  created_at timestamptz not null default now(),
  unique (member_id, day)
);

create table if not exists public.stars (
  checkin_id uuid not null references public.checkins on delete cascade,
  member_id  uuid not null references public.members on delete cascade,
  created_at timestamptz not null default now(),
  primary key (checkin_id, member_id)
);

create table if not exists public.leaves (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references public.members on delete cascade,
  from_day   date not null,
  to_day     date not null,
  reason     text not null default '',
  status     text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create table if not exists public.leave_votes (
  leave_id   uuid not null references public.leaves on delete cascade,
  member_id  uuid not null references public.members on delete cascade,
  approve    boolean not null,
  created_at timestamptz not null default now(),
  primary key (leave_id, member_id)
);

create table if not exists public.payments (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references public.members on delete cascade,
  month      date not null,          -- primer día del mes que se paga
  amount     int  not null check (amount > 0),
  note       text not null default '',
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.push_subs (
  endpoint   text primary key,
  member_id  uuid not null references public.members on delete cascade,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);

-- ---------- Seguridad: la app solo LEE; toda escritura pasa por funciones con PIN ----------
alter table public.settings    enable row level security;
alter table public.secrets     enable row level security;
alter table public.members     enable row level security;
alter table public.member_pins enable row level security;
alter table public.pin_fails   enable row level security;
alter table public.join_fails  enable row level security;
alter table public.checkins    enable row level security;
alter table public.stars       enable row level security;
alter table public.leaves      enable row level security;
alter table public.leave_votes enable row level security;
alter table public.payments    enable row level security;
alter table public.push_subs   enable row level security;

do $$
declare t text;
begin
  foreach t in array array['settings','members','checkins','stars','leaves','leave_votes','payments'] loop
    execute format('drop policy if exists "lectura" on public.%I', t);
    execute format('create policy "lectura" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;

-- ---------- Videos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', true, 52428800, array['video/mp4','video/webm','video/quicktime'])
on conflict (id) do update set public = true, file_size_limit = 52428800,
  allowed_mime_types = array['video/mp4','video/webm','video/quicktime'];

drop policy if exists "subir videos" on storage.objects;
create policy "subir videos" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'videos');

-- ---------- Helpers ----------
create or replace function public.today_ar() returns date
language sql stable as $$ select (now() at time zone 'America/Argentina/Buenos_Aires')::date $$;

create or replace function public._check(p_member uuid, p_pin text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare h text; n int;
begin
  select count(*) into n from pin_fails where member_id = p_member and at > now() - interval '15 minutes';
  if n >= 8 then return false; end if;
  select mp.pin_hash into h from member_pins mp join members m on m.id = mp.member_id
   where mp.member_id = p_member and m.active;
  if h is null then return false; end if;
  if h = crypt(coalesce(p_pin,''), h) then return true; end if;
  insert into pin_fails (member_id) values (p_member);
  return false;
end $$;

create or replace function public._is_admin(p_member uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from members where id = p_member and active), false) $$;

create or replace function public._err(msg text) returns jsonb
language sql immutable as $$ select jsonb_build_object('error', msg) $$;

-- ---------- Ingreso ----------
create or replace function public.join_group(p_name text, p_pin text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare n int; h text; v_name text := trim(coalesce(p_name,'')); v_code text := lower(trim(coalesce(p_code,'')));
        v_admin boolean := false; v_id uuid;
begin
  if length(v_name) < 2 or length(v_name) > 20 then return _err('El nombre debe tener entre 2 y 20 letras'); end if;
  if coalesce(p_pin,'') !~ '^[0-9]{4,8}$' then return _err('El PIN debe tener entre 4 y 8 números'); end if;
  perform pg_advisory_xact_lock(20270101);
  select count(*) into n from members;
  if n = 0 then
    if length(v_code) < 4 then return _err('Elegí un código de invitación de al menos 4 caracteres'); end if;
    update secrets set invite_hash = crypt(v_code, gen_salt('bf')) where id = 1;
    v_admin := true;
  else
    select count(*) into n from join_fails where at > now() - interval '1 hour';
    if n >= 20 then return _err('Demasiados intentos. Probá de nuevo en una hora'); end if;
    select invite_hash into h from secrets where id = 1;
    if h is null or h <> crypt(v_code, h) then
      insert into join_fails default values;
      return _err('Código de invitación incorrecto');
    end if;
    if exists (select 1 from members where lower(name) = lower(v_name)) then
      return _err('Ya hay alguien con ese nombre. Si sos vos, usá "Ya tengo cuenta"');
    end if;
  end if;
  insert into members (name, is_admin, joined_on) values (v_name, v_admin, today_ar()) returning id into v_id;
  insert into member_pins (member_id, pin_hash) values (v_id, crypt(p_pin, gen_salt('bf')));
  return jsonb_build_object('id', v_id, 'name', v_name, 'is_admin', v_admin);
end $$;

create or replace function public.login(p_name text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare m members;
begin
  select * into m from members where lower(name) = lower(trim(coalesce(p_name,''))) and active;
  if m.id is null then return _err('No encontré ese nombre en el grupo'); end if;
  if not _check(m.id, p_pin) then return _err('PIN incorrecto (tras 8 intentos se bloquea 15 minutos)'); end if;
  return jsonb_build_object('id', m.id, 'name', m.name, 'is_admin', m.is_admin);
end $$;

create or replace function public.change_pin(p_member uuid, p_pin text, p_new text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _check(p_member, p_pin) then return _err('PIN incorrecto'); end if;
  if coalesce(p_new,'') !~ '^[0-9]{4,8}$' then return _err('El PIN debe tener entre 4 y 8 números'); end if;
  update member_pins set pin_hash = crypt(p_new, gen_salt('bf')) where member_id = p_member;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Flexiones del día ----------
create or replace function public.checkin(p_member uuid, p_pin text, p_path text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid;
begin
  if not _check(p_member, p_pin) then return _err('PIN incorrecto'); end if;
  if coalesce(p_path,'') = '' or position(p_member::text || '/' in p_path) <> 1 then return _err('Falta el video'); end if;
  insert into checkins (member_id, day, video_path) values (p_member, today_ar(), p_path)
  on conflict (member_id, day) do update set video_path = excluded.video_path, manual = false, created_at = now()
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'day', today_ar());
end $$;

create or replace function public.toggle_star(p_member uuid, p_pin text, p_checkin uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare c checkins; n int;
begin
  if not _check(p_member, p_pin) then return _err('PIN incorrecto'); end if;
  select * into c from checkins where id = p_checkin;
  if c.id is null then return _err('Ese video ya no existe'); end if;
  if exists (select 1 from stars where checkin_id = p_checkin and member_id = p_member) then
    delete from stars where checkin_id = p_checkin and member_id = p_member;
    return jsonb_build_object('starred', false);
  end if;
  if c.member_id = p_member then return _err('No podés destacar tu propio video'); end if;
  if c.video_path is null then return _err('Ese día no tiene video'); end if;
  select count(*) into n from stars s join checkins k on k.id = s.checkin_id
   where s.member_id = p_member and date_trunc('month', k.day) = date_trunc('month', c.day);
  if n >= 5 then return _err('Ya usaste tus 5 estrellas de ese mes'); end if;
  insert into stars (checkin_id, member_id) values (p_checkin, p_member);
  return jsonb_build_object('starred', true);
end $$;

-- ---------- Licencias (se aprueban con más de la mitad del resto) ----------
create or replace function public._resolve_leave(p_leave uuid) returns void
language plpgsql security definer set search_path = public as $$
declare l leaves; n int; y int; x int;
begin
  select * into l from leaves where id = p_leave;
  if l.status <> 'pending' then return; end if;
  select count(*) into n from members where active and id <> l.member_id;
  select count(*) filter (where approve), count(*) filter (where not approve) into y, x
    from leave_votes v join members m on m.id = v.member_id and m.active where v.leave_id = p_leave;
  if n = 0 or y * 2 > n then
    update leaves set status = 'approved', decided_at = now() where id = p_leave;
  elsif x * 2 >= n then
    update leaves set status = 'rejected', decided_at = now() where id = p_leave;
  end if;
end $$;

create or replace function public.request_leave(p_member uuid, p_pin text, p_from date, p_to date, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid;
begin
  if not _check(p_member, p_pin) then return _err('PIN incorrecto'); end if;
  if p_from is null or p_to is null or p_to < p_from then return _err('Revisá las fechas'); end if;
  if p_from < today_ar() then return _err('La licencia no puede empezar en el pasado'); end if;
  if p_to - p_from > 30 then return _err('Máximo 31 días por licencia'); end if;
  if length(trim(coalesce(p_reason,''))) < 3 then return _err('Contale al grupo el motivo'); end if;
  insert into leaves (member_id, from_day, to_day, reason) values (p_member, p_from, p_to, left(trim(p_reason), 200))
  returning id into v_id;
  perform _resolve_leave(v_id);
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.vote_leave(p_member uuid, p_pin text, p_leave uuid, p_approve boolean) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare l leaves;
begin
  if not _check(p_member, p_pin) then return _err('PIN incorrecto'); end if;
  select * into l from leaves where id = p_leave;
  if l.id is null then return _err('Esa licencia ya no existe'); end if;
  if l.member_id = p_member then return _err('No podés votar tu propia licencia'); end if;
  if l.status <> 'pending' then return _err('Esa licencia ya fue resuelta'); end if;
  insert into leave_votes (leave_id, member_id, approve) values (p_leave, p_member, p_approve)
  on conflict (leave_id, member_id) do update set approve = excluded.approve, created_at = now();
  perform _resolve_leave(p_leave);
  return jsonb_build_object('status', (select status from leaves where id = p_leave));
end $$;

create or replace function public.cancel_leave(p_member uuid, p_pin text, p_leave uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare l leaves;
begin
  if not _check(p_member, p_pin) then return _err('PIN incorrecto'); end if;
  select * into l from leaves where id = p_leave;
  if l.id is null or l.member_id <> p_member then return _err('Solo podés cancelar tus licencias'); end if;
  if l.status = 'approved' and l.from_day <= today_ar() then return _err('Esa licencia ya empezó'); end if;
  delete from leaves where id = p_leave;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Avisos push ----------
create or replace function public.save_push(p_member uuid, p_pin text, p_endpoint text, p_p256dh text, p_auth text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _check(p_member, p_pin) then return _err('PIN incorrecto'); end if;
  insert into push_subs (endpoint, member_id, p256dh, auth) values (p_endpoint, p_member, p_p256dh, p_auth)
  on conflict (endpoint) do update set member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.remove_push(p_member uuid, p_pin text, p_endpoint text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _check(p_member, p_pin) then return _err('PIN incorrecto'); end if;
  delete from push_subs where endpoint = p_endpoint and member_id = p_member;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Administración ----------
create or replace function public.save_settings(p_member uuid, p_pin text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _check(p_member, p_pin) then return _err('PIN incorrecto'); end if;
  if not _is_admin(p_member) then return _err('Solo el admin puede cambiar los ajustes'); end if;
  update settings set
    group_name  = coalesce(nullif(trim(p->>'group_name'),''), group_name),
    daily_reps  = coalesce((p->>'daily_reps')::int, daily_reps),
    fine_amount = coalesce((p->>'fine_amount')::int, fine_amount),
    start_date  = coalesce((p->>'start_date')::date, start_date),
    pay_holder  = coalesce(p->>'pay_holder', pay_holder),
    pay_alias   = coalesce(p->>'pay_alias', pay_alias),
    pay_cbu     = coalesce(p->>'pay_cbu', pay_cbu),
    pay_bank    = coalesce(p->>'pay_bank', pay_bank),
    pay_note    = coalesce(p->>'pay_note', pay_note)
  where id = 1;
  if length(trim(coalesce(p->>'invite_code',''))) >= 4 then
    update secrets set invite_hash = crypt(lower(trim(p->>'invite_code')), gen_salt('bf')) where id = 1;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_payment(p_member uuid, p_pin text, p_target uuid, p_month date, p_amount int, p_note text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _check(p_member, p_pin) then return _err('PIN incorrecto'); end if;
  if not _is_admin(p_member) then return _err('Solo el admin registra pagos'); end if;
  if coalesce(p_amount,0) <= 0 then return _err('Monto inválido'); end if;
  insert into payments (member_id, month, amount, note, created_by)
  values (p_target, date_trunc('month', p_month)::date, p_amount, coalesce(p_note,''), p_member);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_delete_payment(p_member uuid, p_pin text, p_payment uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _check(p_member, p_pin) then return _err('PIN incorrecto'); end if;
  if not _is_admin(p_member) then return _err('Solo el admin borra pagos'); end if;
  delete from payments where id = p_payment;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_member(p_member uuid, p_pin text, p_target uuid, p_action text, p_value text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _check(p_member, p_pin) then return _err('PIN incorrecto'); end if;
  if not _is_admin(p_member) then return _err('Solo el admin gestiona miembros'); end if;
  if p_action = 'reset_pin' then
    if coalesce(p_value,'') !~ '^[0-9]{4,8}$' then return _err('El PIN debe tener entre 4 y 8 números'); end if;
    update member_pins set pin_hash = crypt(p_value, gen_salt('bf')) where member_id = p_target;
    delete from pin_fails where member_id = p_target;
  elsif p_action = 'deactivate' then
    if p_target = p_member then return _err('No podés darte de baja a vos mismo'); end if;
    update members set active = false, left_on = today_ar() where id = p_target;
    delete from push_subs where member_id = p_target;
  elsif p_action = 'activate' then
    update members set active = true, left_on = null where id = p_target;
  elsif p_action = 'make_admin' then
    update members set is_admin = true where id = p_target;
  else
    return _err('Acción desconocida');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Corrección manual: dar por cumplido un día (sin video) o anular un cumplimiento.
create or replace function public.admin_set_day(p_member uuid, p_pin text, p_target uuid, p_day date, p_ok boolean) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not _check(p_member, p_pin) then return _err('PIN incorrecto'); end if;
  if not _is_admin(p_member) then return _err('Solo el admin corrige días'); end if;
  if p_day > today_ar() then return _err('Ese día todavía no llegó'); end if;
  if p_ok then
    insert into checkins (member_id, day, manual) values (p_target, p_day, true) on conflict do nothing;
  else
    delete from checkins where member_id = p_target and day = p_day;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Las funciones internas no se pueden llamar desde afuera.
revoke execute on function public._check(uuid, text)   from public, anon, authenticated;
revoke execute on function public._is_admin(uuid)      from public, anon, authenticated;
revoke execute on function public._resolve_leave(uuid) from public, anon, authenticated;

-- ---------- Permisos explícitos (no depender de los permisos automáticos del proyecto) ----------
grant usage on schema public to anon, authenticated, service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select on public.settings, public.members, public.checkins, public.stars, public.leaves, public.leave_votes, public.payments to anon, authenticated;
grant all on all tables in schema public to service_role;
grant execute on function
  public.today_ar(), public.join_group(text, text, text), public.login(text, text), public.change_pin(uuid, text, text),
  public.checkin(uuid, text, text), public.toggle_star(uuid, text, uuid),
  public.request_leave(uuid, text, date, date, text), public.vote_leave(uuid, text, uuid, boolean), public.cancel_leave(uuid, text, uuid),
  public.save_push(uuid, text, text, text, text), public.remove_push(uuid, text, text),
  public.save_settings(uuid, text, jsonb), public.admin_payment(uuid, text, uuid, date, int, text), public.admin_delete_payment(uuid, text, uuid),
  public.admin_member(uuid, text, uuid, text, text), public.admin_set_day(uuid, text, uuid, date, boolean), public._err(text)
  to anon, authenticated, service_role;
notify pgrst, 'reload schema';
