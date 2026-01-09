import { Form, Link, redirect } from "react-router";
import { z } from "zod";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Card, CardContent } from "~/components/ui/card";
import { Layout } from "~/components/layout";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/register";

const registerSchema = z.object({
  name: z.string().min(1, "Please enter your name"),
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export async function loader({ request }: Route.LoaderArgs) {
  const { supabase } = createServerClient(request);
  const { data: { user } } = await supabase.auth.getUser();

  if (user) {
    throw redirect("/dashboard");
  }

  return {};
}

export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  const name = formData.get("name") as string;
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  const result = registerSchema.safeParse({ name, email, password });
  if (!result.success) {
    return {
      error: result.error.issues[0].message,
      fields: { name, email },
    };
  }

  const { supabase, headers } = createServerClient(request);

  // Get the origin for the email confirmation redirect
  const origin = new URL(request.url).origin;

  const { error, data } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { name },
      emailRedirectTo: `${origin}/auth/callback`,
    },
  });

  if (error) {
    if (error.message.includes("already registered")) {
      return {
        error: "This email is already registered. Please sign in instead.",
        fields: { name, email },
      };
    }
    return {
      error: "Something went wrong. Please try again.",
      fields: { name, email },
    };
  }

  // If email confirmation is required, show success message
  // Otherwise redirect to dashboard
  if (data.user && !data.session) {
    return {
      success: true,
      email,
    };
  }

  return redirect("/dashboard", { headers });
}

export default function Register({ actionData }: Route.ComponentProps) {
  // Show success message if registration succeeded but needs email confirmation
  if (actionData?.success) {
    return (
      <Layout showNav={false}>
        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <Card className="max-w-md w-full">
            <CardContent className="py-12 text-center">
              <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
              </div>
              <h2 className="font-serif text-2xl font-semibold mb-2">Check Your Email</h2>
              <p className="text-muted-foreground mb-4">
                We've sent a confirmation link to:
              </p>
              <p className="font-medium text-foreground mb-6">
                {actionData.email}
              </p>
              <p className="text-sm text-muted-foreground mb-6">
                Click the link in the email to activate your account and start creating collections.
              </p>
              <Button variant="outline" asChild>
                <Link to="/auth/login" viewTransition>Back to Sign In</Link>
              </Button>
            </CardContent>
          </Card>
        </main>
      </Layout>
    );
  }

  return (
    <Layout showNav={false}>
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <div className="text-center mb-8">
            <h1 className="font-serif text-4xl font-semibold text-foreground mb-3">
              museo.
            </h1>
            <p className="text-muted-foreground">
              Create an account to start curating
            </p>
          </div>

          <Form method="post" className="space-y-6">
            {actionData?.error && (
              <div className="bg-destructive/10 text-destructive text-sm p-3 rounded border border-destructive/20">
                {actionData.error}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                name="name"
                type="text"
                autoComplete="name"
                required
                defaultValue={actionData?.fields?.name}
                placeholder="Your name"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                defaultValue={actionData?.fields?.email}
                placeholder="curator@museum.com"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                placeholder="At least 6 characters"
              />
            </div>

            <Button type="submit" className="w-full">
              Create Account
            </Button>
          </Form>

          <p className="text-center text-sm text-muted-foreground mt-6">
            Already have an account?{" "}
            <Link to="/auth/login" viewTransition className="text-primary hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </Layout>
  );
}
