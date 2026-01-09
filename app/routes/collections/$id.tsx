import { Link, Form } from "react-router";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { EmptyState } from "~/components/empty-state";
import { Layout } from "~/components/layout";
import { requireUser } from "~/lib/auth.server";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/$id";

export function meta({ data }: Route.MetaArgs) {
  const title = data?.collection?.title || "Collection";
  return [{ title: `${title} - museo.` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);

  const { data: collection, error } = await supabase
    .from("collections")
    .select(`
      *,
      creator:profiles(name, email),
      artworks(*),
      surveys(count),
      collection_invites(email, accepted_at, user_id)
    `)
    .eq("id", params.id)
    .single();

  if (error || !collection) {
    console.error("Failed to load collection:", error);
    throw new Response("Collection not found", { status: 404 });
  }

  // Check access
  const isOwner = collection.creator_id === user.id;
  const isInvited = collection.collection_invites?.some(
    (i: any) => i.user_id === user.id
  );

  if (!isOwner && !isInvited) {
    throw new Response("Access denied", { status: 403 });
  }

  return {
    collection,
    isOwner,
    userId: user.id,
  };
}

export default function CollectionDetail({ loaderData }: Route.ComponentProps) {
  const { collection, isOwner, userId } = loaderData;

  const surveyCount = collection.surveys?.[0]?.count ?? 0;
  const contributors = collection.collection_invites?.filter(
    (i: any) => i.accepted_at
  ) || [];

  return (
    <Layout
      rightContent={
        <Button variant="ghost" asChild>
          <Link to="/dashboard" viewTransition>Dashboard</Link>
        </Button>
      }
    >
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-start justify-between mb-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <h1 className="font-serif text-3xl font-semibold text-foreground">
                  {collection.title || "Untitled Collection"}
                </h1>
                {collection.is_open_for_submissions ? (
                  <Badge variant="secondary">Open for Submissions</Badge>
                ) : (
                  <Badge variant="outline">Closed</Badge>
                )}
              </div>
              {collection.description && (
                <p className="text-muted-foreground max-w-2xl">
                  {collection.description}
                </p>
              )}
              <p className="text-sm text-muted-foreground mt-2">
                Curated by {collection.creator?.name || collection.creator?.email}
                {contributors.length > 0 && (
                  <> &middot; {contributors.length} contributor{contributors.length !== 1 ? "s" : ""}</>
                )}
              </p>
            </div>

            {isOwner && (
              <div className="flex gap-2">
                <Button variant="outline" asChild>
                  <Link to={`/collections/${collection.id}/settings`} viewTransition>Settings</Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link to={`/collections/${collection.id}/invite`} viewTransition>Invite</Link>
                </Button>
                {!collection.is_open_for_submissions && (
                  <Button asChild>
                    <Link to={`/collections/${collection.id}/surveys`} viewTransition>
                      Surveys ({surveyCount})
                    </Link>
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Action bar for contributors */}
          {collection.is_open_for_submissions && (
            <div className="flex gap-2 mt-4">
              <Button asChild>
                <Link to={`/collections/${collection.id}/upload`} viewTransition>
                  Add Artwork
                </Link>
              </Button>
            </div>
          )}

          {!collection.is_open_for_submissions && !isOwner && (
            <div className="mt-4">
              <Button variant="outline" asChild>
                <Link to={`/collections/${collection.id}/surveys`} viewTransition>
                  View Surveys ({surveyCount})
                </Link>
              </Button>
            </div>
          )}
        </div>

        {/* Artworks Grid */}
        {collection.artworks?.length === 0 ? (
          <EmptyState
            icon={
              <svg
                className="w-16 h-16"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1}
                  d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
            }
            title="No artwork yet"
            description={
              collection.is_open_for_submissions
                ? "Be the first to add artwork to this collection."
                : "No artwork was added before submissions closed."
            }
            action={
              collection.is_open_for_submissions ? (
                <Button asChild>
                  <Link to={`/collections/${collection.id}/upload`} viewTransition>
                    Add First Artwork
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {collection.artworks?.map((artwork: any) => (
              <ArtworkCard
                key={artwork.id}
                artwork={artwork}
                isOwner={artwork.contributor_id === userId}
              />
            ))}
          </div>
        )}
      </main>
    </Layout>
  );
}

function ArtworkCard({
  artwork,
  isOwner,
}: {
  artwork: any;
  isOwner: boolean;
}) {
  return (
    <Link
      to={`/artwork/${artwork.id}`}
      viewTransition
      className="group relative bg-card rounded border border-border overflow-hidden block hover:border-primary/50 transition-colors"
    >
      <div className="aspect-square bg-muted overflow-hidden">
        <img
          src={artwork.image_data}
          alt={artwork.title}
          className="w-full h-full object-cover"
          style={{ viewTransitionName: `artwork-image-${artwork.id}` }}
        />
      </div>
      <div className="p-4">
        <h3 className="font-serif font-semibold text-foreground truncate group-hover:text-primary transition-colors">
          {artwork.title}
        </h3>
        {artwork.artist_name && (
          <p className="text-sm text-muted-foreground truncate">
            {artwork.artist_name}
          </p>
        )}
        {artwork.description && (
          <p className="text-sm text-muted-foreground mt-2 line-clamp-2">
            {artwork.description}
          </p>
        )}
      </div>
    </Link>
  );
}
