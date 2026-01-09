-- Art Gallery Survey Application Schema
-- Run this in your Supabase SQL Editor

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- User profiles (extends auth.users)
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text,
  created_at timestamp with time zone default now()
);

-- Collections table
create table collections (
  id uuid primary key default uuid_generate_v4(),
  creator_id uuid references auth.users(id) not null,
  title text,
  description text,
  is_open_for_submissions boolean default true,
  created_at timestamp with time zone default now(),
  closed_at timestamp with time zone
);

-- Collection invites
create table collection_invites (
  id uuid primary key default uuid_generate_v4(),
  collection_id uuid references collections(id) on delete cascade not null,
  email text not null,
  invited_at timestamp with time zone default now(),
  accepted_at timestamp with time zone,
  user_id uuid references auth.users(id),
  unique(collection_id, email)
);

-- Artworks
create table artworks (
  id uuid primary key default uuid_generate_v4(),
  collection_id uuid references collections(id) on delete cascade not null,
  contributor_id uuid references auth.users(id) not null,
  title text not null,
  artist_name text,
  description text,
  image_data text not null,
  image_mime_type text not null,
  source_url text,
  created_at timestamp with time zone default now()
);

-- Surveys
create table surveys (
  id uuid primary key default uuid_generate_v4(),
  collection_id uuid references collections(id) on delete cascade not null,
  creator_id uuid references auth.users(id) not null,
  title text not null,
  is_open boolean default true,
  ai_summary text,
  created_at timestamp with time zone default now(),
  closed_at timestamp with time zone
);

-- Question type enum
create type question_type as enum ('open_answer', 'boolean', 'scale_1_10');

-- Questions
create table questions (
  id uuid primary key default uuid_generate_v4(),
  survey_id uuid references surveys(id) on delete cascade not null,
  question_text text not null,
  question_type question_type not null,
  order_index integer not null,
  created_at timestamp with time zone default now()
);

-- Survey responses
create table survey_responses (
  id uuid primary key default uuid_generate_v4(),
  survey_id uuid references surveys(id) on delete cascade not null,
  respondent_email text,
  respondent_name text,
  respondent_id uuid references auth.users(id),
  created_at timestamp with time zone default now()
);

-- Answers
create table answers (
  id uuid primary key default uuid_generate_v4(),
  response_id uuid references survey_responses(id) on delete cascade not null,
  question_id uuid references questions(id) on delete cascade not null,
  artwork_id uuid references artworks(id) on delete cascade not null,
  answer_text text,
  answer_boolean boolean,
  answer_scale integer check (answer_scale >= 1 and answer_scale <= 10),
  created_at timestamp with time zone default now()
);

-- Enable Row Level Security
alter table profiles enable row level security;
alter table collections enable row level security;
alter table collection_invites enable row level security;
alter table artworks enable row level security;
alter table surveys enable row level security;
alter table questions enable row level security;
alter table survey_responses enable row level security;
alter table answers enable row level security;

-- Helper functions to avoid RLS recursion (SECURITY DEFINER bypasses RLS)
create or replace function public.is_collection_creator(collection_id uuid, user_id uuid)
returns boolean as $$
  select exists (
    select 1 from collections c
    where c.id = collection_id and c.creator_id = user_id
  );
$$ language sql security definer stable;

create or replace function public.is_collection_member(collection_id uuid, user_id uuid)
returns boolean as $$
  select exists (
    select 1 from collection_invites ci
    where ci.collection_id = is_collection_member.collection_id
    and ci.user_id = is_collection_member.user_id
  );
$$ language sql security definer stable;

create or replace function public.is_collection_open(collection_id uuid)
returns boolean as $$
  select exists (
    select 1 from collections c
    where c.id = collection_id and c.is_open_for_submissions = true
  );
$$ language sql security definer stable;

-- Profiles policies
create policy "Users can view own profile" on profiles for select using (auth.uid() = id);
create policy "Users can update own profile" on profiles for update using (auth.uid() = id);
create policy "Users can insert own profile" on profiles for insert with check (auth.uid() = id);

-- Collections policies
create policy "Creator can manage collections" on collections for all using (auth.uid() = creator_id);
create policy "Invitees can view collections" on collections for select using (
  public.is_collection_member(id, auth.uid())
);

