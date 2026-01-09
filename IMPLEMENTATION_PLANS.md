# Atomic Implementation Plans

## Plan 1: Project Initialization

### Steps
1. Create React Router v7 project using the official template
2. Install dependencies:
   - `@supabase/supabase-js`
   - `@google/generative-ai` (Gemini)
   - `vaul` (drawer component)
   - `zod` (validation)
   - `sonner` (toast notifications)
3. Initialize shadcn/ui with custom theme
4. Configure Tailwind with museum design tokens
5. Add custom fonts (Playfair Display, Inter)

### Files Created
- `package.json`
- `vite.config.ts`
- `tailwind.config.ts`
- `app/root.tsx`
- `app/routes.ts`
- `app/styles/globals.css`

---

## Plan 2: Supabase Configuration

### Steps
1. Create Supabase client files (server + client)
2. Set up environment variables
3. Create database schema SQL
4. Define TypeScript types for all tables
5. Set up RLS policies

### Files Created
- `app/lib/supabase.server.ts`
- `app/lib/supabase.client.ts`
- `app/lib/database.types.ts`
- `supabase/migrations/001_initial_schema.sql`

### Database Schema SQL
```sql
-- Enable UUID extension
create extension if not exists "uuid-ossp";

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
  user_id uuid references auth.users(id)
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

-- Questions
create type question_type as enum ('open_answer', 'boolean', 'scale_1_10');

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

-- User profiles (extends auth.users)
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text,
  created_at timestamp with time zone default now()
);

-- RLS Policies
alter table collections enable row level security;
alter table collection_invites enable row level security;
alter table artworks enable row level security;
alter table surveys enable row level security;
alter table questions enable row level security;
alter table survey_responses enable row level security;
alter table answers enable row level security;
alter table profiles enable row level security;

-- Profiles: Users can read/update their own profile
create policy "Users can view own profile" on profiles for select using (auth.uid() = id);
create policy "Users can update own profile" on profiles for update using (auth.uid() = id);
create policy "Users can insert own profile" on profiles for insert with check (auth.uid() = id);

-- Collections: Creator can do anything, invitees can view
create policy "Creator can manage collections" on collections for all using (auth.uid() = creator_id);
create policy "Invitees can view collections" on collections for select using (
  exists (
    select 1 from collection_invites
    where collection_invites.collection_id = collections.id
    and collection_invites.user_id = auth.uid()
  )
);

-- Collection invites: Creator can manage, invitees can view their own
create policy "Creator can manage invites" on collection_invites for all using (
  exists (select 1 from collections where collections.id = collection_invites.collection_id and collections.creator_id = auth.uid())
);
create policy "Users can view their invites" on collection_invites for select using (user_id = auth.uid() or email = auth.email());

-- Artworks: Contributors can add, collection members can view
create policy "Collection members can view artworks" on artworks for select using (
  exists (select 1 from collections where collections.id = artworks.collection_id and collections.creator_id = auth.uid())
  or exists (select 1 from collection_invites where collection_invites.collection_id = artworks.collection_id and collection_invites.user_id = auth.uid())
);
create policy "Contributors can add artworks" on artworks for insert with check (
  auth.uid() = contributor_id and (
    exists (select 1 from collections where collections.id = artworks.collection_id and collections.creator_id = auth.uid())
    or exists (select 1 from collection_invites where collection_invites.collection_id = artworks.collection_id and collection_invites.user_id = auth.uid())
  )
);
create policy "Contributors can manage own artworks" on artworks for all using (auth.uid() = contributor_id);

-- Surveys: Creator can manage
create policy "Creator can manage surveys" on surveys for all using (auth.uid() = creator_id);
create policy "Collection members can view surveys" on surveys for select using (
  exists (select 1 from collections where collections.id = surveys.collection_id and collections.creator_id = auth.uid())
  or exists (select 1 from collection_invites where collection_invites.collection_id = surveys.collection_id and collection_invites.user_id = auth.uid())
);
create policy "Anyone can view open surveys" on surveys for select using (is_open = true);

-- Questions: Survey creator can manage, anyone can view for open surveys
create policy "Survey creator can manage questions" on questions for all using (
  exists (select 1 from surveys where surveys.id = questions.survey_id and surveys.creator_id = auth.uid())
);
create policy "Anyone can view questions for open surveys" on questions for select using (
  exists (select 1 from surveys where surveys.id = questions.survey_id and surveys.is_open = true)
);

-- Survey responses: Anyone can create for open surveys, creator can view
create policy "Anyone can respond to open surveys" on survey_responses for insert with check (
  exists (select 1 from surveys where surveys.id = survey_responses.survey_id and surveys.is_open = true)
);
create policy "Survey creator can view responses" on survey_responses for select using (
  exists (select 1 from surveys where surveys.id = survey_responses.survey_id and surveys.creator_id = auth.uid())
);
create policy "Respondents can view own responses" on survey_responses for select using (respondent_id = auth.uid());

-- Answers: Same as responses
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
  values (new.id, new.email, new.raw_user_meta_data->>'name');
  return new;
end;
$$ language plpgsql security definer;

-- Trigger for new user
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
```

