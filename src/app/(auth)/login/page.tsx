import { redirect } from "next/navigation";
import { GraduationCap } from "lucide-react";
import { getStaffProfile } from "@/lib/auth";
import { LoginForm } from "@/components/login-form";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseEnvironmentStatus } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await getStaffProfile()) redirect("/dashboard");
  const { error } = await searchParams;
  const configured = isSupabaseConfigured();
  const envStatus = getSupabaseEnvironmentStatus();
  return (
    <main className="login-screen">
      <section className="login-card">
        <div className="brand-mark"><GraduationCap size={24} /></div>
        <h1>مرحباً بعودتك</h1>
        <p>سجّل الدخول إلى بوابة إدارة مساعد دراستي للمتابعة وإدارة المحتوى.</p>
        {!configured && <div className="callout" style={{ marginBottom: 15 }}>
          أكمل إعداد متغيرات Supabase في Vercel قبل تسجيل الدخول.
          {!envStatus.url && " مطلوب: NEXT_PUBLIC_SUPABASE_URL."}
          {!envStatus.publishableKey && " مطلوب: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY."}
        </div>}
        <LoginForm error={error} disabled={!configured} />
        <p style={{ margin: "18px 0 0", fontSize: 11 }}>الوصول مخصص للمشرفين ومحرري المناهج.</p>
      </section>
    </main>
  );
}
