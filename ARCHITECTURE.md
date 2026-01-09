# Art Gallery Survey Application - Master Architecture

## Overview

A collaborative art gallery platform where users create collections, invite contributors to add artwork, and run surveys to gather artistic critiques. Features a classic museum aesthetic with clean, sophisticated design.

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Framework | React Router v7 (Framework Mode) |
| Build Tool | Vite |
| Styling | Tailwind CSS + shadcn/ui |
| Database | Supabase PostgreSQL |
| Auth | Supabase Auth |
| Image Storage | Base64 encoded in PostgreSQL |
| AI Summary | Google Gemini API |

---

## Design Personality: Museum Classic (Enterprise-Elegant Hybrid)

| Trait | Implementation |
|-------|----------------|
| Font | Serif for headlines (Playfair Display), Sans for body (Inter) |
| Radius | `rounded` (4px) - clean, classic edges |
| Color | Warm neutrals, ivory backgrounds, deep charcoal text, gold accents |
| Tone | Sophisticated, curatorial, refined |

---

## Core Data Model

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│     Users       │────<│   Collections   │────<│    Artworks     │
└─────────────────┘     └─────────────────┘     └─────────────────┘
        │                       │                       │
        │                       │                       │
        ▼                       ▼                       ▼
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│ CollectionInvites│    │    Surveys      │────<│   Questions     │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                                │                       │
                                │                       │
                                ▼                       ▼
                        ┌─────────────────┐     ┌─────────────────┐
                        │ SurveyResponses │────<│    Answers      │
                        └─────────────────┘     └─────────────────┘
```

### Database Tables

#### users (Supabase Auth managed)
- `id` (uuid, PK)
- `email` (text)
- `name` (text)
- `created_at` (timestamp)

#### collections
- `id` (uuid, PK)
- `creator_id` (uuid, FK -> users)
- `title` (text, nullable until closed)
- `description` (text)
- `is_open_for_submissions` (boolean, default true)
- `created_at` (timestamp)
- `closed_at` (timestamp, nullable)

#### collection_invites
- `id` (uuid, PK)
- `collection_id` (uuid, FK -> collections)
- `email` (text)
- `invited_at` (timestamp)
- `accepted_at` (timestamp, nullable)
- `user_id` (uuid, FK -> users, nullable) - linked when user signs up/accepts

#### artworks
- `id` (uuid, PK)
- `collection_id` (uuid, FK -> collections)
- `contributor_id` (uuid, FK -> users)
- `title` (text)
- `artist_name` (text, optional)
- `description` (text, optional)
- `image_data` (text) - base64 encoded image
- `image_mime_type` (text) - e.g., 'image/jpeg'
- `source_url` (text, optional) - if uploaded via URL
- `created_at` (timestamp)

#### surveys
- `id` (uuid, PK)
- `collection_id` (uuid, FK -> collections)
- `creator_id` (uuid, FK -> users)
- `title` (text)
- `is_open` (boolean, default true)
- `ai_summary` (text, nullable) - Gemini summary after closing
- `created_at` (timestamp)
- `closed_at` (timestamp, nullable)

#### questions
- `id` (uuid, PK)
- `survey_id` (uuid, FK -> surveys)
- `question_text` (text)
- `question_type` (enum: 'open_answer', 'boolean', 'scale_1_10')
- `order_index` (integer)
- `created_at` (timestamp)

#### survey_responses
- `id` (uuid, PK)
- `survey_id` (uuid, FK -> surveys)
- `respondent_email` (text) - for non-registered users
- `respondent_name` (text) - for non-registered users
- `respondent_id` (uuid, FK -> users, nullable) - if registered
- `created_at` (timestamp)

#### answers
- `id` (uuid, PK)
- `response_id` (uuid, FK -> survey_responses)
- `question_id` (uuid, FK -> questions)
- `artwork_id` (uuid, FK -> artworks)
- `answer_text` (text, nullable) - for open_answer
- `answer_boolean` (boolean, nullable) - for boolean
- `answer_scale` (integer, nullable) - for scale_1_10 (1-10)
- `created_at` (timestamp)

---

## Application Routes

```
/                           # Landing page - hero + sign in CTA
/auth/login                 # Sign in
/auth/register              # Create account
/auth/callback              # OAuth callback

