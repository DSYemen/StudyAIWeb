import Link from "next/link";
import { ArrowUpLeft, BookOpen, Boxes, CircleHelp, Users, Wallet } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageHeading } from "@/components/page-heading";
import { DataError } from "@/components/data-table";
import { requireStaff } from "@/lib/auth";

async function countRows(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  table: "profiles" | "books" | "nodes" | "question_bank_items" | "user_subscriptions",
  column?: string,
  value?: string,
) {
  let query = supabase.from(table).select("*", { count: "exact", head: true });
  if (column && value) query = query.eq(column, value);
  const { count, error } = await query;
  return { count, error };
}

export default async function DashboardPage() {
  const { supabase, profile } = await requireStaff();
  const isAdmin = profile.role === "admin" || profile.role === "super_admin";
  const [profiles, books, nodes, questions, subscriptions, jobs] = await Promise.all([
    isAdmin ? countRows(supabase, "profiles") : Promise.resolve({ count: null, error: null }),
    countRows(supabase, "books"),
    countRows(supabase, "nodes"),
    countRows(supabase, "question_bank_items"),
    isAdmin ? countRows(supabase, "user_subscriptions", "status", "active") : Promise.resolve({ count: null, error: null }),
    supabase.from("curriculum_ingestion_jobs")
      .select("id,book_id,status,total_chunks,processed_chunks,created_at")
      .order("created_at", { ascending: false }).limit(5),
  ]);
  const hasError = [profiles, books, nodes, questions, subscriptions].some((item) => item.error) || Boolean(jobs.error);
  const stats = [
    { label: "إجمالي المستخدمين", value: profiles.count, icon: Users, href: isAdmin ? "/users" : "/dashboard" },
    { label: "الكتب الدراسية", value: books.count, icon: BookOpen, href: "/books" },
    { label: "مقاطع المحتوى", value: nodes.count, icon: Boxes, href: "/nodes" },
    { label: "الاشتراكات النشطة", value: subscriptions.count, icon: Wallet, href: isAdmin ? "/plans" : "/dashboard" },
  ];

  return <>
    <PageHeading eyebrow="لوحة المؤشرات" title="نظرة عامة" description="تابع أداء منصة مساعد دراستي وإدارة المحتوى من مكان واحد." />
    {hasError && <div style={{ marginBottom: 16 }}><DataError message="تعذر قراءة بعض إحصائيات Supabase. تحقق من تنفيذ ملف التأسيس وصلاحيات حسابك." /></div>}
    <section className="stats-grid">
      {stats.map((stat) => {
        const Icon = stat.icon;
        return <Link href={stat.href} className="card stat-card" key={stat.label}>
          <div><div className="stat-label">{stat.label}</div><div className="stat-value">{stat.value ?? "—"}</div></div>
          <div className="stat-icon"><Icon size={19} /></div>
        </Link>;
      })}
    </section>
    <div className="content-grid">
      <section className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div><h2 className="card-title">معالجة الكتب الأخيرة</h2><p className="card-description">متابعة استخراج النصوص وتوليد التضمينات.</p></div>
          <Link className="button secondary small" href="/books">عرض الكتب <ArrowUpLeft size={14} /></Link>
        </div>
        {jobs.data?.length ? jobs.data.map((job) => {
          const progress = job.total_chunks ? Math.min(100, Math.round(job.processed_chunks / job.total_chunks * 100)) : 0;
          return <div className="list-row" key={job.id}>
            <div style={{ flex: 1 }}>
              <div className="row-title">{job.book_id}</div>
              <div className="row-meta">المقاطع: {job.processed_chunks} / {job.total_chunks}</div>
              <div className="progress-track" style={{ marginTop: 9, maxWidth: 250 }}><div className="progress-fill" style={{ width: `${progress}%` }} /></div>
            </div>
            <span className={`pill${job.status === "failed" ? " red" : job.status === "completed" ? "" : " orange"}`}>{job.status}</span>
          </div>;
        }) : <div className="empty-state">لا توجد عمليات معالجة حديثة.</div>}
      </section>
      <section className="card">
        <h2 className="card-title">نظرة على المحتوى</h2>
        <p className="card-description">جاهزية المحتوى التعليمي في المنصة.</p>
        <div className="list-row"><span className="row-title">بنك الأسئلة</span><strong>{questions.count ?? "—"}</strong></div>
        <div className="list-row"><span className="row-title">مقاطع البحث الدلالي</span><strong>{nodes.count ?? "—"}</strong></div>
        <Link href="/question-bank" className="button" style={{ marginTop: 18, width: "100%" }}><CircleHelp size={15} />إدارة بنك الأسئلة</Link>
      </section>
    </div>
    <section className="callout" style={{ marginTop: 18 }}>
      تذكير: نشر كتاب أو تحديث محتواه يرفع رقم الإصدار الذي تستخدمه أجهزة Android لاكتشاف تغييرات المنهج.
    </section>
  </>;
}
