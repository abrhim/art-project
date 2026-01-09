import { redirect } from "react-router";
import { createServerClient } from "./supabase.server";
import type { Profile } from "./database.types";

export async function getUser(request: Request) {
  const { supabase } = createServerClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export async function getUserProfile(request: Request): Promise<Profile | null> {
  const { supabase } = createServerClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  return profile as Profile | null;
}

export async function requireUser(request: Request) {
  const user = await getUser(request);
  if (!user) {
    throw redirect("/auth/login");
  }
  return user;
}

export async function requireUserProfile(request: Request) {
  const profile = await getUserProfile(request);
  if (!profile) {
    throw redirect("/auth/login");
  }
  return profile;
}

export async function getSession(request: Request) {
  const { supabase } = createServerClient(request);
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session;
}
