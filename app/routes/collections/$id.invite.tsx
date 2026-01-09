import { useState } from "react";
import { Form, Link } from "react-router";
import { z } from "zod";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "~/components/ui/card";
import { Badge } from "~/components/ui/badge";
import { Layout } from "~/components/layout";
import { requireUser } from "~/lib/auth.server";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/$id.invite";

const inviteSchema = z.object({
  emails: z.string().min(1, "Please enter at least one email address"),
});

export function meta() {
  return [{ title: "Invite Contributors - museo." }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);

  const { data: collection, error } = await supabase
    .from("collections")
    .select(`
      *,
      collection_invites(id, email, accepted_at, user_id)
    `)
    .eq("id", params.id)
    .eq("creator_id", user.id)
    .single();

  if (error || !collection) {
    throw new Response("Collection not found or access denied", { status: 404 });
  }

  // Generate invite link
  const baseUrl = new URL(request.url).origin;
  const inviteLink = `${baseUrl}/collections/${collection.id}`;

  return {
    collection,
    inviteLink,
    invites: collection.collection_invites || [],
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireUser(request);
  const formData = await request.formData();
  const { supabase } = createServerClient(request);

  // Verify ownership
  const { data: collection } = await supabase
    .from("collections")
    .select("id")
    .eq("id", params.id)
    .eq("creator_id", user.id)
    .single();

  if (!collection) {
    return { error: "Access denied" };
  }

  const emails = formData.get("emails") as string;

  const result = inviteSchema.safeParse({ emails });
  if (!result.success) {
    return { error: result.error.issues[0].message };
  }

  // Parse emails (comma or newline separated)
  const emailList = emails
    .split(/[,\n]/)
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e && z.string().email().safeParse(e).success);

  if (emailList.length === 0) {
    return { error: "No valid email addresses found" };
  }

  // Insert invites (ignore duplicates)
  const invites = emailList.map((email) => ({
    collection_id: params.id!,
    email,
  }));

  const { error } = await supabase
    .from("collection_invites")
    .upsert(invites, { onConflict: "collection_id,email", ignoreDuplicates: true });

  if (error) {
    return { error: "Failed to save invites. Please try again." };
  }

  return { success: true, count: emailList.length };
}

export default function InviteContributors({ loaderData, actionData }: Route.ComponentProps) {
  const { collection, inviteLink, invites } = loaderData;
  const [copied, setCopied] = useState(false);

  const inviteMessage = `You're invited to contribute to "${collection.title || "an art collection"}" on museo.!

${collection.description || ""}

Join here: ${inviteLink}

Looking forward to seeing your contributions!`;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(inviteMessage);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const pendingInvites = invites.filter((i: any) => !i.accepted_at);
  const acceptedInvites = invites.filter((i: any) => i.accepted_at);

  return (
    <Layout
      rightContent={
        <Button variant="ghost" asChild>
          <Link to={`/collections/${collection.id}`} viewTransition>Back to Collection</Link>
        </Button>
      }
    >
      <main className="max-w-2xl mx-auto px-4 py-12">
        <div className="text-center mb-8">
          <h1 className="font-serif text-3xl font-semibold text-foreground mb-2">
            Invite Contributors
          </h1>
          <p className="text-muted-foreground">
            Share this collection with friends to gather artwork together
          </p>
        </div>

        <div className="space-y-8">
          {/* Invite Message */}
          <Card>
            <CardHeader>
              <CardTitle className="font-serif">Share Invitation</CardTitle>
              <CardDescription>
                Copy this message to send to your friends via email or messaging
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea
                readOnly
                value={inviteMessage}
                rows={6}
                className="font-mono text-sm"
              />
              <Button onClick={handleCopy} className="w-full">
                {copied ? "Copied!" : "Copy Invitation Message"}
              </Button>
            </CardContent>
          </Card>

          {/* Add Emails */}
          <Card>
            <CardHeader>
              <CardTitle className="font-serif">Track Invites</CardTitle>
              <CardDescription>
                Add email addresses to keep track of who you've invited.
                They'll be linked automatically when they sign up.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Form method="post" className="space-y-4">
                {actionData?.error && (
                  <div className="bg-destructive/10 text-destructive text-sm p-3 rounded border border-destructive/20">
                    {actionData.error}
                  </div>
                )}
                {actionData?.success && (
                  <div className="bg-green-50 text-green-700 text-sm p-3 rounded border border-green-200">
                    Added {actionData.count} invite{actionData.count !== 1 ? "s" : ""}!
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="emails">Email Addresses</Label>
                  <Textarea
                    id="emails"
                    name="emails"
                    rows={3}
                    placeholder="friend1@email.com, friend2@email.com&#10;or one email per line"
                  />
                  <p className="text-xs text-muted-foreground">
                    Separate multiple emails with commas or new lines
                  </p>
                </div>

                <Button type="submit" variant="outline" className="w-full">
                  Add to Invite List
                </Button>
              </Form>
            </CardContent>
          </Card>

          {/* Current Invites */}
          {invites.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="font-serif">Invite Status</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {acceptedInvites.length > 0 && (
                  <div>
                    <h4 className="text-sm font-medium text-foreground mb-2">
                      Joined ({acceptedInvites.length})
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {acceptedInvites.map((invite: any) => (
                        <Badge key={invite.id} variant="secondary">
                          {invite.email}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {pendingInvites.length > 0 && (
                  <div>
                    <h4 className="text-sm font-medium text-muted-foreground mb-2">
                      Pending ({pendingInvites.length})
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {pendingInvites.map((invite: any) => (
                        <Badge key={invite.id} variant="outline">
                          {invite.email}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </main>
    </Layout>
  );
}
