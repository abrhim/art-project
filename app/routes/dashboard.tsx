import { Link, Form } from "react-router";
import { Plus, Eye, Image } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { EmptyState } from "~/components/empty-state";
import { Layout } from "~/components/layout";
import { requireUser } from "~/lib/auth.server";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/dashboard";

export function meta() {
  return [{ title: "Dashboard - museo." }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);

  // Get collections created by user with artworks for thumbnails
  const { data: ownedCollections } = await supabase
    .from("collections")
    .select(`
      *,
      artworks(*),
      surveys(count)
    `)
    .eq("creator_id", user.id)
    .order("created_at", { ascending: false });

  // Get collections user is invited to with artworks
  const { data: invitedCollections } = await supabase
    .from("collection_invites")
    .select(`
      collection:collections(
        *,
        artworks(*),
        surveys(count),
        creator:profiles!collections_creator_id_fkey(name, email)
      )
    `)
    .eq("user_id", user.id)
    .not("accepted_at", "is", null);

  // Get user profile
  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  return {
    profile,
    ownedCollections: ownedCollections || [],
    invitedCollections: invitedCollections?.map((i) => i.collection).filter(Boolean) || [],
  };
}

export default function Dashboard({ loaderData }: Route.ComponentProps) {
  const { profile, ownedCollections, invitedCollections } = loaderData;

  const hasCollections = ownedCollections.length > 0 || invitedCollections.length > 0;

  return (
    <Layout
      rightContent={
        <div className="flex items-center gap-4">
          <span className="text-sm text-muted-foreground">
            {profile?.name || profile?.email}
          </span>
          <Form action="/auth/logout" method="post">
            <Button variant="ghost" size="sm" type="submit">
              Sign Out
            </Button>
          </Form>
        </div>
      }
    >
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="font-serif text-3xl font-semibold text-foreground">
              Your Collections
            </h1>
            <p className="text-muted-foreground mt-1">
              Manage your art galleries and collaborations
            </p>
          </div>
          <Button asChild>
            <Link to="/collections/new" viewTransition>New Collection</Link>
          </Button>
        </div>

        {!hasCollections ? (
          <EmptyState
            icon={<Image className="w-16 h-16" strokeWidth={1} />}
            title="No collections yet"
            description="Start by creating your first collection to gather artwork and invite collaborators."
            action={
              <Button asChild>
                <Link to="/collections/new" viewTransition>Create Your First Collection</Link>
              </Button>
            }
          />
        ) : (
          <div className="space-y-8">
            {/* Owned Collections */}
            {ownedCollections.length > 0 && (
              <section>
                <h2 className="font-serif text-lg font-semibold mb-4">
                  Created by You
                </h2>
                <div className="space-y-4">
                  {ownedCollections.map((collection) => (
                    <CollectionCard
                      key={collection.id}
                      collection={collection}
                      isOwner
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Invited Collections */}
            {invitedCollections.length > 0 && (
              <section>
                <h2 className="font-serif text-lg font-semibold mb-4">
                  Shared With You
                </h2>
                <div className="space-y-4">
                  {invitedCollections.map((collection: any) => (
                    <CollectionCard
                      key={collection.id}
                      collection={collection}
                      isOwner={false}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </Layout>
  );
}

function CollectionCard({
  collection,
  isOwner,
}: {
  collection: any;
  isOwner: boolean;
}) {
  // Sort artworks by created_at (newest first) and get the array
  const artworks = [...(collection.artworks || [])].sort(
    (a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  const artworkCount = artworks.length;
  const surveyCount = collection.surveys?.[0]?.count ?? 0;

  return (
    <Card className="w-full p-6">
      <div className="flex items-start justify-between gap-8">
        {/* Left side - Collection info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 mb-2">
            <h3 className="font-serif text-2xl font-semibold text-foreground truncate">
              {collection.title || "Untitled Collection"}
            </h3>
            {collection.is_open_for_submissions ? (
              <Badge variant="secondary">Open</Badge>
            ) : (
              <Badge variant="outline">Closed</Badge>
            )}
          </div>

          {collection.description && (
            <p className="text-muted-foreground mb-3 line-clamp-2">
              {collection.description}
            </p>
          )}

          <div className="flex items-center gap-4 text-sm text-muted-foreground mb-4">
            {!isOwner && collection.creator && (
              <>
                <span>By {collection.creator.name || collection.creator.email}</span>
                <span>&middot;</span>
              </>
            )}
            <span>{artworkCount} artwork{artworkCount !== 1 ? "s" : ""}</span>
            <span>&middot;</span>
            <span>{surveyCount} survey{surveyCount !== 1 ? "s" : ""}</span>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to={`/collections/${collection.id}`} viewTransition>
                <Eye className="w-4 h-4 mr-2" />
                View
              </Link>
            </Button>
            {collection.is_open_for_submissions && (
              <Button asChild>
                <Link to={`/collections/${collection.id}/upload`} viewTransition>
                  <Plus className="w-4 h-4 mr-2" />
                  Add Artwork
                </Link>
              </Button>
            )}
          </div>
        </div>

        {/* Right side - Artwork thumbnails */}
        {artworkCount > 0 && (
          <div className="flex-shrink-0 flex gap-2">
            {artworks.slice(0, 4).map((artwork: any) => (
              <Link
                key={artwork.id}
                to={`/artwork/${artwork.id}`}
                viewTransition
                className="relative w-20 h-20 rounded-lg overflow-hidden bg-muted group"
              >
                <img
                  src={artwork.image_data}
                  alt={artwork.title}
                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-110"
                  style={{ viewTransitionName: `artwork-image-${artwork.id}` }}
                />
              </Link>
            ))}
            {artworkCount > 4 && (
              <div className="w-20 h-20 rounded-lg bg-muted flex items-center justify-center text-muted-foreground text-sm font-medium">
                +{artworkCount - 4}
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
