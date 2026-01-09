# React Router v7 Framework Mode - Reference Guide

This guide documents the conventions, patterns, and best practices for working
with React Router v7 in Framework Mode.

---

## Table of Contents

1. [Project Structure](#project-structure)
2. [Routing](#routing)
3. [Data Loading](#data-loading)
4. [Actions & Mutations](#actions--mutations)
5. [Route Modules](#route-modules)
6. [Navigation](#navigation)
7. [Pending UI States](#pending-ui-states)
8. [Streaming with Suspense](#streaming-with-suspense)
9. [SEO Meta Tags](#seo-meta-tags)
10. [Type Safety](#type-safety)
11. [Best Practices](#best-practices)

---

## Project Structure

### Core Convention Files

```
app/
├── root.tsx                    # Main root layout component
├── routes.ts                   # Route definitions configuration
├── react-router.config.ts      # Framework configuration
├── entry.client.tsx            # Client-side entry point
├── entry.server.tsx            # Server-side entry point
└── routes/                     # Route module files
    ├── home.tsx
    └── api/
        └── feeds/
            └── articles.ts
```

### Module Types

- **`.client` modules** - Browser execution only (e.g., `utils.client.ts`)
- **`.server` modules** - Server execution only (e.g., `db.server.ts`)

---

## Routing

### Route Configuration

Routes are defined in `app/routes.ts`:

```typescript
import {
  type RouteConfig,
  route,
  index,
  layout,
  prefix,
} from '@react-router/dev/routes'

export default [
  index('./home.tsx'), // renders at /
  route('about', './about.tsx'), // renders at /about
  route('teams/:teamId', './team.tsx'), // dynamic segment

  // Nested routes
  route('dashboard', './dashboard.tsx', [
    index('./dashboard-home.tsx'), // renders at /dashboard
    route('settings', './settings.tsx'), // renders at /dashboard/settings
  ]),

  // Layout routes (nesting without URL segments)
  layout('./auth/layout.tsx', [
    route('login', './auth/login.tsx'),
    route('register', './auth/register.tsx'),
  ]),

  // Route prefixes
  ...prefix('api', [
    route('users', './api/users.ts'), // /api/users
    route('posts', './api/posts.ts'), // /api/posts
  ]),

  // Catchall route
  route('*', './catchall.tsx'),
] satisfies RouteConfig
```

### Route Patterns

| Pattern     | Purpose                         | Example                                |
| ----------- | ------------------------------- | -------------------------------------- |
| `route()`   | Standard route                  | `route("about", "./about.tsx")`        |
| `index()`   | Default child at parent URL     | `index("./home.tsx")`                  |
| `layout()`  | Wrapper without URL segments    | `layout("./layout.tsx", [...])`        |
| `prefix()`  | Path prefix for multiple routes | `...prefix("api", [...])`              |
| `:param`    | Dynamic URL segment             | `route(":userId", "./user.tsx")`       |
| `:param?`   | Optional dynamic segment        | `route(":lang?/about", "./about.tsx")` |
| `*` or `/*` | Catchall/splat route            | `route("files/*", "./files.tsx")`      |

### Dynamic Segments

```typescript
// routes.ts
route('teams/:teamId/players/:playerId', './player.tsx')

// player.tsx
export async function loader({params}: Route.LoaderArgs) {
  // params.teamId: string
  // params.playerId: string
  const player = await db.getPlayer(params.playerId)
  return {player}
}
```

### Nested Routes & Outlet

Child routes render via `<Outlet/>` in parent:

```typescript
import { Outlet } from "react-router";

export default function Dashboard() {
  return (
    <div>
      <h1>Dashboard</h1>
      <nav>...</nav>
      <Outlet />  {/* Child routes render here */}
    </div>
  );
}
```

---

## Data Loading

### Three Data Loading Strategies

#### 1. Server Data Loading (Recommended for most cases)

`loader` runs on the server for both initial page loads and client navigations:

```typescript
export async function loader({ params, request }: Route.LoaderArgs) {
  const product = await db.getProduct(params.pid);
  return { product };
}

export default function Product({ loaderData }: Route.ComponentProps) {
  return <div>{loaderData.product.name}</div>;
}
```

**Key Features:**

- Removed from client bundles (can use server-only APIs)
- Automatically fetched on client navigation
- **Return plain objects/JSON - framework handles serialization**

#### 2. Client Data Loading

`clientLoader` fetches data on the client side only:

```typescript
export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const res = await fetch(`/api/products/${params.pid}`);
  return res.json();
}

export function HydrateFallback() {
  return <div>Loading...</div>;
}
```

#### 3. Static Data Loading (Pre-rendering)

For pre-rendered pages at build time:

```typescript
export async function loader({params}: Route.LoaderArgs) {
  const product = await getProductFromCSVFile(params.pid)
  return {product}
}

// Configure in react-router.config.ts
export default {
  async prerender() {
    const products = await readProductsFromCSVFile()
    return products.map((p) => `/products/${p.id}`)
  },
} satisfies Config
```

### Combining Server + Client Loaders

```typescript
export async function loader({params}: Route.LoaderArgs) {
  return db.getProduct(params.pid)
}

export async function clientLoader({
  serverLoader,
  params,
}: Route.ClientLoaderArgs) {
  const serverData = await serverLoader()
  const clientData = await fetch(`/api/products/${params.pid}`).then((r) =>
    r.json(),
  )
  return {...serverData, ...clientData}
}

// Force client loader during hydration
clientLoader.hydrate = true as const
```

---

## Actions & Mutations

Actions handle data mutations. When an action completes, **all loader data on
the page is automatically revalidated**.

### Server Actions (Recommended)

```typescript
export async function action({request}: Route.ActionArgs) {
  const formData = await request.formData()
  const title = formData.get('title')
  const project = await db.updateProject({title})
  return {project}
}
```

### Client Actions

```typescript
export async function clientAction({request}: Route.ClientActionArgs) {
  const formData = await request.formData()
  const title = formData.get('title')
  const project = await api.updateProject({title})
  return {project}
}
```

### Calling Actions

#### 1. Using `<Form>` (Causes navigation)

```tsx
import {Form} from 'react-router'

;<Form action="/projects/123" method="post">
  <input type="text" name="title" />
  <button type="submit">Submit</button>
</Form>
```

#### 2. Using `useSubmit` (Imperative navigation)

```tsx
import {useSubmit} from 'react-router'

function QuizTimer() {
  const submit = useSubmit()

  useTimeout(
    () => {
      submit(
        {quizTimedOut: true},
        {
          action: '/end-quiz',
          method: 'post',
        },
      )
    },
    10 * 60 * 1000,
  )
}
```

#### 3. Using `useFetcher` (No navigation)

```tsx
import {useFetcher} from 'react-router'

function Task() {
  const fetcher = useFetcher()
  const busy = fetcher.state !== 'idle'

  return (
    <fetcher.Form method="post" action="/update-task/123">
      <input type="text" name="title" />
      <button type="submit">{busy ? 'Saving...' : 'Save'}</button>
    </fetcher.Form>
  )
}
```

### Accessing Action Data

```typescript
export default function Project({ actionData }: Route.ComponentProps) {
  return (
    <div>
      {actionData?.success && <p>Project updated!</p>}
    </div>
  );
}
```

---

## Route Modules

Route modules are TypeScript/JavaScript files that define route behavior. All
exports are optional.

### Available Exports

```typescript
import type { Route } from "./+types/my-route";

// 1. Default component (required for UI routes)
export default function MyRoute({
  loaderData,
  actionData,
  params
}: Route.ComponentProps) {
  return <div>{loaderData.message}</div>;
}

// 2. Server loader
export async function loader({ params, request }: Route.LoaderArgs) {
  return { message: "Hello" };
}

// 3. Client loader
export async function clientLoader({ serverLoader }: Route.ClientLoaderArgs) {
  const data = await serverLoader();
  return data;
}

// 4. Server action
export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  return { success: true };
}

// 5. Client action
export async function clientAction({ serverAction }: Route.ClientActionArgs) {
  return serverAction();
}

// 6. Error boundary
export function ErrorBoundary() {
  const error = useRouteError();
  return <div>Error: {error.message}</div>;
}

// 7. Hydrate fallback
export function HydrateFallback() {
  return <div>Loading...</div>;
}

// 8. Headers (server responses)
export function headers() {
  return {
    "Cache-Control": "max-age=300, s-maxage=3600",
  };
}

// 9. Links (for <head>)
export function links() {
  return [
    { rel: "stylesheet", href: "/styles.css" },
  ];
}

// 10. Meta tags (for <head>) - See "SEO Meta Tags" section below
export function meta() {
  return [
    { title: "My Page" },
    { name: "description", content: "..." },
  ];
}

// 11. Handle (metadata for route matches)
export const handle = {
  breadcrumb: "My Route",
};
```

### API Route Pattern

For API routes that return JSON:

```typescript
// app/routes/api/users.ts
import type {Route} from './+types/users'

export async function loader({request}: Route.LoaderArgs) {
  const url = new URL(request.url)
  const search = url.searchParams.get('q')

  const users = await db.searchUsers(search)

  // Just return the data - framework handles JSON serialization
  return {users}
}
```

**❌ DON'T DO THIS:**

```typescript
// Don't manually create Response objects
return new Response(JSON.stringify(data), {
  headers: {'Content-Type': 'application/json'},
})
```

**✅ DO THIS:**

```typescript
// Just return plain objects/data
return {users, count: 10}
```

---

## Navigation

### Components & APIs

#### 1. `<Link>` - Basic Navigation

```tsx
import { Link } from "react-router";

<Link to="/about">About</Link>
<Link to={`/users/${userId}`}>User Profile</Link>
```

#### 2. `<NavLink>` - With Active States

```tsx
import { NavLink } from "react-router";

<NavLink to="/home" end>Home</NavLink>

// Callback for active state
<NavLink
  to="/messages"
  className={({ isActive, isPending }) =>
    isActive ? "active" : isPending ? "pending" : ""
  }
>
  Messages
</NavLink>

// CSS classes added automatically:
// .active - when route matches
// .pending - during navigation
// .transitioning - during CSS transitions
```

#### 3. `<Form>` - URL-Based Navigation

```tsx
<Form action="/search">
  <input type="text" name="q" />
</Form>
// Submitting navigates to: /search?q=<value>
```

#### 4. `redirect()` - In Loaders/Actions

```typescript
import {redirect} from 'react-router'

export async function loader({request}: Route.LoaderArgs) {
  const user = await getUser(request)
  if (!user) {
    return redirect('/login')
  }
  return {user}
}

export async function action({request}: Route.ActionArgs) {
  const project = await createProject(await request.formData())
  return redirect(`/projects/${project.id}`)
}
```

#### 5. `useNavigate()` - Programmatic (Use Sparingly)

```tsx
import {useNavigate} from 'react-router'

function LogoutAfterInactivity() {
  const navigate = useNavigate()

  useInactivityTimer(() => {
    navigate('/logout')
  })
}
```

**Use only for:**

- Logging out after inactivity
- Timed UIs (quizzes, etc.)
- Non-user-initiated navigation

### Navigation Best Practices

1. ✅ **Prefer `<Link>` and `<NavLink>`** - Progressive enhancement
2. ✅ **Use `<Form>`** for search/filter params (GET)
3. ✅ **Use `useFetcher()`** for form submissions (POST/PUT/DELETE)
4. ✅ **Use `redirect()`** in loaders/actions for conditional navigation
5. ⚠️ **Reserve `useNavigate()`** for edge cases only

---

## Pending UI States

### Global Pending Navigation

```tsx
import {useNavigation} from 'react-router'

export default function Root() {
  const navigation = useNavigation()
  const isNavigating = Boolean(navigation.location)

  return (
    <div>
      {isNavigating && <GlobalSpinner />}
      <Outlet />
    </div>
  )
}
```

### Local Pending States with NavLink

```tsx
<NavLink to="/about">
  {({isPending}) => <span>About {isPending && <Spinner />}</span>}
</NavLink>
```

### Pending Form Submission

```tsx
import {useFetcher} from 'react-router'

function TaskForm() {
  const fetcher = useFetcher()
  const isSubmitting = fetcher.state !== 'idle'

  return (
    <fetcher.Form method="post">
      <input type="text" name="title" />
      <button type="submit">{isSubmitting ? 'Saving...' : 'Save'}</button>
    </fetcher.Form>
  )
}
```

### Optimistic UI

```tsx
function Task({task}) {
  const fetcher = useFetcher()

  let isComplete = task.status === 'complete'

  // Optimistically update based on pending submission
  if (fetcher.formData) {
    isComplete = fetcher.formData.get('status') === 'complete'
  }

  return (
    <div>
      <div>{task.title}</div>
      <fetcher.Form method="post">
        <button name="status" value={isComplete ? 'incomplete' : 'complete'}>
          {isComplete ? 'Mark Incomplete' : 'Mark Complete'}
        </button>
      </fetcher.Form>
    </div>
  )
}
```

---

## Streaming with Suspense

Speed up initial renders by deferring non-critical data and unblocking UI
rendering. React Router v7 supports streaming by returning unawaited promises
from loaders.

**Important**: In React Router v7, the `defer()` utility function has been
**removed**. Simply return promises directly from your loader - no need to wrap
them.

### 1. Return Promises from Loader (Don't Await Non-Critical Data)

Return unawaited promises for non-critical data to unblock the loader and allow
critical data to render first.

```typescript
import type {Route} from './+types/my-route'

export async function loader({params}: Route.LoaderArgs) {
  // CRITICAL DATA - Await this (blocks rendering)
  const criticalData = await fetchFastData()

  // NON-CRITICAL DATA - Don't await (allows streaming)
  const nonCriticalData = fetchSlowData() // Promise<T>

  // Must return an object with keys (can't return a single promise)
  return {criticalData, nonCriticalData}
}
```

**Key Requirements**:

- Don't await promises for non-critical data
- Await critical data that should block rendering
- **Must return an object with keys** (can't return a single promise)
- Each key can be either a resolved value or an unresolved promise

### 2. Render with Await Component + Suspense

Use `<Await>` component from `react-router` with React's `<Suspense>` to handle
promise resolution and display fallback UI during loading.

```tsx
import {Await} from 'react-router'
import {Suspense} from 'react'
import type {Route} from './+types/my-route'

export default function MyRoute({loaderData}: Route.ComponentProps) {
  const {criticalData, nonCriticalData} = loaderData

  return (
    <div>
      {/* Critical data renders immediately */}
      <h1>{criticalData}</h1>

      {/* Non-critical data streams in */}
      <Suspense fallback={<div>Loading...</div>}>
        <Await resolve={nonCriticalData}>{(value) => <div>{value}</div>}</Await>
      </Suspense>
    </div>
  )
}
```

**How It Works**:

- `<Await>` awaits the promise passed to `resolve`
- `<Suspense>` displays the `fallback` UI while waiting
- Once resolved, the render function receives the resolved value

### 3. React 19 Alternative with `React.use()`

For React 19 experimentation, use `React.use()` instead of `<Await>` by creating
a separate component to trigger suspense:

```tsx
import {Suspense, use} from 'react'

export default function MyRoute({loaderData}: Route.ComponentProps) {
  const {criticalData, nonCriticalData} = loaderData

  return (
    <div>
      <h1>{criticalData}</h1>

      <Suspense fallback={<div>Loading...</div>}>
        <NonCriticalUI promise={nonCriticalData} />
      </Suspense>
    </div>
  )
}

function NonCriticalUI({promise}: {promise: Promise<string>}) {
  const value = use(promise)
  return <h3>Non critical value: {value}</h3>
}
```

### Error Handling with Await

Handle errors in deferred promises using the `errorElement` prop:

```tsx
<Suspense fallback={<div>Loading...</div>}>
  <Await
    resolve={nonCriticalData}
    errorElement={<div>Failed to load data</div>}
  >
    {(value) => <div>{value}</div>}
  </Await>
</Suspense>
```

### Stream Timeout Configuration

By default, loaders and actions reject outstanding promises after **4950ms**.
Configure this in `entry.server.tsx`:

```typescript
// Reject all pending promises from handler functions after 10 seconds
export const streamTimeout = 10_000 // milliseconds
```

### Best Practices for Streaming

| Aspect                | Best Practice                                                                   |
| --------------------- | ------------------------------------------------------------------------------- |
| **Critical Data**     | Await data needed for initial page render (breadcrumb, title, layout)           |
| **Non-Critical Data** | Return unawaited promises for secondary content (feed items, comments, sidebar) |
| **Fallback UI**       | Provide meaningful loading states via Suspense fallback                         |
| **Timeout**           | Adjust streamTimeout based on your data fetching needs                          |
| **Structure**         | Always return an object with keys, not a single promise                         |
| **Error Handling**    | Use `errorElement` on `<Await>` for graceful error states                       |

### Common Streaming Patterns

#### Sequential Loading (Waterfall Elimination)

```typescript
export async function loader() {
  // All fetch in parallel, but only critical data blocks render
  const criticalPromise = fetchCriticalData()
  const sidebarPromise = fetchSidebar()
  const commentsPromise = fetchComments()

  return {
    critical: await criticalPromise, // blocks render
    sidebar: sidebarPromise, // streams
    comments: commentsPromise, // streams
  }
}
```

#### Multiple Suspense Boundaries

```tsx
<div>
  <h1>{criticalData}</h1>

  {/* Sidebar can load independently */}
  <Suspense fallback={<SidebarSkeleton />}>
    <Await resolve={sidebar}>{(data) => <Sidebar data={data} />}</Await>
  </Suspense>

  {/* Comments can load independently */}
  <Suspense fallback={<CommentsSkeleton />}>
    <Await resolve={comments}>{(data) => <Comments data={data} />}</Await>
  </Suspense>
</div>
```

#### Nested Await for Complex Dependencies

```tsx
<Suspense fallback={<Loading />}>
  <Await resolve={userData}>
    {(user) => (
      <div>
        <UserHeader user={user} />

        <Suspense fallback={<PostsSkeleton />}>
          <Await resolve={userPosts}>
            {(posts) => <PostsList posts={posts} />}
          </Await>
        </Suspense>
      </div>
    )}
  </Await>
</Suspense>
```

### Important Notes

1. **No `defer()` function in v7**: Directly return promises - the framework
   handles everything
2. **Object structure required**: Can't return a single promise - must be
   `{ key: promise }`
3. **Automatic rejection**: Promises timeout after 4950ms by default
4. **SSR behavior**: Server sends HTML immediately with critical data, streams
   non-critical data
5. **Client navigation**: Works the same - shows Suspense fallback while
   non-critical data loads

---

## SEO Meta Tags

React Router v7 supports multiple approaches for handling `<title>`, `<meta>`,
and `<link>` tags. **React 19 recommends rendering these directly in JSX**
rather than using the route module's `meta` export.

### React 19 Approach (Recommended)

Since React 19, you can render `<title>`, `<meta>`, and `<link>` tags anywhere
in your component tree and React will automatically hoist them to the document
`<head>`.

```tsx
function ArticlePage({loaderData}: Route.ComponentProps) {
  const {article} = loaderData

  return (
    <>
      {/* SEO tags - React 19 hoists these to <head> */}
      <title>{article.title} | My Site</title>
      <meta name="description" content={article.summary} />

      {/* Open Graph */}
      <meta property="og:title" content={article.title} />
      <meta property="og:description" content={article.summary} />
      <meta property="og:image" content={article.image} />
      <meta property="og:type" content="article" />

      {/* Twitter Card */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={article.title} />

      {/* Canonical URL */}
      <link
        rel="canonical"
        href={`https://mysite.com/articles/${article.id}`}
      />

      {/* Page content */}
      <article>
        <h1>{article.title}</h1>
        <p>{article.body}</p>
      </article>
    </>
  )
}
```

### Extract to a Reusable Component

For cleaner code, extract SEO tags into a dedicated component:

```tsx
// components/SEO.tsx
interface SEOProps {
  title: string
  description: string
  image?: string
  type?: 'website' | 'article'
  canonicalUrl?: string
  publishedTime?: string
  tags?: string[]
}

export function SEO({
  title,
  description,
  image,
  type = 'website',
  canonicalUrl,
  publishedTime,
  tags,
}: SEOProps) {
  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />

      {/* Open Graph */}
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      {image && <meta property="og:image" content={image} />}
      <meta property="og:type" content={type} />
      <meta property="og:site_name" content="My Site" />
      <meta property="og:locale" content="en_US" />

      {/* Twitter Card */}
      <meta
        name="twitter:card"
        content={image ? 'summary_large_image' : 'summary'}
      />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      {image && <meta name="twitter:image" content={image} />}

      {/* Article-specific */}
      {publishedTime && (
        <meta property="article:published_time" content={publishedTime} />
      )}
      {tags?.length && (
        <meta property="article:tag" content={tags.join(', ')} />
      )}

      {/* Canonical URL */}
      {canonicalUrl && <link rel="canonical" href={canonicalUrl} />}
    </>
  )
}

// Usage in route component
export default function ArticlePage({loaderData}: Route.ComponentProps) {
  const {article} = loaderData

  return (
    <>
      <SEO
        title={`${article.headline} | My Site`}
        description={article.summary}
        image={article.thumbnailUrl}
        type="article"
        canonicalUrl={`https://mysite.com/article/${article.id}`}
        publishedTime={article.publishedAt}
        tags={article.tags}
      />
      <article>...</article>
    </>
  )
}
```

### Legacy `meta` Export (Still Supported)

The route module `meta` export still works but is no longer the recommended
approach for React 19:

```tsx
import type {Route} from './+types/article'

export const meta = ({loaderData}: Route.MetaArgs) => {
  const {article} = loaderData

  return [
    {title: `${article.title} | My Site`},
    {name: 'description', content: article.summary},
    {property: 'og:title', content: article.title},
    {property: 'og:description', content: article.summary},
    {property: 'og:image', content: article.image},
    // For link tags, use tagName
    {
      tagName: 'link',
      rel: 'canonical',
      href: `https://mysite.com/articles/${article.id}`,
    },
  ]
}
```

### Handling Dynamic SEO with Streamed Data

If you're streaming data with Suspense, you have two options for SEO:

#### Option 1: Await Critical SEO Data in Loader (Recommended for SEO)

```tsx
export async function loader({params}: Route.LoaderArgs) {
  // Await metadata for SEO (blocks but ensures meta tags are in initial HTML)
  const metadata = await getArticleMetadata(params.id)

  // Stream non-critical data
  const commentsPromise = getArticleComments(params.id)

  return {metadata, commentsPromise}
}

export default function Article({loaderData}: Route.ComponentProps) {
  const {metadata, commentsPromise} = loaderData

  return (
    <>
      {/* SEO from awaited data - available immediately */}
      <title>{metadata.title} | My Site</title>
      <meta name="description" content={metadata.summary} />
      <meta property="og:title" content={metadata.title} />

      <article>
        <h1>{metadata.title}</h1>

        {/* Streamed content */}
        <Suspense fallback={<CommentsSkeleton />}>
          <Await resolve={commentsPromise}>
            {(comments) => <Comments data={comments} />}
          </Await>
        </Suspense>
      </article>
    </>
  )
}
```

#### Option 2: Use Location State as Fallback

For client-side navigations, pass data via location state for instant meta
updates:

```tsx
// In the linking component
;<Link
  to={`/article/${article.id}`}
  state={{
    title: article.title,
    description: article.summary,
    image: article.image,
  }}
>
  {article.title}
</Link>

// In the article page
export default function Article({loaderData}: Route.ComponentProps) {
  const {metadata} = loaderData
  const {state} = useLocation()

  // Use location state as fallback for faster perceived loading
  const title = metadata.title || state?.title || 'Article'
  const description = metadata.summary || state?.description || ''

  return (
    <>
      <title>{title} | My Site</title>
      <meta name="description" content={description} />
      ...
    </>
  )
}
```

### SEO Best Practices

| Aspect            | Best Practice                                          |
| ----------------- | ------------------------------------------------------ |
| **Title**         | Include primary keyword, keep under 60 characters      |
| **Description**   | Summarize content, keep under 160 characters           |
| **og:image**      | Use 1200x630px images for best social sharing          |
| **Canonical URL** | Always set to prevent duplicate content issues         |
| **Critical Data** | Await SEO-critical data in loader for SSR              |
| **Social Cards**  | Test with Twitter Card Validator and Facebook Debugger |

### Common Meta Tags Reference

```tsx
// Essential
<title>Page Title | Site Name</title>
<meta name="description" content="Page description" />

// Open Graph (Facebook, LinkedIn, etc.)
<meta property="og:title" content="Title" />
<meta property="og:description" content="Description" />
<meta property="og:image" content="https://example.com/image.jpg" />
<meta property="og:url" content="https://example.com/page" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="Site Name" />
<meta property="og:locale" content="en_US" />

// Twitter Card
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="Title" />
<meta name="twitter:description" content="Description" />
<meta name="twitter:image" content="https://example.com/image.jpg" />
<meta name="twitter:site" content="@username" />

// Article-specific (for og:type="article")
<meta property="article:published_time" content="2025-01-15T08:00:00Z" />
<meta property="article:author" content="Author Name" />
<meta property="article:section" content="Technology" />
<meta property="article:tag" content="react, javascript" />

// Canonical & Alternate
<link rel="canonical" href="https://example.com/canonical-page" />

// Robots
<meta name="robots" content="index, follow" />
```

---

## Type Safety

React Router v7 generates TypeScript types for route modules.

### Using Generated Types

```typescript
// Import from +types directory
import type { Route } from "./+types/my-route";

export async function loader({ params, request }: Route.LoaderArgs) {
  // params are typed based on route definition
  return { data: "..." };
}

export default function MyRoute({
  loaderData,
  actionData,
  params
}: Route.ComponentProps) {
  // loaderData and actionData are fully typed
  return <div>{loaderData.data}</div>;
}
```

### Type Imports Available

```typescript
import type {Route} from './+types/route-name'

// Available types:
Route.LoaderArgs
Route.ClientLoaderArgs
Route.ActionArgs
Route.ClientActionArgs
Route.ComponentProps
Route.LinksFunction
Route.MetaFunction
```

---

## Best Practices

### ✅ DO

1. **Return plain objects from loaders/actions** - Framework handles
   serialization
2. **Use server loaders for sensitive data** - They're removed from client
   bundles
3. **Prefer `<Link>` over `useNavigate()`** - Better for accessibility and SEO
4. **Use `useFetcher()` for forms that don't navigate** - Better UX
5. **Leverage automatic revalidation** - Loaders refetch after actions
6. **Use TypeScript with generated types** - Full type safety
7. **Implement error boundaries** - Graceful error handling
8. **Use Suspense for non-critical data** - Faster initial renders

### ❌ DON'T

1. **Don't manually create Response objects** - Use plain returns
2. **Don't use `useNavigate()` for user actions** - Use `<Link>` or `<Form>`
3. **Don't fetch data in components** - Use loaders
4. **Don't manually revalidate data** - Actions do this automatically
5. **Don't put sensitive logic in `clientLoader`** - It's in client bundles
6. **Don't await non-critical data** - Use Suspense instead

### Common Patterns

#### API Route Pattern

```typescript
// app/routes/api/users.ts
export async function loader({request}: Route.LoaderArgs) {
  const url = new URL(request.url)
  const userId = url.searchParams.get('userId')

  if (!userId) {
    throw new Response('userId required', {status: 400})
  }

  const user = await db.getUser(userId)
  return {user}
}
```

#### Protected Route Pattern

```typescript
export async function loader({request}: Route.LoaderArgs) {
  const user = await authenticateUser(request)

  if (!user) {
    return redirect('/login')
  }

  return {user}
}
```

#### Form with Optimistic UI

```tsx
function TodoItem({todo}) {
  const fetcher = useFetcher()

  const completed = fetcher.formData
    ? fetcher.formData.get('completed') === 'true'
    : todo.completed

  return (
    <fetcher.Form method="post" action={`/todos/${todo.id}`}>
      <input
        type="checkbox"
        name="completed"
        value="true"
        checked={completed}
      />
      <span
        style={{
          textDecoration: completed ? 'line-through' : 'none',
        }}
      >
        {todo.title}
      </span>
    </fetcher.Form>
  )
}
```

---

## Quick Reference

| Task                       | Solution                                                    |
| -------------------------- | ----------------------------------------------------------- |
| Load data                  | `export async function loader()`                            |
| Handle form submission     | `export async function action()`                            |
| Navigate on user click     | `<Link to="/path">`                                         |
| Navigate programmatically  | `redirect()` in loader/action                               |
| Show loading state         | `useNavigation()` or `useFetcher()`                         |
| Submit without navigation  | `useFetcher()`                                              |
| Access URL params          | `params` in loader/action                                   |
| Access query params        | `new URL(request.url).searchParams`                         |
| Return JSON from API route | Just return plain object                                    |
| Defer non-critical data    | Don't await promise + use `<Suspense>`                      |
| Handle errors              | `export function ErrorBoundary()`                           |
| Add SEO meta tags          | Render `<title>`, `<meta>` in JSX (React 19 hoists to head) |

---

## useFetcher Modal Patterns

### The Problem: useFetcher Doesn't Work Inside `<Await>`

When using `useFetcher` inside a component wrapped by `<Await>`, the fetcher
state machine behaves incorrectly. The fetcher may not update properly, or
state changes are delayed/missing entirely.

**Root cause**: This appears to be related to how React Router's Suspense
integration interacts with the fetcher's internal state management. The Await
boundary seems to interfere with the fetcher's ability to properly communicate
state updates.

**Solution**: Move components that use `useFetcher` (forms, modals, etc.)
outside of `<Await>` boundaries. Pass resolved data as props instead.

```tsx
// BAD: useFetcher inside Await - state updates unreliable
<Await resolve={dataPromise}>
  {(data) => <EditModal data={data} />} {/* useFetcher inside won't work properly */}
</Await>

// GOOD: useFetcher outside Await - works correctly
<Await resolve={dataPromise}>
  {(data) => <DisplayComponent data={data} onEdit={() => setEditingItem(data)} />}
</Await>
<EditModal item={editingItem} onClose={() => setEditingItem(null)} />
```

### The Problem: Modal Close Delay (500-1500ms)

When using `useFetcher` in modals, a common pattern causes a noticeable delay
between the loading indicator disappearing and the modal actually closing:

```tsx
// BAD: Waits for revalidation to complete before closing
const isSubmitting = fetcher.state === 'submitting'

if (fetcher.state === 'idle' && fetcher.data?.success) {
  onOpenChange(false) // Delayed by 500-1500ms!
}
```

**Why this happens**: The fetcher state machine goes through these states:

1. `idle` → User submits form
2. `submitting` → Action is running
3. `loading` → Action completed, React Router is revalidating loaders
4. `idle` → Revalidation complete

Checking `fetcher.state === 'idle'` waits for step 4, which includes the full
revalidation cycle. This causes a noticeable delay.

### The Solution: Check `loading` State + Use handledRef

Check for `fetcher.state === 'loading'` instead, which fires immediately when
the action completes. Use a ref to prevent duplicate handling during re-renders:

```tsx
function MyModal({open, onOpenChange}: ModalProps) {
  const fetcher = useFetcher()
  const handledRef = useRef(false)
  const isSubmitting = fetcher.state !== 'idle'

  // Reset handled flag when modal opens
  useEffect(() => {
    if (open) handledRef.current = false
  }, [open])

  // Close modal immediately when action completes
  if (fetcher.state === 'loading' && fetcher.data?.success && !handledRef.current) {
    handledRef.current = true
    toast.success('Changes saved')
    onOpenChange(false)
  }

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <fetcher.Form method="post">
        {/* form fields */}
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" />}
          Save
        </Button>
      </fetcher.Form>
    </Modal>
  )
}
```

### Key Points

1. **Check `loading` not `idle`**: The `loading` state fires right after the
   action completes, before revalidation finishes

2. **Use `handledRef`**: Prevents the success handler from running multiple
   times during React's re-render cycles

3. **Reset ref on modal open**: Ensures subsequent uses of the modal work correctly

4. **`isSubmitting = fetcher.state !== 'idle'`**: Shows loading indicator during
   both `submitting` and `loading` states for a complete visual feedback loop

### For Delete/Confirmation Modals

Same pattern, but reset the ref based on the item being deleted:

```tsx
function DeleteModal({item, onOpenChange}: DeleteModalProps) {
  const fetcher = useFetcher()
  const handledRef = useRef(false)
  const isSubmitting = fetcher.state !== 'idle'

  // Reset when a new item is selected for deletion
  useEffect(() => {
    if (item) handledRef.current = false
  }, [item])

  if (fetcher.state === 'loading' && fetcher.data?.success && !handledRef.current) {
    handledRef.current = true
    toast.success('Item deleted')
    onOpenChange(false)
  }

  return (
    <Modal open={!!item} onOpenChange={onOpenChange}>
      <fetcher.Form method="post">
        <input type="hidden" name="itemId" value={item?.id} />
        <Button type="submit" variant="destructive" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" />}
          Delete
        </Button>
      </fetcher.Form>
    </Modal>
  )
}
```

### For Edit Modals with Form Pre-population

When editing existing items, sync form state when the item prop changes:

```tsx
function EditModal({open, onOpenChange, item}: EditModalProps) {
  const fetcher = useFetcher()
  const [name, setName] = useState(item?.name || '')
  const [color, setColor] = useState(item?.color || DEFAULT_COLOR)
  const handledRef = useRef(false)

  const isEditing = !!item
  const isSubmitting = fetcher.state !== 'idle'

  // Sync form state when item prop changes
  useEffect(() => {
    setName(item?.name || '')
    setColor(item?.color || DEFAULT_COLOR)
  }, [item])

  // Reset handled flag when modal opens
  useEffect(() => {
    if (open) handledRef.current = false
  }, [open])

  if (fetcher.state === 'loading' && fetcher.data?.success && !handledRef.current) {
    handledRef.current = true
    toast.success(isEditing ? 'Item updated' : 'Item created')
    onOpenChange(false)
  }

  // ... form JSX
}
```

---

## Resources

- [Official Documentation](https://reactrouter.com)
- [GitHub Repository](https://github.com/remix-run/react-router)
- [Templates](https://github.com/remix-run/react-router-templates)
