import { redirect } from "react-router";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/callback";

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");

  if (code) {
    const { supabase, headers } = createServerClient(request);
    await supabase.auth.exchangeCodeForSession(code);
    throw redirect("/dashboard", { headers });
  }

  throw redirect("/dashboard");
}

export default function Callback() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent mx-auto mb-4" />
        <p className="text-muted-foreground">Signing you in...</p>
      </div>
    </div>
  );
}
