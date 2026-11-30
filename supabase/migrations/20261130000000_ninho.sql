-- Ninho: Secretaria Águia. Aplique no SQL Editor do Supabase.
create extension if not exists pgcrypto;
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'Usuário', email text,
  role text not null default 'normal' check (role in ('principal','admin','normal')),
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(), name text not null unique,
  created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(), category_id uuid not null references public.categories(id) on delete restrict,
  title text not null, content text not null, is_public boolean not null default false,
  is_archived boolean not null default false, updated_by uuid references auth.users(id) on delete set null,
  updated_by_name text, updated_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create table if not exists public.schedules (
  id uuid primary key default gen_random_uuid(), title text not null,
  category_id uuid not null references public.categories(id) on delete restrict,
  due_date date not null, assignee text not null default '', status text not null default 'Pendente' check(status in ('Pendente','Concluído')),
  created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now()
);
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(), type text not null check(type in ('user_doc','user_request','system_change')),
  title text not null, content text not null default '', sender_id uuid references auth.users(id) on delete set null, sender_name text not null default '',
  is_read boolean not null default false, created_at timestamptz not null default now()
);
create table if not exists public.history (
  id uuid primary key default gen_random_uuid(), actor_id uuid references auth.users(id) on delete set null, actor_name text not null default 'Sistema',
  action text not null, created_at timestamptz not null default now()
);
create table if not exists public.settings (
  id integer primary key check(id=1), whatsapp text not null default '', facebook text not null default '', updated_at timestamptz not null default now()
);
insert into public.settings(id) values (1) on conflict do nothing;

create or replace function public.has_permission(permission_name text)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.profiles p where p.id=auth.uid() and (p.role='principal' or (p.role='admin' and coalesce((p.permissions->>permission_name)::boolean,false)))) $$;
create or replace function public.current_role()
returns text language sql stable security definer set search_path=public
as $$ select p.role from public.profiles p where p.id=auth.uid() $$;
create or replace function public.create_profile_for_auth_user()
returns trigger language plpgsql security definer set search_path=public
as $$ begin insert into public.profiles(id,full_name,email,role,permissions) values(new.id,coalesce(new.raw_user_meta_data->>'full_name','Usuário'),new.email,'normal','{}'::jsonb) on conflict(id) do nothing; return new; end $$;
drop trigger if exists ninho_auth_profile on auth.users;
create trigger ninho_auth_profile after insert on auth.users for each row execute function public.create_profile_for_auth_user();

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.documents enable row level security;
alter table public.schedules enable row level security;
alter table public.notifications enable row level security;
alter table public.history enable row level security;
alter table public.settings enable row level security;
revoke all on public.profiles,public.categories,public.documents,public.schedules,public.notifications,public.history,public.settings from anon;
grant select,insert,update,delete on public.profiles,public.categories,public.documents,public.schedules,public.notifications,public.history,public.settings to authenticated;
revoke update on public.notifications from authenticated;
grant update(is_read) on public.notifications to authenticated;
grant select on public.settings to anon;

create policy profiles_read_self_or_principal on public.profiles for select to authenticated using(id=auth.uid() or public.current_role()='principal');
create policy categories_read_authenticated on public.categories for select to authenticated using(true);
create policy categories_add on public.categories for insert to authenticated with check(public.has_permission('addCategory'));
create policy categories_edit on public.categories for update to authenticated using(public.has_permission('addCategory')) with check(public.has_permission('addCategory'));
create policy categories_remove on public.categories for delete to authenticated using(public.has_permission('addCategory'));
create policy documents_read_allowed on public.documents for select to authenticated using(public.current_role() in ('principal','admin') or (is_public and not is_archived));
create policy documents_add on public.documents for insert to authenticated with check(public.has_permission('addDoc'));
create policy documents_edit on public.documents for update to authenticated using(public.has_permission('editDoc') or public.has_permission('publishDoc') or public.has_permission('addArchive') or public.has_permission('removeArchive')) with check(public.has_permission('editDoc') or public.has_permission('publishDoc') or public.has_permission('addArchive') or public.has_permission('removeArchive'));
create policy documents_remove on public.documents for delete to authenticated using(public.has_permission('deleteDoc'));
create policy schedules_read on public.schedules for select to authenticated using(public.current_role() in ('principal','admin'));
create policy schedules_add on public.schedules for insert to authenticated with check(public.has_permission('scheduleDoc'));
create policy schedules_edit on public.schedules for update to authenticated using(public.has_permission('scheduleDoc')) with check(public.has_permission('scheduleDoc'));
create policy schedules_remove on public.schedules for delete to authenticated using(public.has_permission('scheduleDoc'));
create policy notifications_admin_read on public.notifications for select to authenticated using(public.current_role() in ('principal','admin') and public.has_permission('viewNotifs'));
create policy notifications_user_submit on public.notifications for insert to authenticated with check(sender_id=auth.uid() and public.current_role()='normal' and type in ('user_doc','user_request'));
create policy notifications_admin_read_update on public.notifications for update to authenticated using(public.has_permission('viewNotifs')) with check(public.has_permission('viewNotifs'));
create policy history_principal_read on public.history for select to authenticated using(public.current_role()='principal');
create policy settings_public_read on public.settings for select to anon,authenticated using(true);
create policy settings_principal_update on public.settings for update to authenticated using(public.current_role()='principal') with check(public.current_role()='principal');

create or replace function public.audit_ninho_change()
returns trigger language plpgsql security definer set search_path=public
as $$
declare actor text; action_text text;
begin
  select coalesce(p.full_name,'Sistema') into actor from public.profiles p where p.id=auth.uid();
  if tg_table_name='documents' then action_text:=tg_op||' documento '||coalesce(new.title,old.title);
  elsif tg_table_name='categories' then action_text:=tg_op||' categoria '||coalesce(new.name,old.name);
  else action_text:=tg_op||' agendamento '||coalesce(new.title,old.title); end if;
  insert into public.history(actor_id,actor_name,action) values(auth.uid(),coalesce(actor,'Sistema'),action_text);
  insert into public.notifications(type,title,content,sender_id,sender_name)
    select 'system_change','Alteração na secretaria',action_text,auth.uid(),coalesce(actor,'Sistema')
    where auth.uid() is not null and public.current_role() in ('principal','admin');
  if tg_op='DELETE' then return old; else return new; end if;
end $$;

create or replace function public.guard_document_update()
returns trigger language plpgsql security definer set search_path=public
as $$
begin
  if auth.uid() is not null then
    new.updated_by := auth.uid();
    select p.full_name into new.updated_by_name from public.profiles p where p.id=auth.uid();
    new.updated_at := now();
  end if;
  if (new.title,new.content,new.category_id) is distinct from (old.title,old.content,old.category_id) and not public.has_permission('editDoc') then raise exception 'Permissão editDoc necessária'; end if;
  if new.is_public is distinct from old.is_public and not public.has_permission('publishDoc') then raise exception 'Permissão publishDoc necessária'; end if;
  if new.is_archived is distinct from old.is_archived and not public.has_permission(case when new.is_archived then 'addArchive' else 'removeArchive' end) then raise exception 'Permissão de arquivo necessária'; end if;
  return new;
end $$;
create trigger guard_document_update before update on public.documents for each row execute function public.guard_document_update();

create trigger audit_documents after insert or update or delete on public.documents for each row execute function public.audit_ninho_change();
create trigger audit_categories after insert or update or delete on public.categories for each row execute function public.audit_ninho_change();
create trigger audit_schedules after insert or update or delete on public.schedules for each row execute function public.audit_ninho_change();
