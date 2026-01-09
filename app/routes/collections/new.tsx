import { Form, Link, redirect } from "react-router";
import { z } from "zod";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { Layout } from "~/components/layout";
import { requireUser } from "~/lib/auth.server";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/new";

const createCollectionSchema = z.object({
  title: z.string().optional(),
  description: z.string().min(1, "Please add a description for your collection").max(500),
});

export function meta() {
  return [{ title: "New Collection - museo." }];
}

export async function loader({ request }: Route.LoaderArgs) {
  await requireUser(request);
  return {};
}

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUser(request);
  const formData = await request.formData();

  const title = formData.get("title") as string;
  const description = formData.get("description") as string;

  const result = createCollectionSchema.safeParse({ title, description });
  if (!result.success) {
    return {
      error: result.error.issues[0].message,
      fields: { title, description },
    };
  }

  const { supabase } = createServerClient(request);
  const { data: collection, error } = await supabase
    .from("collections")
    .insert({
      creator_id: user.id,
      title: title || null,
      description,
    })
    .select()
    .single();

  if (error) {
    console.error("Failed to create collection:", error);
    return {
      error: `Failed to create collection: ${error.message}`,
      fields: { title, description },
    };
  }

  throw redirect(`/collections/${collection.id}`);
}

export default function NewCollection({ actionData }: Route.ComponentProps) {
  return (
    <Layout
      rightContent={
        <Button variant="ghost" asChild>
          <Link to="/dashboard" viewTransition>Back to Dashboard</Link>
        </Button>
      }
    >
      <main className="max-w-xl mx-auto px-4 py-12">
        <div className="text-center mb-8">
          <h1 className="font-serif text-3xl font-semibold text-foreground mb-2">
            Create a New Collection
          </h1>
          <p className="text-muted-foreground">
            Start gathering artwork for your gallery
          </p>
        </div>

        <Form method="post" className="space-y-6">
          {actionData?.error && (
            <div className="bg-destructive/10 text-destructive text-sm p-3 rounded border border-destructive/20">
              {actionData.error}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="title">Collection Title (Optional)</Label>
            <Input
              id="title"
              name="title"
              type="text"
              defaultValue={actionData?.fields?.title}
              placeholder="e.g., Summer Exhibition 2024"
            />
            <p className="text-xs text-muted-foreground">
              You can add or change the title later before closing submissions
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              name="description"
              required
              rows={4}
              defaultValue={actionData?.fields?.description}
              placeholder="What is this collection about? What kind of artwork are you looking for?"
            />
          </div>

          <div className="flex gap-3">
            <Button type="button" variant="outline" className="flex-1" asChild>
              <Link to="/dashboard" viewTransition>Cancel</Link>
            </Button>
            <Button type="submit" className="flex-1">
              Create Collection
            </Button>
          </div>
        </Form>
      </main>
    </Layout>
  );
}
