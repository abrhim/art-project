-- Fix RLS infinite recursion by using SECURITY DEFINER helper functions
-- Run this in your Supabase SQL Editor

-- Drop existing profile policies
drop policy if exists "Users can view own profile" on profiles;

-- Drop existing problematic policies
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

-- Recreate Collections policies
create policy "Creator can manage collections" on collections for all using (auth.uid() = creator_id);
create policy "Invitees can view collections" on collections for select using (
  public.is_collection_member(id, auth.uid())
);

-- Recreate Collection invites policies
create policy "Creator can manage invites" on collection_invites for all using (
  public.is_collection_creator(collection_id, auth.uid())
);
create policy "Users can view their invites" on collection_invites for select using (user_id = auth.uid());
create policy "Users can accept invites by email" on collection_invites for update using (
  email = (select email from auth.users where id = auth.uid())
);

-- Recreate Artworks policies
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

-- Recreate Surveys policies
create policy "Creator can manage surveys" on surveys for all using (auth.uid() = creator_id);
create policy "Collection members can view surveys" on surveys for select using (
  public.is_collection_creator(collection_id, auth.uid())
  or public.is_collection_member(collection_id, auth.uid())
);
create policy "Anyone can view open surveys" on surveys for select using (is_open = true);

-- Fix profiles policy - allow viewing profiles of collection creators/members
create policy "Users can view own profile" on profiles for select using (auth.uid() = id);
create policy "Users can view collection creator profiles" on profiles for select using (
  exists (
    select 1 from collections c
    where c.creator_id = profiles.id
    and (
      c.creator_id = auth.uid()
      or public.is_collection_member(c.id, auth.uid())
    )
  )
);
