-- Run this once in the Supabase SQL Editor (Project > SQL Editor > New query)
-- to create the tables backing member registration, login, dues status and
-- the members-only document list.

create table if not exists members (
  member_id text primary key,
  first_name text not null,
  last_name text not null,
  email text not null unique,
  phone text,
  city text,
  membership_year integer not null,
  annual_fee text not null,
  issued_at text not null,
  status text not null,
  payment_status text not null default 'pending' check (payment_status in ('pending', 'paid')),
  created_at timestamptz not null default now()
);

-- If the `members` table already existed before payment_status was added,
-- this brings it up to date without touching existing rows.
alter table members add column if not exists payment_status text not null default 'pending';
alter table members drop constraint if exists members_payment_status_check;
alter table members add constraint members_payment_status_check check (payment_status in ('pending', 'paid'));

-- Whether the member ticked "interested in Coop-ACAFIS / Cité-Jardin Ndianda"
-- on the membership form. Purely informational on this side — Coop-ACAFIS
-- acquéreurs are required to be ACAFIS Canada members, but the reverse isn't;
-- this just flags members worth following up with about the coop.
alter table members add column if not exists coop_interest boolean not null default false;

-- Confirmed acquéreur of the Coop-ACAFIS housing cooperative (every acquéreur
-- is also an ACAFIS Canada member). Set from the cooperative's official list,
-- unlike coop_interest which the member ticks themself.
alter table members add column if not exists is_coop_member boolean not null default false;

-- When the Bureau last emailed the member their card number (needed to log
-- in), so bulk-imported members aren't emailed twice.
alter table members add column if not exists welcome_sent_at timestamptz;

create index if not exists members_email_idx on members (lower(email));

-- Row Level Security stays enabled with no public policies: the server only
-- ever talks to this table using the service_role key (src/server/supabaseClient.ts),
-- which bypasses RLS. No anon/authenticated access is granted or needed.
alter table members enable row level security;

-- Members-only documents (AG minutes, annual financial reports, etc.).
-- file_url points to wherever the secretariat already hosts the PDF (Google
-- Drive/Dropbox share link, etc.) — there is no file upload/storage in this
-- app, so a row is added manually here each time a new document is ready.
create table if not exists member_documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  file_url text not null,
  published_at date not null default current_date,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

alter table member_documents enable row level security;

-- Example row (edit/delete as needed after running this once):
-- insert into member_documents (title, description, file_url, published_at)
-- values (
--   'Procès-verbal AG Ordinaire 2026',
--   'Compte-rendu de l''Assemblée Générale Ordinaire de janvier 2026.',
--   'https://drive.google.com/...',
--   '2026-01-15'
-- );

-- Family census: children under 18 declared by a member, for youth activity
-- planning (workshops, summer camp...) and an accurate beneficiary count.
-- first_name is optional (families may prefer not to share it); birth_year
-- is what's actually asked for so age stays correct without upkeep.
create table if not exists member_children (
  id uuid primary key default gen_random_uuid(),
  member_id text not null references members (member_id) on delete cascade,
  first_name text,
  birth_year integer not null,
  gender text not null check (gender in ('feminin', 'masculin', 'autre')),
  created_at timestamptz not null default now()
);

create index if not exists member_children_member_id_idx on member_children (member_id);

-- "Fiche sportive": filled once per child by the parent, required before
-- signing the child up for a sport activity. parental_consent_at is the
-- moment the parent ticked the consent box; it's valid for that calendar
-- year only (checked in register_for_workshop), so it's renewed each season.
alter table member_children add column if not exists emergency_contact_name text;
alter table member_children add column if not exists emergency_contact_phone text;
alter table member_children add column if not exists health_notes text;
alter table member_children add column if not exists jersey_size text;
alter table member_children add column if not exists photo_consent boolean;
alter table member_children add column if not exists parental_consent_at timestamptz;

alter table member_children enable row level security;

