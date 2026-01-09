import { Link, Form } from "react-router";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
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

  // Get collections created by user
  const { data: ownedCollections } = await supabase
    .from("collections")
    .select(`
      *,
      artworks(count),
      surveys(count)
    `)
    .eq("creator_id", user.id)
    .order("created_at", { ascending: false });

  // Get collections user is invited to
  const { data: invitedCollections } = await supabase
    .from("collection_invites")
    .select(`
      collection:collections(
        *,
        artworks(count),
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
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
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
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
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
  const artworkCount = collection.artworks?.[0]?.count ?? 0;
  const surveyCount = collection.surveys?.[0]?.count ?? 0;

  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <CardTitle className="font-serif text-lg">
              {collection.title || "Untitled Collection"}
            </CardTitle>
            {collection.description && (
              <CardDescription className="line-clamp-2">
                {collection.description}
              </CardDescription>
            )}
          </div>
          {collection.is_open_for_submissions ? (
            <Badge variant="secondary">Open</Badge>
          ) : (
            <Badge variant="outline">Closed</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-4 text-sm text-muted-foreground mb-4">
          <span>{artworkCount} artwork{artworkCount !== 1 ? "s" : ""}</span>
          <span>{surveyCount} survey{surveyCount !== 1 ? "s" : ""}</span>
        </div>

        {!isOwner && collection.creator && (
          <p className="text-xs text-muted-foreground mb-4">
            By {collection.creator.name || collection.creator.email}
          </p>
        )}

        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="flex-1" asChild>
            <Link to={`/collections/${collection.id}`} viewTransition>View</Link>
          </Button>
          {isOwner && collection.is_open_for_submissions && (
            <Button size="sm" className="flex-1" asChild>
              <Link to={`/collections/${collection.id}/upload`} viewTransition>Add Art</Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