---

## Plan 3: Core UI Components

### Steps
1. Initialize shadcn/ui
2. Add required shadcn components:
   - Button, Input, Label, Textarea
   - Card, Dialog, Drawer (vaul)
   - Form, Select, Checkbox
   - Avatar, Badge, Separator
   - Toast (sonner), Skeleton
3. Create ResponsiveDialog component
4. Create EmptyState component
5. Create LoadingState component
6. Set up museum theme colors

### Files Created
- `app/components/ui/*.tsx` (shadcn components)
- `app/components/responsive-dialog.tsx`
- `app/components/empty-state.tsx`
- `app/components/loading-state.tsx`
- `app/hooks/use-media-query.ts`

---

## Plan 4: Layout Components

### Steps
1. Create RootLayout with global navigation
2. Create DashboardLayout with sidebar
3. Create PublicLayout for survey taking
4. Implement global loading indicator
5. Add auth state to layouts

### Files Created
- `app/components/layout/root-layout.tsx`
- `app/components/layout/dashboard-layout.tsx`
- `app/components/layout/public-layout.tsx`
- `app/components/layout/nav.tsx`
- `app/components/layout/sidebar.tsx`

---

## Plan 5: Authentication

### Steps
1. Create auth utility functions
2. Build login page with form
3. Build register page with form
4. Handle OAuth callback
5. Add auth protection to routes
6. Create user profile management

### Files Created
- `app/lib/auth.server.ts`
- `app/routes/auth/login.tsx`
- `app/routes/auth/register.tsx`
- `app/routes/auth/callback.tsx`
- `app/routes/auth/logout.tsx`

### Auth Flow
1. User submits email/password
2. Supabase validates and returns session
3. Session stored in cookies
4. Protected routes check session in loader
5. Redirect to login if no session

---

## Plan 6: Dashboard & Collections

### Steps
1. Create dashboard index route
2. List user's collections
3. Create new collection form
4. Collection detail page
5. Collection settings (close submissions, title)

### Files Created
- `app/routes/dashboard.tsx`
- `app/routes/collections/new.tsx`
- `app/routes/collections/$id.tsx`
- `app/routes/collections/$id.settings.tsx`

---

## Plan 7: Image Upload System

### Steps
1. Create image utility functions
2. Build ImageUploader component
3. Handle file drop/select
4. Handle URL paste
5. Validate image types
6. Encode to base64
7. Show upload progress/status
8. Display success/error states

### Files Created
- `app/lib/image-utils.ts`
- `app/components/artwork/image-uploader.tsx`
- `app/routes/collections/$id.upload.tsx`

### Image Utils Functions
```typescript
// Validate file type
function isValidImageType(mimeType: string): boolean

// Validate file size (max 5MB)
function isValidFileSize(size: number): boolean

// Encode file to base64
async function encodeFileToBase64(file: File): Promise<string>

// Fetch and encode URL
async function fetchAndEncodeUrl(url: string): Promise<{data: string, mimeType: string}>

// Validate URL is direct image
async function validateImageUrl(url: string): Promise<boolean>
```

---

## Plan 8: Collection Invites

### Steps
1. Create invite form component
2. Generate invite message with link
3. Save invited emails to database
4. Show copy-to-clipboard functionality
5. Handle invite acceptance on signup/login