-- Per-IP rate limiting for public API endpoints (contact, registration,
-- login, the AI mentor, etc.) — one row per request that counted against a
-- limit. Old rows are cleaned up opportunistically by the app itself, so
-- this table should stay small.
create table if not exists rate_limit_hits (
  id bigint generated always as identity primary key,
  ip text not null,
  bucket text not null,
  created_at timestamptz not null default now()
);

create index if not exists rate_limit_hits_lookup_idx on rate_limit_hits (bucket, ip, created_at);

alter table rate_limit_hits enable row level security;

-- Admin accounts (Bureau Exécutif members with dashboard access) and their
-- login sessions. Passwords are bcrypt hashes, never plain text. There is no
-- self-serve signup — an account is created by inserting a row here (the
-- initial password is set programmatically, then the admin can change it
-- from the dashboard).
create table if not exists admins (
  email text primary key,
  name text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists admin_sessions (
  token text primary key,
  admin_email text not null references admins (email) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists admin_sessions_email_idx on admin_sessions (admin_email);

-- Member login: a 6-digit code emailed on request (only its HMAC is stored),
-- valid 10 minutes, single use, 5 attempts max — see handleMemberLogin.
create table if not exists member_login_codes (
  id uuid primary key default gen_random_uuid(),
  member_id text not null references members (member_id) on delete cascade,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists member_login_codes_member_idx on member_login_codes (member_id, created_at desc);

-- Sessions opened by a valid code (random 256-bit token, 60 days). Every
-- members-only request carries the token (verifyMember).
create table if not exists member_sessions (
  token text primary key,
  member_id text not null references members (member_id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists member_sessions_member_idx on member_sessions (member_id);

alter table member_login_codes enable row level security;
alter table member_sessions enable row level security;

-- Suspends an admin without deleting the account (e.g. during a hand-over to
-- a new Bureau member). Checked at login and on every admin request, so a
-- suspended admin loses access immediately. Reactivate with is_active = true.
alter table admins add column if not exists is_active boolean not null default true;

alter table admins enable row level security;
alter table admin_sessions enable row level security;

-- nTIC workshops, created by the Bureau Exécutif from the admin dashboard.
-- capacity is the max number of registrations (a member and each of their
-- children count as one seat each).
create table if not exists workshops (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  starts_at timestamptz not null,
  location text not null,
  capacity integer not null check (capacity > 0),
  created_at timestamptz not null default now()
);

-- Lets the Bureau Exécutif close sign-ups early (e.g. once the attendee list
-- is finalized) without deleting the workshop. Added after the table existed,
-- hence a separate statement.
alter table workshops add column if not exists registrations_open boolean not null default true;

-- Activity type, so the same sign-up system serves nTIC workshops, the soccer
-- team, the culinary club ('autre'), etc. To add a category, see the comment
-- above ACTIVITY_CATEGORIES in src/lib/activity.ts.
alter table workshops add column if not exists category text not null default 'ntic';
alter table workshops drop constraint if exists workshops_category_check;
alter table workshops add constraint workshops_category_check check (category in ('ntic', 'sport', 'autre'));

-- Optional age range (e.g. 13-17 for the teen soccer team), enforced in
-- register_for_workshop below. null = no limit on that side.
alter table workshops add column if not exists min_age integer;
alter table workshops add column if not exists max_age integer;
alter table workshops drop constraint if exists workshops_age_range_check;
alter table workshops add constraint workshops_age_range_check check (
  (min_age is null or min_age >= 0)
  and (max_age is null or max_age >= 0)
  and (min_age is null or max_age is null or min_age <= max_age)
);

-- Eligibility and logistics options, all optional:
--   gender_restriction       : null = mixed, else only children of that gender
--   registration_deadline    : sign-ups close automatically after this moment
--   requires_paid_membership : only members whose dues are paid can register
--   fee_amount               : activity fee in CAD, paid by Interac (tracked
--                              per registration in workshop_registrations)
alter table workshops add column if not exists gender_restriction text;
alter table workshops drop constraint if exists workshops_gender_restriction_check;
alter table workshops add constraint workshops_gender_restriction_check
  check (gender_restriction is null or gender_restriction in ('feminin', 'masculin'));
alter table workshops add column if not exists registration_deadline timestamptz;
alter table workshops add column if not exists requires_paid_membership boolean not null default false;
alter table workshops add column if not exists fee_amount numeric(8, 2);
alter table workshops drop constraint if exists workshops_fee_amount_check;
alter table workshops add constraint workshops_fee_amount_check check (fee_amount is null or fee_amount >= 0);

-- Shown in the public "Prochaines activités" showcase (homepage, Programme)
-- unless the Bureau unticks it for an internal activity.
alter table workshops add column if not exists is_public boolean not null default true;

create index if not exists workshops_starts_at_idx on workshops (starts_at);

alter table workshops enable row level security;

-- One row per seat: child_id null means the member registered themself,
-- otherwise it's one of their declared children (member_children).
create table if not exists workshop_registrations (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references workshops (id) on delete cascade,
  member_id text not null references members (member_id) on delete cascade,
  child_id uuid references member_children (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- The same person can't take two seats in the same workshop. coalesce()
-- because a plain unique constraint treats every null child_id as distinct.
create unique index if not exists workshop_registrations_unique_idx
  on workshop_registrations (workshop_id, member_id, coalesce(child_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- status 'waitlist' = signed up after the activity was full; only
-- 'confirmed' rows count against capacity. promote_workshop_waitlist below
-- moves the oldest waitlisted rows up when seats free up.
alter table workshop_registrations add column if not exists status text not null default 'confirmed';
alter table workshop_registrations drop constraint if exists workshop_registrations_status_check;
alter table workshop_registrations add constraint workshop_registrations_status_check
  check (status in ('confirmed', 'waitlist'));
-- Set by the Bureau Exécutif: activity fee received, and attendance (null =
-- not recorded yet).
alter table workshop_registrations add column if not exists fee_paid boolean not null default false;
alter table workshop_registrations add column if not exists attended boolean;

create index if not exists workshop_registrations_workshop_idx on workshop_registrations (workshop_id);
create index if not exists workshop_registrations_member_idx on workshop_registrations (member_id);

alter table workshop_registrations enable row level security;

-- People who are not members, signed up for an activity open to everyone
-- (see OPEN_TO_ALL_ACTIVITY_IDS in src/lib/activity.ts). One row per sign-up,
-- which can cover several people; they all count against capacity.
create table if not exists workshop_guest_registrations (
  id uuid primary key default gen_random_uuid(),
  workshop_id uuid not null references workshops (id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text,
  people integer not null default 1 check (people between 1 and 20),
  created_at timestamptz not null default now()
);

create unique index if not exists workshop_guest_registrations_unique_idx
  on workshop_guest_registrations (workshop_id, lower(email));

alter table workshop_guest_registrations enable row level security;

-- Seats held by confirmed members and their children plus guests.
create or replace function workshop_seats_taken(p_workshop_id uuid)
returns integer
language sql
stable
as $$
  select
    (select count(*)::integer from workshop_registrations
      where workshop_id = p_workshop_id and status = 'confirmed')
    + (select coalesce(sum(people), 0)::integer from workshop_guest_registrations
      where workshop_id = p_workshop_id);
$$;

revoke execute on function workshop_seats_taken(uuid) from public, anon, authenticated;

-- Seat-limited registration in one transaction: locking the workshop row
-- serializes concurrent sign-ups, so the last seat can't be taken twice.
-- When the activity is full the seat is taken on the waitlist instead.
-- Called by the server via supabase.rpc() with the service_role key only.
create or replace function register_for_workshop(p_workshop_id uuid, p_member_id text, p_child_id uuid)
returns workshop_registrations
language plpgsql
as $$
declare
  w workshops;
  c member_children;
  taken integer;
  already integer;
  child_age integer;
  activity_year integer;
  dues text;
  reg workshop_registrations;
begin
  select * into w from workshops where id = p_workshop_id for update;
  if not found then
    raise exception 'workshop_not_found';
  end if;
  if w.starts_at < now() then
    raise exception 'workshop_past';
  end if;
  if not w.registrations_open then
    raise exception 'workshop_closed';
  end if;
  if w.registration_deadline is not null and now() > w.registration_deadline then
    raise exception 'deadline_passed';
  end if;

  if w.requires_paid_membership then
    select payment_status into dues from members where member_id = p_member_id;
    if dues is distinct from 'paid' then
      raise exception 'membership_unpaid';
    end if;
  end if;

  activity_year := extract(year from w.starts_at at time zone 'America/Toronto')::integer;

  if p_child_id is null then
    -- The member themself: an adult (excluded when max_age is under 18), and
    -- no gender is stored for members, so gendered activities are children-only.
    if w.max_age is not null and w.max_age < 18 then
      raise exception 'age_not_eligible';
    end if;
    if w.gender_restriction is not null then
      raise exception 'gender_not_eligible';
    end if;
  else
    select * into c from member_children where id = p_child_id and member_id = p_member_id;
    if not found then
      raise exception 'child_not_found';
    end if;

    -- Only birth_year is stored, so a child's age is counted in the activity's year.
    child_age := activity_year - c.birth_year;
    if (w.min_age is not null and child_age < w.min_age)
      or (w.max_age is not null and child_age > w.max_age) then
      raise exception 'age_not_eligible';
    end if;
    if w.gender_restriction is not null and c.gender <> w.gender_restriction then
      raise exception 'gender_not_eligible';
    end if;

    -- Sport: the child's fiche sportive must be filled and consented this year.
    if w.category = 'sport' and (
      c.parental_consent_at is null
      or extract(year from c.parental_consent_at at time zone 'America/Toronto')::integer <> activity_year
      or coalesce(c.emergency_contact_phone, '') = ''
    ) then
      raise exception 'sport_file_missing';
    end if;
  end if;

  -- Checked before capacity: the workshop row is already locked above, so
  -- this is race-free for this workshop, and a member re-clicking "register"
  -- on a now-full workshop gets a clear "already registered" instead of a
  -- misleading "full" (technically true, but not the useful answer for them).
  select count(*) into already from workshop_registrations
    where workshop_id = p_workshop_id
      and member_id = p_member_id
      and coalesce(child_id, '00000000-0000-0000-0000-000000000000'::uuid)
        = coalesce(p_child_id, '00000000-0000-0000-0000-000000000000'::uuid);
  if already > 0 then
    raise exception 'already_registered';
  end if;

  taken := workshop_seats_taken(p_workshop_id);

  insert into workshop_registrations (workshop_id, member_id, child_id, status)
  values (p_workshop_id, p_member_id, p_child_id,
          case when taken >= w.capacity then 'waitlist' else 'confirmed' end)
  returning * into reg;
  return reg;
exception
  when unique_violation then
    raise exception 'already_registered';
end;
$$;

revoke execute on function register_for_workshop(uuid, text, uuid) from public, anon, authenticated;

-- Guest sign-up, same locking as register_for_workshop. Guests have no
-- waitlist: without an account they couldn't be told apart when a seat frees up.
create or replace function register_guest_for_workshop(
  p_workshop_id uuid,
  p_full_name text,
  p_email text,
  p_phone text,
  p_people integer
)
returns workshop_guest_registrations
language plpgsql
as $$
declare
  w workshops;
  reg workshop_guest_registrations;
begin
  select * into w from workshops where id = p_workshop_id for update;
  if not found then
    raise exception 'workshop_not_found';
  end if;
  if w.starts_at < now() then
    raise exception 'workshop_past';
  end if;
  if not w.registrations_open then
    raise exception 'workshop_closed';
  end if;
  if w.registration_deadline is not null and now() > w.registration_deadline then
    raise exception 'deadline_passed';
  end if;

  if exists (
    select 1 from workshop_guest_registrations
    where workshop_id = p_workshop_id and lower(email) = lower(p_email)
  ) then
    raise exception 'already_registered';
  end if;

  if workshop_seats_taken(p_workshop_id) + p_people > w.capacity then
    raise exception 'workshop_full';
  end if;

  insert into workshop_guest_registrations (workshop_id, full_name, email, phone, people)
  values (p_workshop_id, p_full_name, p_email, p_phone, p_people)
  returning * into reg;
  return reg;
exception
  when unique_violation then
    raise exception 'already_registered';
end;
$$;

revoke execute on function register_guest_for_workshop(uuid, text, text, text, integer) from public, anon, authenticated;

-- Fills freed seats from the waitlist, oldest sign-up first. Called by the
-- server after a cancellation, a removal or a capacity increase; returns the
-- promoted rows so their families can be emailed.
create or replace function promote_workshop_waitlist(p_workshop_id uuid)
returns setof workshop_registrations
language plpgsql
as $$
declare
  w workshops;
  free_seats integer;
  reg workshop_registrations;
begin
  select * into w from workshops where id = p_workshop_id for update;
  if not found or w.starts_at < now() then
    return;
  end if;

  free_seats := w.capacity - workshop_seats_taken(p_workshop_id);
  if free_seats <= 0 then
    return;
  end if;

  for reg in
    update workshop_registrations set status = 'confirmed'
    where id in (
      select id from workshop_registrations
      where workshop_id = p_workshop_id and status = 'waitlist'
      order by created_at, id
      limit free_seats
    )
    returning *
  loop
    return next reg;
  end loop;
end;
$$;

revoke execute on function promote_workshop_waitlist(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Group messages sent by the Bureau from the admin Messages tab (history
-- only — the emails themselves go out through Resend). audience: 'all',
-- 'coop' (acquéreurs), 'paid' (members in good standing), 'bureau' (the
-- Bureau Exécutif and active admins) or 'custom' (members ticked one by one).
-- ---------------------------------------------------------------------------
create table if not exists member_messages (
  id uuid primary key default gen_random_uuid(),
  subject text not null,
  body text not null,
  audience text not null check (audience in ('all', 'coop', 'paid', 'bureau', 'custom')),
  sent_count integer not null,
  sent_by_email text not null,
  sent_by_name text not null,
  created_at timestamptz not null default now()
);

alter table member_messages drop constraint if exists member_messages_audience_check;
alter table member_messages add constraint member_messages_audience_check
  check (audience in ('all', 'coop', 'paid', 'bureau', 'custom'));

alter table member_messages enable row level security;

-- ---------------------------------------------------------------------------
-- Member surveys (sondages), created by the Bureau Exécutif. Questions are
-- JSON (shape: src/lib/surveys.ts) and frozen once the survey is published.
-- ---------------------------------------------------------------------------
create table if not exists surveys (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  questions jsonb not null default '[]'::jsonb,
  is_anonymous boolean not null default false,
  -- Members can see the aggregated results once the survey is closed.
  results_visible boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  closes_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now()
);

alter table surveys enable row level security;

-- Who took part (one row per member and survey: enforces a single answer and
-- gives the participation rate), kept apart from what they answered.
create table if not exists survey_participants (
  survey_id uuid not null references surveys (id) on delete cascade,
  member_id text not null references members (member_id) on delete cascade,
  submitted_at timestamptz not null default now(),
  primary key (survey_id, member_id)
);

alter table survey_participants enable row level security;

-- What was answered. member_id is null for anonymous surveys, and there's
-- deliberately no timestamp, so an anonymous response can't be matched to a
-- participant by submission time.
create table if not exists survey_responses (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references surveys (id) on delete cascade,
  member_id text references members (member_id) on delete cascade,
  answers jsonb not null
);

create index if not exists survey_responses_survey_idx on survey_responses (survey_id);

alter table survey_responses enable row level security;

-- Records participation and the response together, so a member can never end
-- up counted without an answer (or answer twice). Answers are validated by the
-- server beforehand (src/lib/surveys.ts). service_role only.
create or replace function submit_survey_response(p_survey_id uuid, p_member_id text, p_answers jsonb)
returns void
language plpgsql
as $$
declare
  s surveys;
begin
  select * into s from surveys where id = p_survey_id for share;
  if not found then
    raise exception 'survey_not_found';
  end if;
  if s.status <> 'open' or (s.closes_at is not null and now() > s.closes_at) then
    raise exception 'survey_closed';
  end if;

  insert into survey_participants (survey_id, member_id) values (p_survey_id, p_member_id);
  insert into survey_responses (survey_id, member_id, answers)
  values (p_survey_id, case when s.is_anonymous then null else p_member_id end, p_answers);
exception
  when unique_violation then
    raise exception 'already_answered';
end;
$$;

revoke execute on function submit_survey_response(uuid, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Planification (Bureau Exécutif) : calendrier de l'Association, réunions
-- (ordre du jour + procès-verbal) et tâches du Bureau. Visible et modifiable
-- uniquement depuis le tableau de bord admin (service role, pas d'accès public).
-- ---------------------------------------------------------------------------
create table if not exists planning_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  -- 'evenement' = activité de l'Association, 'reunion' = réunion du Bureau ou AG,
  -- 'echeance' = date limite (dépôt, renouvellement, demande de subvention...).
  kind text not null default 'evenement' check (kind in ('evenement', 'reunion', 'echeance')),
  starts_on date not null,
  start_time text check (start_time is null or start_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  ends_on date,
  location text,
  status text not null default 'propose' check (status in ('propose', 'confirme', 'termine', 'annule')),
  owner text,
  description text,
  agenda text,
  minutes text,
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint planning_events_dates_check check (ends_on is null or ends_on >= starts_on)
);

create index if not exists planning_events_starts_on_idx on planning_events (starts_on);
alter table planning_events enable row level security;

create table if not exists planning_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  details text,
  owner text,
  due_on date,
  status text not null default 'a_faire' check (status in ('a_faire', 'en_cours', 'termine')),
  event_id uuid references planning_events (id) on delete set null,
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists planning_tasks_due_on_idx on planning_tasks (due_on);
alter table planning_tasks enable row level security;

-- ---------------------------------------------------------------------------
-- Partenariats (Bureau Exécutif) : fiche de chaque partenaire, entente et
-- échéance de renouvellement, prochaine action, historique des échanges.
-- Admin seulement (service role, pas d'accès public).
-- ---------------------------------------------------------------------------
create table if not exists partners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'communautaire'
    check (category in ('communautaire', 'institution', 'commanditaire', 'media', 'fournisseur', 'autre')),
  status text not null default 'actif' check (status in ('prospect', 'actif', 'en_pause', 'termine')),
  website text,
  description text,
  contact_name text,
  contact_role text,
  contact_email text,
  contact_phone text,
  agreement text,
  agreement_ends_on date,
  next_action text,
  next_action_on date,
  owner text,
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists partners_name_idx on partners (lower(name));
alter table partners enable row level security;

create table if not exists partner_interactions (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references partners (id) on delete cascade,
  occurred_on date not null,
  kind text not null default 'reunion' check (kind in ('reunion', 'courriel', 'appel', 'evenement', 'autre')),
  summary text not null,
  created_by_email text,
  created_by_name text,
  created_at timestamptz not null default now()
);

create index if not exists partner_interactions_partner_idx on partner_interactions (partner_id, occurred_on desc);
alter table partner_interactions enable row level security;

-- ---------------------------------------------------------------------------
-- Paiements d'événements (Réveillon, galas, sorties payantes...) : inscription
-- publique sur le site, paiement par virement Interac, confirmation par le
-- Bureau et reçu numéroté envoyé par courriel. Admin seulement côté lecture ;
-- l'inscription publique passe par register_for_paid_event (service role).
-- ---------------------------------------------------------------------------
create table if not exists paid_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  -- Code court de l'événement : préfixe des références (REV26-4821) et des reçus (REC-REV26-001).
  code text not null unique check (code ~ '^[A-Z0-9]{2,10}$'),
  starts_on date not null,
  start_time text check (start_time is null or start_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  location text,
  registration_deadline date,
  -- Nombre maximal de personnes (adultes + enfants) ; vide = illimité.
  capacity integer check (capacity is null or capacity > 0),
  status text not null default 'brouillon' check (status in ('brouillon', 'ouvert', 'ferme', 'termine')),
  price_member_adult numeric(10, 2) not null default 0 check (price_member_adult >= 0),
  price_guest_adult numeric(10, 2) not null default 0 check (price_guest_adult >= 0),
  price_child numeric(10, 2) not null default 0 check (price_child >= 0),
  price_note text,
  interac_email text not null default 'acafisfinance2@gmail.com',
  interac_question text default 'Pays ?',
  interac_answer text default 'Senegal',
  receipt_seq integer not null default 0,
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists paid_events_starts_on_idx on paid_events (starts_on desc);
alter table paid_events enable row level security;

-- Âge sous lequel un enfant est gratuit (ex. 7 = « moins de 7 ans ») ; vide = pas de tarif tout-petit.
alter table paid_events add column if not exists free_child_age integer
  check (free_child_age is null or free_child_age between 1 and 17);

create table if not exists paid_event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references paid_events (id) on delete cascade,
  -- À indiquer dans le message du virement Interac.
  reference text not null unique,
  full_name text not null,
  email text,
  phone text,
  is_member boolean not null default false,
  member_id text,
  adults integer not null default 1 check (adults between 0 and 20),
  children integer not null default 0 check (children between 0 and 20),
  amount_due numeric(10, 2) not null default 0 check (amount_due >= 0),
  status text not null default 'en_attente'
    check (status in ('en_attente', 'partiel', 'paye', 'annule', 'rembourse')),
  amount_paid numeric(10, 2) not null default 0 check (amount_paid >= 0),
  paid_on date,
  payment_method text check (payment_method is null or payment_method in ('interac', 'comptant', 'autre')),
  payment_note text,
  receipt_number text unique,
  receipt_sent_at timestamptz,
  reminder_sent_at timestamptz,
  confirmed_by_name text,
  admin_notes text,
  source text not null default 'site' check (source in ('site', 'bureau')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint paid_event_registrations_people_check check (adults + children >= 1)
);

-- Enfants sous l'âge de gratuité : comptent dans les places, pas dans le montant.
alter table paid_event_registrations add column if not exists free_children integer not null default 0
  check (free_children between 0 and 20);
alter table paid_event_registrations drop constraint if exists paid_event_registrations_people_check;
alter table paid_event_registrations add constraint paid_event_registrations_people_check
  check (adults + children + free_children >= 1);

create index if not exists paid_event_registrations_event_idx on paid_event_registrations (event_id, created_at);
-- Une seule inscription active par courriel et par événement.
create unique index if not exists paid_event_registrations_email_uniq
  on paid_event_registrations (event_id, lower(email))
  where email is not null and status <> 'annule';
alter table paid_event_registrations enable row level security;

-- Inscription, avec verrou sur l'événement pour que deux inscriptions
-- simultanées ne dépassent pas la capacité. p_force (Bureau) ignore le statut,
-- la date limite et la capacité. p_free_children : tout-petits gratuits.
drop function if exists register_for_paid_event(uuid, text, text, text, boolean, text, integer, integer, numeric, boolean);
create or replace function register_for_paid_event(
  p_event_id uuid,
  p_full_name text,
  p_email text,
  p_phone text,
  p_is_member boolean,
  p_member_id text,
  p_adults integer,
  p_children integer,
  p_amount_due numeric,
  p_force boolean default false,
  p_free_children integer default 0
)
returns paid_event_registrations
language plpgsql
as $$
declare
  e paid_events;
  reg paid_event_registrations;
  taken integer;
  ref text;
begin
  select * into e from paid_events where id = p_event_id for update;
  if not found then
    raise exception 'event_not_found';
  end if;

  if not p_force then
    if e.status <> 'ouvert' then
      raise exception 'event_closed';
    end if;
    if e.registration_deadline is not null
       and e.registration_deadline < (now() at time zone 'America/Toronto')::date then
      raise exception 'deadline_passed';
    end if;
  end if;

  if p_email is not null and exists (
    select 1 from paid_event_registrations
    where event_id = p_event_id and lower(email) = lower(p_email) and status <> 'annule'
  ) then
    raise exception 'already_registered';
  end if;

  if not p_force and e.capacity is not null then
    select coalesce(sum(adults + children + free_children), 0) into taken
    from paid_event_registrations
    where event_id = p_event_id and status not in ('annule', 'rembourse');
    if taken + p_adults + p_children + p_free_children > e.capacity then
      raise exception 'event_full';
    end if;
  end if;

  loop
    ref := e.code || '-' || lpad(floor(random() * 10000)::int::text, 4, '0');
    exit when not exists (select 1 from paid_event_registrations where reference = ref);
  end loop;

  insert into paid_event_registrations (
    event_id, reference, full_name, email, phone, is_member, member_id,
    adults, children, free_children, amount_due, source
  )
  values (
    p_event_id, ref, p_full_name, p_email, p_phone, p_is_member, p_member_id,
    p_adults, p_children, p_free_children, p_amount_due, case when p_force then 'bureau' else 'site' end
  )
  returning * into reg;
  return reg;
exception
  when unique_violation then
    raise exception 'already_registered';
end;
$$;

revoke execute on function register_for_paid_event(uuid, text, text, text, boolean, text, integer, integer, numeric, boolean, integer)
  from public, anon, authenticated;

-- Numéro de reçu suivant pour un événement (atomique : un seul update).
create or replace function next_paid_event_receipt(p_event_id uuid)
returns integer
language sql
as $$
  update paid_events set receipt_seq = receipt_seq + 1 where id = p_event_id returning receipt_seq;
$$;

revoke execute on function next_paid_event_receipt(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Rôles et droits du Bureau, comptes invités, journal d'activité.
-- profile : préréglage de droits (gestionnaire = tout, toujours) ;
-- permissions : onglets autorisés pour les autres profils (modifiables compte
-- par compte). Les comptes existants deviennent Gestionnaire.
-- ---------------------------------------------------------------------------
alter table admins add column if not exists position text;
alter table admins add column if not exists profile text not null default 'gestionnaire'
  check (profile in ('gestionnaire', 'secretariat', 'tresorerie', 'activites', 'communication', 'personnalise', 'invite'));
-- Profil « invite » : compte partagé en lecture seule, prêté temporairement
-- (ouvert / fermé par Réactiver / Suspendre). Contrainte refaite pour les bases
-- où la colonne existait déjà sans ce profil.
alter table admins drop constraint if exists admins_profile_check;
alter table admins add constraint admins_profile_check
  check (profile in ('gestionnaire', 'secretariat', 'tresorerie', 'activites', 'communication', 'personnalise', 'invite'));
alter table admins add column if not exists permissions text[] not null default '{}';
alter table admins add column if not exists invited_by text;
alter table admins add column if not exists last_login_at timestamptz;

-- Invitation : lien envoyé par courriel, valable 7 jours, pour choisir son mot
-- de passe. Seule l'empreinte SHA-256 du jeton est gardée.
create table if not exists admin_invites (
  token_hash text primary key,
  admin_email text not null references admins (email) on delete cascade on update cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index if not exists admin_invites_email_idx on admin_invites (admin_email);
alter table admin_invites enable row level security;

-- Journal : qui a fait quoi, et quand (connexions, cotisations, membres,
-- messages, sondages, comptes...). Lecture réservée aux Gestionnaires.
create table if not exists admin_activity_log (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  admin_email text,
  admin_name text,
  action text not null,
  target text,
  details text
);
create index if not exists admin_activity_log_created_idx on admin_activity_log (created_at desc);
create index if not exists admin_activity_log_email_idx on admin_activity_log (admin_email, created_at desc);
alter table admin_activity_log enable row level security;