/dashboard                  # User's collections list
/collections/new            # Create new collection

/collections/:id            # Collection detail - view artworks
/collections/:id/invite     # Invite contributors
/collections/:id/upload     # Add artwork (single or batch)
/collections/:id/settings   # Collection settings, close submissions

/collections/:id/surveys           # List surveys for collection
/collections/:id/surveys/new       # Create new survey
/collections/:id/surveys/:surveyId # Survey detail & results
/collections/:id/surveys/:surveyId/take # Take survey (public-ish)

/surveys/:surveyId/take     # Public survey taking (via shared link)
/surveys/:surveyId/complete # Survey completion + email capture
```

---

## Key User Flows

### Flow 1: Create Collection & Invite
1. User signs in
2. User creates collection (auto-generates invite message)
3. User copies invite message with link
4. User manually sends to friends via email/message
5. Invited users sign up or sign in, join collection

### Flow 2: Add Artwork
1. Contributor navigates to collection
2. Clicks "Add Artwork"
3. Either:
   - Uploads image files (validates type, encodes to base64)
   - Pastes image URLs (fetches, validates, encodes)
4. Adds metadata (title, artist, description)
5. System validates encoding success
6. Shows success/error feedback

### Flow 3: Create & Share Survey
1. Collection creator closes submissions
2. Creates survey with 1-6 questions
3. Chooses question types (open, boolean, 1-10 scale)
4. Gets shareable link
5. Shares with contributors + non-users

### Flow 4: Take Survey
1. User opens survey link
2. Sees artwork + all questions simultaneously
3. Answers questions for each piece
4. Navigates through all artworks
5. At end, non-registered users provide email/name
6. Responses saved

### Flow 5: View Results
1. Survey creator closes survey
2. AI summary generated via Gemini
3. Results displayed per artwork:
   - Boolean: True/False counts (click for detail)
   - Scale: Mean displayed (click for mean/median/mode + individual)
   - Open: Count shown (click for all responses)

---

## Component Architecture

### Layout Components
- `RootLayout` - Global nav, auth state, theme
- `DashboardLayout` - Sidebar for authenticated users
- `PublicLayout` - Clean layout for public survey taking

### Core UI Components
- `ResponsiveDialog` - Dialog on desktop, Drawer (vaul) on mobile
- `ArtworkCard` - Display single artwork with metadata
- `ArtworkGrid` - Gallery grid of artworks
- `EmptyState` - Icon + message + CTA for empty lists
- `LoadingState` - Skeleton loaders with museum aesthetic

### Form Components
- `ImageUploader` - Drag/drop + URL paste + batch upload
- `QuestionBuilder` - Create survey questions
- `SurveyQuestion` - Render individual question by type
- `InviteForm` - Email list input with message preview

### Results Components
- `ResultsSummary` - Aggregate view per artwork
- `BooleanResult` - True/false bars with counts
- `ScaleResult` - Mean display with statistics dialog
- `OpenAnswerResult` - Count with expandable list

---

## Image Handling Strategy

### Accepted Types
- JPEG (`image/jpeg`)
- PNG (`image/png`)
- WebP (`image/webp`)
- GIF (`image/gif`) - static only

### Size Limits
- Max file size: 5MB per image
- Recommended: Compress before upload

### URL Validation
- Must return image content-type
- Must be direct link (not HTML page)
- Fetch and validate before encoding

### Encoding Process
1. Validate file type
2. Read as ArrayBuffer
3. Convert to base64
4. Prefix with data URI scheme
5. Store in database

### Display
- Render via `<img src={imageData}>` directly

---

## Responsive Dialog Implementation

```tsx
// Uses shadcn Dialog + vaul Drawer
// Detects viewport with useMediaQuery hook
// < 768px: Drawer (slides up from bottom)
// >= 768px: Dialog (centered modal)

