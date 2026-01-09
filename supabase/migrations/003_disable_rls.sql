-- Disable RLS - rely on server-side auth checks instead
-- Run this in your Supabase SQL Editor

-- Disable RLS on all tables
alter table profiles disable row level security;
alter table collections disable row level security;
alter table collection_invites disable row level security;
alter table artworks disable row level security;
alter table surveys disable row level security;
alter table questions disable row level security;
alter table survey_responses disable row level security;
alter table answers disable row level security;

-- Drop all the complex policies (optional cleanup)
drop policy if exists "Users can view own profile" on profiles;
drop policy if exists "Users can update own profile" on profiles;
drop policy if exists "Users can insert own profile" on profiles;
drop policy if exists "Users can view collection creator profiles" on profiles;
drop policy if exists "Creator can manage collections" on collections;
drop policy if exists "Invitees can view collections" on collections;
drop policy if exists "Creator can manage invites" on collection_invites;
drop policy if exists "Users can view their invites" on collection_invites;
drop policy if exists "Users can accept invites by email" on collection_invites;
drop policy if exists "Collection members can view artworks" on artworks;
drop policy if exists "Contributors can add artworks to open collections" on artworks;
drop policy if exists "Contributors can manage own artworks" on artworks;
drop policy if exists "Contributors can delete own artworks" on artworks;
drop policy if exists "Creator can manage surveys" on surveys;
drop policy if exists "Collection members can view surveys" on surveys;
drop policy if exists "Anyone can view open surveys" on surveys;
drop policy if exists "Survey creator can manage questions" on questions;
drop policy if exists "Anyone can view questions for open surveys" on questions;
drop policy if exists "Anyone can respond to open surveys" on survey_responses;
drop policy if exists "Survey creator can view responses" on survey_responses;
drop policy if exists "Respondents can view own responses" on survey_responses;
drop policy if exists "Anyone can submit answers for open surveys" on answers;
drop policy if exists "Survey creator can view answers" on answers;

-- Drop helper functions (no longer needed)
drop function if exists public.is_collection_creator;
drop function if exists public.is_collection_member;
drop function if exists public.is_collection_open;

-- Create missing profiles for ALL existing users FIRST
insert into profiles (id, email, name)
select id, email, coalesce(raw_user_meta_data->>'name', split_part(email, '@', 1))
from auth.users
where not exists (select 1 from profiles where profiles.id = auth.users.id);

-- Now add the foreign key for profiles join
alter table collections
drop constraint if exists collections_creator_profile_fkey;

alter table collections
add constraint collections_creator_profile_fkey
foreign key (creator_id) references profiles(id);
