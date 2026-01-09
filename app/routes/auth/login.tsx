import { Form, Link, redirect } from "react-router";
import { z } from "zod";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Layout } from "~/components/layout";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/login";

const loginSchema = z.object({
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
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  const result = loginSchema.safeParse({ email, password });
  if (!result.success) {
    return {
      error: result.error.issues[0].message,
      fields: { email },
    };
  }

  const { supabase, headers } = createServerClient(request);
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    return {
      error: "Invalid email or password. Please try again.",
      fields: { email },
    };
  }

  return redirect("/dashboard", { headers });
}

export default function Login({ actionData }: Route.ComponentProps) {
  return (
    <Layout showNav={false}>
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <div className="text-center mb-8">
            <h1 className="font-serif text-4xl font-semibold text-foreground mb-3">
              museo.
            </h1>
            <p className="text-muted-foreground">
              Collaborative art curation
            </p>
          </div>

          <Form method="post" className="space-y-6">
            {actionData?.error && (
              <div className="bg-destructive/10 text-destructive text-sm p-3 rounded border border-destructive/20">
                {actionData.error}
              </div>
            )}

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
                autoComplete="current-password"
                required
                placeholder="Enter your password"
              />
            </div>

            <Button type="submit" className="w-full">
              Sign In
            </Button>
          </Form>

          <p className="text-center text-sm text-muted-foreground mt-6">
            Don't have an account?{" "}
            <Link to="/auth/register" viewTransition className="text-primary hover:underline">
              Create one
            </Link>
          </p>
        </div>
      </main>
    </Layout>
  );
}
