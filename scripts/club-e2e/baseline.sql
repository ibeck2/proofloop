create table public.tasks(id uuid primary key default gen_random_uuid(), organization_id uuid references public.organizations(id), title text, description text, status text, priority text, assignee_id uuid, due_date date, created_at timestamptz default now());alter table public.tasks enable row level security;
create table public.organization_posts(id uuid primary key default gen_random_uuid(), organization_id uuid references public.organizations(id), content text, category text, target_university text, is_hidden bool, created_at timestamptz default now());alter table public.organization_posts enable row level security;
create table public.organization_page_views(id uuid primary key default gen_random_uuid(), organization_id uuid references public.organizations(id), viewer_id uuid, viewer_university text, created_at timestamptz default now());alter table public.organization_page_views enable row level security;
create table public.organization_members(id uuid primary key default gen_random_uuid(), organization_id uuid references public.organizations(id), user_id uuid references public.profiles(id), role text, created_at timestamptz default now());alter table public.organization_members enable row level security;
create table public.applications(id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id), organization_id uuid references public.organizations(id), status text, current_step text, applicant_message text, created_at timestamptz default now(), updated_at timestamptz default now(), priority text, manual_name text, manual_university text, source text, last_message_at timestamptz);alter table public.applications enable row level security;
create table public.application_messages(id uuid primary key default gen_random_uuid(), application_id uuid references public.applications(id), sender_id uuid, is_from_club bool, content text, created_at timestamptz default now(), read_at timestamptz);alter table public.application_messages enable row level security;
create unique index qa_application on public.applications(user_id,organization_id) where user_id is not null;
create policy "Students can send messages" on public.application_messages for INSERT to authenticated  with check ((application_id IN ( SELECT applications.id
   FROM applications
  WHERE (applications.user_id = auth.uid()))) AND (auth.uid() = sender_id) AND (is_from_club = false));
create policy "Students can update read_at" on public.application_messages for UPDATE to authenticated using (application_id IN ( SELECT applications.id
   FROM applications
  WHERE (applications.user_id = auth.uid()))) with check (application_id IN ( SELECT applications.id
   FROM applications
  WHERE (applications.user_id = auth.uid())));
create policy "Students can view their messages" on public.application_messages for SELECT to authenticated using (application_id IN ( SELECT applications.id
   FROM applications
  WHERE (applications.user_id = auth.uid()))) ;
create policy "Students can view their own applications" on public.applications for SELECT to authenticated using (auth.uid() = user_id) ;
alter table public.organizations add column x_id text,add column instagram_id text,add column line_url text,add column website_url text,add column member_count text,add column activity_frequency text,add column logo_url text,add column is_verified bool default false,add column planned_hire_count int,add column step_target_rates jsonb;
create policy "Club admins can manage their org tasks" on public.tasks for all to authenticated using(false) with check(false);
alter table public.organization_members add unique (organization_id,user_id);