### Files Created
- `app/routes/collections/$id.invite.tsx`
- `app/components/invite-form.tsx`

---

## Plan 9: Artwork Management

### Steps
1. Create ArtworkCard component
2. Create ArtworkGrid component
3. Display artwork detail modal
4. Edit/delete artwork functionality
5. Batch upload handling

### Files Created
- `app/components/artwork/artwork-card.tsx`
- `app/components/artwork/artwork-grid.tsx`
- `app/components/artwork/artwork-detail.tsx`

---

## Plan 10: Survey Creation

### Steps
1. Create survey form page
2. Build QuestionBuilder component
3. Support 1-6 questions
4. Question type selection
5. Question ordering
6. Save survey to database

### Files Created
- `app/routes/collections/$id.surveys/new.tsx`
- `app/components/survey/question-builder.tsx`

---

## Plan 11: Survey Taking

### Steps
1. Create public survey route
2. Display artwork with questions
3. Navigation between artworks
4. Answer storage in local state
5. Final submission with email capture
6. Save all responses to database

### Files Created
- `app/routes/surveys/$surveyId.take.tsx`
- `app/routes/surveys/$surveyId.complete.tsx`
- `app/components/survey/survey-question.tsx`
- `app/components/survey/survey-progress.tsx`

---

## Plan 12: Results Display

### Steps
1. Create results summary page
2. Build BooleanResult component (true/false counts)
3. Build ScaleResult component (mean + statistics)
4. Build OpenAnswerResult component (count + list)
5. Detail modals using ResponsiveDialog
6. Aggregate calculations

### Files Created
- `app/routes/collections/$id.surveys/$surveyId.tsx`
- `app/components/survey/results/results-summary.tsx`
- `app/components/survey/results/boolean-result.tsx`
- `app/components/survey/results/scale-result.tsx`
- `app/components/survey/results/open-answer-result.tsx`

### Statistics Functions
```typescript
// Calculate mean
function calculateMean(values: number[]): number

// Calculate median
function calculateMedian(values: number[]): number

// Calculate mode
function calculateMode(values: number[]): number[]

// Aggregate boolean responses
function aggregateBooleans(values: boolean[]): {trueCount: number, falseCount: number}
```

---

## Plan 13: Gemini AI Summary

### Steps
1. Set up Gemini client
2. Create summary generation function
3. Trigger on survey close
4. Store summary in database
5. Display summary on results page

### Files Created
- `app/lib/gemini.server.ts`

### Gemini Prompt Template
```
You are a sophisticated museum curator writing about an art survey.
Summarize the following survey responses in an eloquent, curatorial tone.
Be insightful about the artistic principles evaluated.

Survey: {surveyTitle}
Questions and aggregate responses:
{formattedResponses}

Write a 2-3 paragraph summary that a museum visitor would find enlightening.
```

---

## Plan 14: Polish & Refinement

### Steps
1. Add loading skeletons everywhere
2. Implement empty states
3. Add error boundaries
4. Refine responsive design
5. Add toast notifications
6. Keyboard navigation
7. Focus management
8. Reduced motion support

---

## Validation Schemas (Zod)

```typescript
// Collection
const createCollectionSchema = z.object({
  description: z.string().min(1, "Description is required").max(500),
});

// Artwork
const createArtworkSchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  artistName: z.string().max(200).optional(),
  description: z.string().max(1000).optional(),
  imageData: z.string().min(1, "Image is required"),
  imageMimeType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]),
  sourceUrl: z.string().url().optional(),
});

// Survey
const createSurveySchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  questions: z.array(z.object({
    questionText: z.string().min(1, "Question is required").max(500),
    questionType: z.enum(["open_answer", "boolean", "scale_1_10"]),
  })).min(1).max(6),
});

// Survey Response
const submitResponseSchema = z.object({
  email: z.string().email("Valid email required"),
  name: z.string().min(1, "Name is required").max(200),
  answers: z.array(z.object({
    questionId: z.string().uuid(),
    artworkId: z.string().uuid(),
    answerText: z.string().optional(),
    answerBoolean: z.boolean().optional(),
    answerScale: z.number().min(1).max(10).optional(),
  })),
});
```
