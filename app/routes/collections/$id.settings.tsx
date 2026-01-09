import { Form, Link, redirect } from "react-router";
import { z } from "zod";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Separator } from "~/components/ui/separator";
import { Layout } from "~/components/layout";
import { requireUser } from "~/lib/auth.server";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/$id.settings";

const updateCollectionSchema = z.object({
  title: z.string().optional(),
  description: z.string().min(1, "Description is required").max(500),
});

export function meta() {
  return [{ title: "Collection Settings - museo." }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);

  const { data: collection, error } = await supabase
    .from("collections")
    .select("*")
    .eq("id", params.id)
    .eq("creator_id", user.id)
    .single();

  if (error || !collection) {
    throw new Response("Collection not found or access denied", { status: 404 });
  }

  return { collection };
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireUser(request);
  const formData = await request.formData();
  const intent = formData.get("intent");
  const { supabase } = createServerClient(request);

  // Verify ownership
  const { data: collection } = await supabase
    .from("collections")
    .select("*")
    .eq("id", params.id)
    .eq("creator_id", user.id)
    .single();

  if (!collection) {
    return { error: "Access denied" };
  }

  if (intent === "update") {
    const title = formData.get("title") as string;
    const description = formData.get("description") as string;

    const result = updateCollectionSchema.safeParse({ title, description });
    if (!result.success) {
      return { error: result.error.issues[0].message };
    }

    const { error } = await supabase
      .from("collections")
      .update({
        title: title || null,
        description,
      })
      .eq("id", params.id);

    if (error) {
      return { error: "Failed to update collection" };
    }

    return { success: "Settings updated" };
  }

  if (intent === "close") {
    const title = formData.get("title") as string;

    if (!title?.trim()) {
      return { error: "Please add a title before closing submissions" };
    }

    const { error } = await supabase
      .from("collections")
      .update({
        title,
        is_open_for_submissions: false,
        closed_at: new Date().toISOString(),
      })
      .eq("id", params.id);

    if (error) {
      return { error: "Failed to close submissions" };
    }

    throw redirect(`/collections/${params.id}`);
  }

  if (intent === "reopen") {
    const { error } = await supabase
      .from("collections")
      .update({
        is_open_for_submissions: true,
        closed_at: null,
      })
      .eq("id", params.id);

    if (error) {
      return { error: "Failed to reopen submissions" };
    }

    return { success: "Submissions reopened" };
  }

  if (intent === "delete") {
    const { error } = await supabase
      .from("collections")
      .delete()
      .eq("id", params.id);

    if (error) {
      return { error: "Failed to delete collection" };
    }

    throw redirect("/dashboard");
  }

  return {};
}

export default function CollectionSettings({ loaderData, actionData }: Route.ComponentProps) {
  const { collection } = loaderData;

  return (
    <Layout
      rightContent={
        <Button variant="ghost" asChild>
          <Link to={`/collections/${collection.id}`} viewTransition>Back to Collection</Link>
        </Button>
      }
    >
      <main className="max-w-2xl mx-auto px-4 py-12">
        <div className="mb-8">
          <h1 className="font-serif text-3xl font-semibold text-foreground mb-2">
            Collection Settings
          </h1>
          <p className="text-muted-foreground">
            Manage your collection details and submission status
          </p>
        </div>

        <div className="space-y-8">
          {actionData?.error && (
            <div className="bg-destructive/10 text-destructive text-sm p-3 rounded border border-destructive/20">
              {actionData.error}
            </div>
          )}
          {actionData?.success && (
            <div className="bg-green-50 text-green-700 text-sm p-3 rounded border border-green-200">
              {actionData.success}
            </div>
          )}

          {/* Basic Info */}
          <Card>
            <CardHeader>
              <CardTitle className="font-serif">Collection Details</CardTitle>
            </CardHeader>
            <CardContent>
              <Form method="post" className="space-y-4">
                <input type="hidden" name="intent" value="update" />

                <div className="space-y-2">
                  <Label htmlFor="title">Title</Label>
                  <Input
                    id="title"
                    name="title"
                    defaultValue={collection.title || ""}
                    placeholder="e.g., Summer Exhibition 2024"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    name="description"
                    required
                    rows={4}
                    defaultValue={collection.description || ""}
                  />
                </div>

                <Button type="submit">Save Changes</Button>
              </Form>
            </CardContent>
          </Card>

          {/* Submission Status */}
          <Card>
            <CardHeader>
              <CardTitle className="font-serif">Submission Status</CardTitle>
              <CardDescription>
                {collection.is_open_for_submissions
                  ? "Contributors can still add artwork to this collection."
                  : "Submissions are closed. You can now create surveys."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {collection.is_open_for_submissions ? (
                <Form method="post">
                  <input type="hidden" name="intent" value="close" />
                  <input type="hidden" name="title" value={collection.title || ""} />
                  <div className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                      Closing submissions will finalize the collection. Contributors
                      won't be able to add more artwork, but you'll be able to create
                      surveys.
                    </p>
                    {!collection.title && (
                      <p className="text-sm text-amber-600">
                        Please add a title above before closing submissions.
                      </p>
                    )}
                    <Button
                      type="submit"
                      variant="outline"
                      disabled={!collection.title}
                    >
                      Close Submissions
                    </Button>
                  </div>
                </Form>
              ) : (
                <Form method="post">
                  <input type="hidden" name="intent" value="reopen" />
                  <div className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                      Reopening submissions will allow contributors to add more artwork.
                    </p>
                    <Button type="submit" variant="outline">
                      Reopen Submissions
                    </Button>
                  </div>
                </Form>
              )}
            </CardContent>
          </Card>

          <Separator />

          {/* Danger Zone */}
          <Card className="border-destructive/30">
            <CardHeader>
              <CardTitle className="font-serif text-destructive">Danger Zone</CardTitle>
              <CardDescription>
                These actions cannot be undone.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Form method="post" onSubmit={(e) => {
                if (!confirm("Are you sure you want to delete this collection? All artwork and surveys will be permanently deleted.")) {
                  e.preventDefault();
                }
              }}>
                <input type="hidden" name="intent" value="delete" />
                <Button type="submit" variant="destructive">
                  Delete Collection
                </Button>
              </Form>
            </CardContent>
          </Card>
        </div>
      </main>
    </Layout>
  );
}