interface ResponsiveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}
```

---

## Supabase Configuration Requirements

### Auth Settings
- Enable Email/Password auth
- Configure Site URL and Redirect URLs
- (Optional) Enable OAuth providers

### Database Policies (RLS)
- Collections: Creator can CRUD, invitees can read/add artworks
- Artworks: Creator + collection members can CRUD
- Surveys: Collection creator can CRUD
- Responses: Anyone with link can create, creator can read

### API Keys Used
- `VITE_SUPABASE_URL` - Public Supabase URL
- `VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY` - Anon/public key

---

## Error Handling Strategy

### Image Upload Errors
- Invalid file type: "Please upload a JPEG, PNG, WebP, or GIF image"
- File too large: "Image must be under 5MB. Try compressing it first"
- URL not an image: "This URL doesn't point to an image file"
- Encoding failed: "We couldn't process this image. Please try another"

### Form Validation (Zod)
- All forms use Zod schemas
- Errors returned as structured field errors
- Displayed inline with form fields

### Network Errors
- Show toast with retry option
- Graceful degradation where possible

---

## Museum Design System

### Typography
```css
--font-heading: 'Playfair Display', serif;
--font-body: 'Inter', sans-serif;
```

### Color Palette
```css
--color-ivory: #FFFFF0;
--color-cream: #FDFBF7;
--color-charcoal: #2C2C2C;
--color-warm-gray: #6B6B6B;
--color-gold: #C9A961;
--color-muted-gold: #D4C4A8;
```

### Spacing Scale
4, 8, 12, 16, 24, 32, 48, 64, 96, 128 (px)

### Component Styling
- Cards: Subtle shadow, cream background, thin border
- Buttons: Gold accent for primary, charcoal outline for secondary
- Forms: Warm gray labels, charcoal input text
- Headings: Playfair Display, tracking-tight

---

## File Structure

```
app/
├── root.tsx
├── routes.ts
├── entry.client.tsx
├── entry.server.tsx
├── routes/
│   ├── _index.tsx                    # Landing
│   ├── auth/
│   │   ├── login.tsx
│   │   ├── register.tsx
│   │   └── callback.tsx
│   ├── dashboard.tsx                 # Dashboard layout + index
│   ├── collections/
│   │   ├── new.tsx
│   │   ├── $id.tsx                   # Collection detail
│   │   ├── $id.invite.tsx
│   │   ├── $id.upload.tsx
│   │   ├── $id.settings.tsx
│   │   └── $id.surveys/
│   │       ├── _index.tsx
│   │       ├── new.tsx
│   │       └── $surveyId.tsx
│   └── surveys/
│       ├── $surveyId.take.tsx
│       └── $surveyId.complete.tsx
├── components/
│   ├── ui/                           # shadcn components
│   ├── layout/
│   │   ├── root-layout.tsx
│   │   ├── dashboard-layout.tsx
│   │   └── public-layout.tsx
│   ├── artwork/
│   │   ├── artwork-card.tsx
│   │   ├── artwork-grid.tsx
│   │   └── image-uploader.tsx
│   ├── survey/
│   │   ├── question-builder.tsx
│   │   ├── survey-question.tsx
│   │   └── results/
│   │       ├── results-summary.tsx
│   │       ├── boolean-result.tsx
│   │       ├── scale-result.tsx
│   │       └── open-answer-result.tsx
│   ├── responsive-dialog.tsx
│   └── empty-state.tsx
├── lib/
│   ├── supabase.server.ts
│   ├── supabase.client.ts
│   ├── auth.server.ts
│   ├── image-utils.ts
│   ├── gemini.server.ts
│   └── utils.ts
├── hooks/
│   ├── use-media-query.ts
│   └── use-auth.ts
└── styles/
    └── globals.css
```

---

## Implementation Order

### Phase 1: Foundation
1. Initialize React Router v7 project
2. Configure Tailwind + shadcn/ui
3. Set up Supabase client
4. Create database schema
5. Build auth flows

### Phase 2: Core Features
6. Dashboard + collection CRUD
7. Image upload + encoding
8. Collection invite system
9. Artwork management

### Phase 3: Surveys
10. Survey creation
11. Question builder
12. Survey taking flow
13. Results aggregation

### Phase 4: Polish
14. Gemini AI summaries
15. Responsive dialog refinement
16. Empty states + loading states
17. Error handling + validation
18. Final UI polish

---

## Notes for Supabase Setup

You'll need to run the following SQL to create the tables. I'll provide this as a migration script during implementation.

Key RLS policies needed:
- Users can only see their own collections
- Collection invitees can view + add artworks
- Survey links work for unauthenticated users
- Response creators can't see others' responses (except aggregates)
