-- Intermediei: fluxo isolado. Sem alteração nas tabelas atuais.
-- Lista piloto começa vazia. Não adicionar usuários reais antes de validar
-- retenção, equipe, política de privacidade e operação do processo.
begin;

-- Instalação inicial: interrompe se houver qualquer objeto homônimo.
do $$
begin
  if to_regnamespace('im_verif_private') is not null
    or to_regclass('public.im_verification_requests') is not null
    or exists(select 1 from storage.buckets where id='im-verification-private')
    or exists(select 1 from pg_catalog.pg_policies
              where schemaname='storage' and tablename='objects' and policyname like 'im_verif_%')
    or exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
              where n.nspname='public' and p.proname in ('im_verification_mode','im_verification_start',
                  'im_verification_submit','im_verification_review'))
  then raise exception 'IM_ALREADY_INSTALLED: no changes made'; end if;
end $$;

create schema if not exists im_verif_private;
revoke all on schema im_verif_private from public, anon, authenticated;
grant usage on schema im_verif_private to authenticated;

create table if not exists im_verif_private.pilot_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('seller','reviewer')),
  enabled boolean not null default false
);
alter table im_verif_private.pilot_members enable row level security;
revoke all on im_verif_private.pilot_members from public, anon, authenticated;

create table if not exists public.im_verification_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  seller_type text not null,
  business_name text,
  cnpj text,
  relationship text not null check (relationship in ('owner','authorized')),
  vehicle text not null check (length(trim(vehicle)) between 3 and 100),
  status text not null default 'draft' check(status in ('draft','submitted','approved','needs_changes')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  submitted_at timestamptz,
  decided_at timestamptz,
  decided_by uuid references auth.users(id) on delete set null,
  reviewer_note text,
  constraint im_seller_profile check (
    (seller_type='private' and business_name is null and cnpj is null)
    or (seller_type='dealer' and business_name is not null and
        length(trim(business_name)) between 2 and 120 and
        cnpj is not null and cnpj ~ '^[A-Z0-9]{12}[0-9]{2}$')
  )
);
-- O formato admite CNPJs numéricos e alfanuméricos. Não é verificação da Receita.
create index if not exists im_verif_requests_user_time on public.im_verification_requests(user_id,created_at desc);
create index if not exists im_verif_requests_review_queue on public.im_verification_requests(status,submitted_at);
alter table public.im_verification_requests enable row level security;
revoke all on public.im_verification_requests from public, anon, authenticated;
grant select (id,user_id,seller_type,business_name,cnpj,relationship,vehicle,status,
              created_at,expires_at,submitted_at,decided_at,reviewer_note)
on public.im_verification_requests to authenticated;

create or replace function im_verif_private.is_pilot(p_role text)
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null
    and (p_role <> 'reviewer' or coalesce(auth.jwt()->>'aal','') = 'aal2')
    and exists(select 1 from im_verif_private.pilot_members m
      where m.user_id=auth.uid() and m.role=p_role and m.enabled);
$$;
revoke all on function im_verif_private.is_pilot(text) from public, anon, authenticated;
grant execute on function im_verif_private.is_pilot(text) to authenticated;

create policy im_verif_read_own_or_staff on public.im_verification_requests
for select to authenticated using (
  (user_id=(select auth.uid()) and (select im_verif_private.is_pilot('seller')))
  or (status <> 'draft' and (select im_verif_private.is_pilot('reviewer')))
);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('im-verification-private','im-verification-private',false,5242880,
        array['application/pdf','image/jpeg','image/png'])
on conflict (id) do nothing;
do $$
begin
  if not exists(select 1 from storage.buckets where id='im-verification-private' and public=false
     and file_size_limit=5242880
     and allowed_mime_types=array['application/pdf','image/jpeg','image/png']) then
    raise exception 'Existing bucket does not match private verification settings';
  end if;
end $$;

create or replace function im_verif_private.storage_access(p_name text,p_op text)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(length(p_name) <= 140 and
    array_length(string_to_array(p_name,'/'),1)=3 and
    exists(select 1 from public.im_verification_requests r
      where split_part(p_name,'/',1)=r.user_id::text and split_part(p_name,'/',2)=r.id::text
      and (
        split_part(p_name,'/',3) ~ '^crlv\.(pdf|jpg|png)$'
        or split_part(p_name,'/',3) ~ '^chassi\.(jpg|png)$'
        or (r.relationship='authorized' and split_part(p_name,'/',3) ~ '^autorizacao\.(pdf|jpg|png)$')
      )
      and r.expires_at>now()
      and (
        (p_op='read' and (
          (r.user_id=auth.uid() and im_verif_private.is_pilot('seller'))
          or (r.status in ('submitted','approved','needs_changes')
              and im_verif_private.is_pilot('reviewer'))
        ))
        or (p_op='write' and r.status='draft' and r.user_id=auth.uid()
            and im_verif_private.is_pilot('seller'))
      )
    ),false);
$$;
revoke all on function im_verif_private.storage_access(text,text) from public, anon, authenticated;
grant execute on function im_verif_private.storage_access(text,text) to authenticated;
-- Anon guard never calls the privileged helper, even when unrelated bucket policies are broad.
create policy im_verif_no_anon on storage.objects as restrictive for all to anon
using (bucket_id <> 'im-verification-private') with check (bucket_id <> 'im-verification-private');

