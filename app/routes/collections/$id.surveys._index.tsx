import { Link } from "react-router";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { EmptyState } from "~/components/empty-state";
import { Layout } from "~/components/layout";
import { requireUser } from "~/lib/auth.server";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/$id.surveys._index";

export function meta() {
  return [{ title: "Surveys - museo." }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);

  const { data: collection, error } = await supabase
    .from("collections")
    .select(`
      *,
      surveys(
        *,
        questions(count),
        survey_responses(count)
      ),
      collection_invites(user_id)
    `)
    .eq("id", params.id)
    .single();

  if (error || !collection) {
    throw new Response("Collection not found", { status: 404 });
  }

  const isOwner = collection.creator_id === user.id;
  const isInvited = collection.collection_invites?.some(
    (i: any) => i.user_id === user.id
  );

  if (!isOwner && !isInvited) {
    throw new Response("Access denied", { status: 403 });
  }

  return {
    collection,
    surveys: collection.surveys || [],
    isOwner,
  };
}

export default function SurveysList({ loaderData }: Route.ComponentProps) {
  const { collection, surveys, isOwner } = loaderData;

  return (
    <Layout
      rightContent={
        <Button variant="ghost" asChild>
          <Link to={`/collections/${collection.id}`} viewTransition>Back to Collection</Link>
        </Button>
      }
    >
      <main className="max-w-4xl mx-auto px-4 py-12">
        <div className="flex justify-between items-start mb-8">
          <div>
            <h1 className="font-serif text-3xl font-semibold text-foreground mb-2">
              Surveys
            </h1>
            <p className="text-muted-foreground">
              {collection.title || "Collection"} &middot; {surveys.length} survey{surveys.length !== 1 ? "s" : ""}
            </p>
          </div>
          {isOwner && (
            <Button asChild>
              <Link to={`/collections/${collection.id}/surveys/new`} viewTransition>
                Create Survey
              </Link>
            </Button>
          )}
        </div>

        {surveys.length === 0 ? (
          <EmptyState
            icon={
              <svg className="w-16 h-16" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
              </svg>
            }
            title="No surveys yet"
            description={
              isOwner
                ? "Create a survey to gather feedback on the artwork in this collection."
                : "The collection owner hasn't created any surveys yet."
            }
            action={
              isOwner ? (
                <Button asChild>
                  <Link to={`/collections/${collection.id}/surveys/new`} viewTransition>
                    Create First Survey
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-4">
            {surveys.map((survey: any) => (
              <SurveyCard
                key={survey.id}
                survey={survey}
                collectionId={collection.id}
                isOwner={isOwner}
              />
            ))}
          </div>
        )}
      </main>
    </Layout>
  );
}

function SurveyCard({
  survey,
  collectionId,
  isOwner,
}: {
  survey: any;
  collectionId: string;
  isOwner: boolean;
}) {
  const questionCount = survey.questions?.[0]?.count ?? 0;
  const responseCount = survey.survey_responses?.[0]?.count ?? 0;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between">
          <div>
            <CardTitle className="font-serif text-lg">{survey.title}</CardTitle>
            <CardDescription className="mt-1">
              {questionCount} question{questionCount !== 1 ? "s" : ""} &middot;{" "}
              {responseCount} response{responseCount !== 1 ? "s" : ""}
            </CardDescription>
          </div>
          {survey.is_open ? (
            <Badge variant="secondary">Open</Badge>
          ) : (
            <Badge variant="outline">Closed</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to={`/collections/${collectionId}/surveys/${survey.id}`} viewTransition>
              {isOwner ? "View Results" : "View"}
            </Link>
          </Button>
          {survey.is_open && (
            <Button size="sm" asChild>
              <Link to={`/surveys/${survey.id}/take`} viewTransition>
                Take Survey
              </Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
