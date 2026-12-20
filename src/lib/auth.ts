import "server-only";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export type AdminProfile = {
  id: string;
  email: string | null;
  full_name: string;
  role: "editor" | "admin" | "super_admin";
  status: string;
};

export async function requireStaff(allowAdminOnly = false) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id,email,full_name,role,status")
    .eq("id", user.id)
    .single();

  if (error || !profile || profile.status !== "active") redirect("/login?error=unauthorized");
  const allowed = allowAdminOnly
    ? profile.role === "admin" || profile.role === "super_admin"
    : ["editor", "admin", "super_admin"].includes(profile.role);
  if (!allowed) redirect("/login?error=unauthorized");
  return { supabase, user, profile: profile as AdminProfile };
}

export async function getStaffProfile() {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError?.name === "AuthSessionMissingError") return null;
  if (authError) throw new Error(`تعذر التحقق من جلسة الدخول: ${authError.message}`);
  if (!user) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("id,email,full_name,role,status")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw new Error(`تعذر التحقق من صلاحيات الحساب: ${error.message}`);
  if (!data || data.status !== "active" || !["editor", "admin", "super_admin"].includes(data.role)) return null;
  return data as AdminProfile;
}