-- Collection invites policies
create policy "Creator can manage invites" on collection_invites for all using (
  public.is_collection_creator(collection_id, auth.uid())
);
create policy "Users can view their invites" on collection_invites for select using (user_id = auth.uid());
create policy "Users can accept invites by email" on collection_invites for update using (
  email = (select email from auth.users where id = auth.uid())
);

-- Artworks policies
create policy "Collection members can view artworks" on artworks for select using (
  public.is_collection_creator(collection_id, auth.uid())
  or public.is_collection_member(collection_id, auth.uid())
);
create policy "Contributors can add artworks to open collections" on artworks for insert with check (
  auth.uid() = contributor_id
  and public.is_collection_open(collection_id)
  and (
    public.is_collection_creator(collection_id, auth.uid())
    or public.is_collection_member(collection_id, auth.uid())
  )
);
create policy "Contributors can manage own artworks" on artworks for update using (auth.uid() = contributor_id);
create policy "Contributors can delete own artworks" on artworks for delete using (auth.uid() = contributor_id);

-- Surveys policies
create policy "Creator can manage surveys" on surveys for all using (auth.uid() = creator_id);
create policy "Collection members can view surveys" on surveys for select using (
  public.is_collection_creator(collection_id, auth.uid())
  or public.is_collection_member(collection_id, auth.uid())
);
create policy "Anyone can view open surveys" on surveys for select using (is_open = true);

-- Questions policies
create policy "Survey creator can manage questions" on questions for all using (
  exists (select 1 from surveys where surveys.id = questions.survey_id and surveys.creator_id = auth.uid())
);
create policy "Anyone can view questions for open surveys" on questions for select using (
  exists (select 1 from surveys where surveys.id = questions.survey_id and surveys.is_open = true)
);

-- Survey responses policies
create policy "Anyone can respond to open surveys" on survey_responses for insert with check (
  exists (select 1 from surveys where surveys.id = survey_responses.survey_id and surveys.is_open = true)
);
create policy "Survey creator can view responses" on survey_responses for select using (
  exists (select 1 from surveys where surveys.id = survey_responses.survey_id and surveys.creator_id = auth.uid())
);
create policy "Respondents can view own responses" on survey_responses for select using (respondent_id = auth.uid());

-- Answers policies
create policy "Anyone can submit answers for open surveys" on answers for insert with check (
  exists (
    select 1 from survey_responses
    join surveys on surveys.id = survey_responses.survey_id
    where survey_responses.id = answers.response_id and surveys.is_open = true
  )
);
create policy "Survey creator can view answers" on answers for select using (
  exists (
    select 1 from survey_responses
    join surveys on surveys.id = survey_responses.survey_id
    where survey_responses.id = answers.response_id and surveys.creator_id = auth.uid()
  )
);

-- Function to create profile on signup
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)));
  return new;
end;
$$ language plpgsql security definer;

-- Trigger for new user
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Function to link invites when user signs up
create or replace function public.link_invites_on_signup()
returns trigger as $$
begin
  update public.collection_invites
  set user_id = new.id, accepted_at = now()
  where email = new.email and user_id is null;
  return new;
end;
$$ language plpgsql security definer;

-- Trigger to link invites
drop trigger if exists on_auth_user_created_link_invites on auth.users;
create trigger on_auth_user_created_link_invites
  after insert on auth.users
  for each row execute procedure public.link_invites_on_signup();

-- Indexes for performance
create index idx_collections_creator on collections(creator_id);
create index idx_collection_invites_collection on collection_invites(collection_id);
create index idx_collection_invites_email on collection_invites(email);
create index idx_collection_invites_user on collection_invites(user_id);
create index idx_artworks_collection on artworks(collection_id);
create index idx_artworks_contributor on artworks(contributor_id);
create index idx_surveys_collection on surveys(collection_id);
create index idx_questions_survey on questions(survey_id);
create index idx_survey_responses_survey on survey_responses(survey_id);
create index idx_answers_response on answers(response_id);
create index idx_answers_question on answers(question_id);
create index idx_answers_artwork on answers(artwork_id);
