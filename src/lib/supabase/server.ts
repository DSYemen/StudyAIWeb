import "server-only";

import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getSupabasePublishableKey, getSupabaseSecretKey, getSupabaseUrl } from "./env";

function getSupabaseEnv() {
  const url = getSupabaseUrl();
  const anonKey = getSupabasePublishableKey();
  if (!url || !anonKey) {
    throw new Error("يرجى ضبط عنوان Supabase ومفتاحه القابل للنشر.");
  }
  return { url, anonKey };
}

export async function createSupabaseServerClient() {
  const { url, anonKey } = getSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server components cannot write cookies; middleware refreshes the session.
        }
      },
    },
  });
}

export function createSupabaseAdminClient() {
  const { url } = getSupabaseEnv();
  const serviceRoleKey = getSupabaseSecretKey();
  if (!serviceRoleKey) {
    throw new Error("يرجى ضبط SUPABASE_SECRET_KEY أو SUPABASE_SERVICE_ROLE_KEY على الخادم.");
  }
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
