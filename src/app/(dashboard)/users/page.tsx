import { DataTable, DataError, StatusPill } from "@/components/data-table";
import { PageHeading } from "@/components/page-heading";
import { UserAccessEditor } from "@/components/user-access-editor";
import { requireStaff } from "@/lib/auth";

export default async function UsersPage() {
  const { supabase, profile } = await requireStaff(true);
  const [profilesResult, subscriptionsResult, plansResult] = await Promise.all([
    supabase.from("profiles").select("id,email,full_name,role,status,ai_messages_used_this_month,ai_quota_reset_at,last_seen_at,created_at,country_id,grade_id").order("created_at", { ascending: false }).limit(250),
    supabase.from("user_subscriptions").select("user_id,plan_id,status,current_period_end").in("status", ["active", "trialing"]).order("current_period_end", { ascending: false }),
    supabase.from("subscription_plans").select("id,name_ar"),
  ]);
  const profiles = profilesResult.data ?? [];
  const subscriptions = subscriptionsResult.data ?? [];
  const plans = plansResult.data ?? [];
  const planNames = Object.fromEntries(plans.map((plan) => [plan.id, plan.name_ar]));
  const subscriptionByUser = new Map<string, (typeof subscriptions)[number]>();
  for (const subscription of subscriptions) if (!subscriptionByUser.has(subscription.user_id)) subscriptionByUser.set(subscription.user_id, subscription);

  return <>
    <PageHeading eyebrow="إدارة الحسابات" title="المستخدمون" description="إدارة الأدوار وحالة الحساب ومتابعة حصة استخدام المعلم الذكي." />
    {profilesResult.error && <div style={{ marginBottom: 16 }}><DataError message="تعذر تحميل المستخدمين. تحقق من صلاحيات المشرف وسياسات RLS." /></div>}
    <section className="card">
      <div className="toolbar"><div><h2 className="card-title">سجل الحسابات</h2><p className="card-description">عرض أول 250 حساباً، مرتبة بالأحدث.</p></div><span className="pill">{profiles.length} مستخدم</span></div>
      <DataTable rows={profiles} columns={[
        { key: "full_name", label: "المستخدم", render: (user) => <div><strong>{user.full_name}</strong><div className="row-meta">{user.email ?? user.id}</div></div> },
        { key: "role", label: "الدور" },
        { key: "status", label: "الحالة", render: (user) => <StatusPill value={user.status} /> },
        { key: "subscription", label: "الاشتراك", render: (user) => {
          const sub = subscriptionByUser.get(user.id);
          return sub ? planNames[sub.plan_id] ?? sub.plan_id : "مجاني";
        } },
        { key: "ai_messages_used_this_month", label: "رسائل AI", render: (user) => `${user.ai_messages_used_this_month} رسالة` },
        { key: "access", label: "تغيير الدور / الحالة", render: (user) => <UserAccessEditor userId={user.id} initialRole={user.role} initialStatus={user.status} allowSuperAdmin={profile.role === "super_admin"} /> },
      ]} />
    </section>
  </>;
}
