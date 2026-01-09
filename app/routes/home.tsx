import { redirect } from "react-router";
import { getUser } from "~/lib/auth.server";
import type { Route } from "./+types/home";

export function meta() {
  return [
    { title: "museo." },
    { name: "description", content: "Collaborative art curation platform" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getUser(request);

  if (user) {
    throw redirect("/dashboard");
  }

  throw redirect("/auth/login");
}

export default function Home() {
  return null;
}