create policy im_verif_read_guard on storage.objects as restrictive for select to authenticated
using (bucket_id <> 'im-verification-private' or im_verif_private.storage_access(name,'read'));
create policy im_verif_read on storage.objects for select to authenticated
using (bucket_id='im-verification-private' and im_verif_private.storage_access(name,'read'));

create policy im_verif_insert_guard on storage.objects as restrictive for insert to authenticated
with check (bucket_id <> 'im-verification-private' or im_verif_private.storage_access(name,'write'));
create policy im_verif_insert on storage.objects for insert to authenticated
with check (bucket_id='im-verification-private' and im_verif_private.storage_access(name,'write'));

create policy im_verif_delete_guard on storage.objects as restrictive for delete to authenticated
using (bucket_id <> 'im-verification-private' or im_verif_private.storage_access(name,'write'));
create policy im_verif_delete_draft on storage.objects for delete to authenticated
using (bucket_id='im-verification-private' and im_verif_private.storage_access(name,'write'));

create policy im_verif_no_move on storage.objects as restrictive for update to authenticated
using (bucket_id <> 'im-verification-private') with check (bucket_id <> 'im-verification-private');

create or replace function public.im_verification_mode()
returns text language sql stable security definer set search_path='' as $$
  select case when im_verif_private.is_pilot('reviewer') then 'reviewer'
    when im_verif_private.is_pilot('seller') then 'seller' else 'unavailable' end
$$;
revoke all on function public.im_verification_mode() from public, anon, authenticated;
grant execute on function public.im_verification_mode() to authenticated;

create or replace function public.im_verification_start(p_type text,p_relationship text,
  p_vehicle text,p_business text default null,p_cnpj text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
begin
  if not im_verif_private.is_pilot('seller') then raise exception 'IM_NOT_AUTHORIZED';end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text,84217));
  if (select count(*) from public.im_verification_requests
      where user_id=v_user and created_at>now()-interval '30 days')>=3
    then raise exception 'IM_REQUEST_LIMIT';end if;
  insert into public.im_verification_requests
    (user_id,seller_type,relationship,vehicle,business_name,cnpj)
  values (v_user,p_type,p_relationship,trim(p_vehicle),
    case when p_type='dealer' then nullif(trim(p_business),'') end,
    case when p_type='dealer' then nullif(regexp_replace(upper(p_cnpj),'[^A-Z0-9]','','g'),'') end)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.im_verification_start(text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.im_verification_start(text,text,text,text,text) to authenticated;

create or replace function public.im_verification_submit(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  r public.im_verification_requests%rowtype;
  path_prefix text;
begin
  if not im_verif_private.is_pilot('seller') then raise exception 'IM_NOT_AUTHORIZED'; end if;
  select * into r from public.im_verification_requests
    where id=p_id and user_id=auth.uid() for update;
  if not found or r.status<>'draft' or r.expires_at<=now() then raise exception 'IM_NO_DRAFT'; end if;
  path_prefix:=r.user_id::text||'/'||r.id::text||'/';
  if not exists(select 1 from storage.objects o where o.bucket_id='im-verification-private'
      and o.name=any(array[path_prefix||'crlv.pdf',path_prefix||'crlv.jpg',path_prefix||'crlv.png']))
    or not exists(select 1 from storage.objects o where o.bucket_id='im-verification-private'
      and o.name=any(array[path_prefix||'chassi.jpg',path_prefix||'chassi.png']))
    or (r.relationship='authorized' and not exists(select 1 from storage.objects o where
      o.bucket_id='im-verification-private' and o.name=any(array[path_prefix||'autorizacao.pdf',
       path_prefix||'autorizacao.jpg',path_prefix||'autorizacao.png'])))
  then raise exception 'IM_MISSING_DOCUMENTS'; end if;
  update public.im_verification_requests
  set status='submitted',submitted_at=now(),expires_at=now()+interval '30 days' where id=p_id;
end $$;
revoke all on function public.im_verification_submit(uuid) from public,anon,authenticated;
grant execute on function public.im_verification_submit(uuid) to authenticated;

create or replace function public.im_verification_review(p_id uuid,p_status text,p_note text,
  p_document_ok boolean,p_chassis_ok boolean,p_seller_ok boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not im_verif_private.is_pilot('reviewer') then raise exception 'IM_NOT_AUTHORIZED'; end if;
  if p_status is null or p_status not in ('approved','needs_changes') then raise exception 'IM_BAD_STATUS';end if;
  if char_length(coalesce(p_note,''))>500 then raise exception 'IM_NOTE_TOO_LONG';end if;
  if p_status='needs_changes' and nullif(trim(p_note),'') is null then raise exception 'IM_NOTE_REQUIRED';end if;
  if p_status='approved' and not (p_document_ok is true and p_chassis_ok is true and p_seller_ok is true)
    then raise exception 'IM_CHECKS_REQUIRED';end if;
  update public.im_verification_requests
    set status=p_status,decided_at=now(),decided_by=auth.uid(),reviewer_note=nullif(trim(p_note),'')
    where id=p_id and status='submitted' and expires_at>now() and user_id<>auth.uid();
  if not found then raise exception 'IM_NOT_REVIEWABLE';end if;
end $$;
revoke all on function public.im_verification_review(uuid,text,text,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function public.im_verification_review(uuid,text,text,boolean,boolean,boolean) to authenticated;

commit;
