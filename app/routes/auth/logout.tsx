import { redirect } from "react-router";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/logout";

export async function loader({ request }: Route.LoaderArgs) {
  const { supabase, headers } = createServerClient(request);
  await supabase.auth.signOut();
  throw redirect("/", { headers });
}

export async function action({ request }: Route.ActionArgs) {
  const { supabase, headers } = createServerClient(request);
  await supabase.auth.signOut();
  throw redirect("/", { headers });
}

export default function Logout() {
  return null;
}
