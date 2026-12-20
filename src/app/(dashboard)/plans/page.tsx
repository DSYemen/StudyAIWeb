import { DataError, StatusPill } from "@/components/data-table";
import { PageHeading } from "@/components/page-heading";
import { PlanEditor } from "@/components/plan-editor";
import { requireStaff } from "@/lib/auth";

export default async function PlansPage() {
  const { supabase } = await requireStaff(true);
  const { data: plans, error } = await supabase.from("subscription_plans")
    .select("id,slug,name_ar,name_en,description_ar,billing_cycle,price_cents,currency,monthly_ai_message_limit,offline_books_limit,features,is_popular,is_active,sort_order")
    .order("sort_order");
  return <>
    <PageHeading eyebrow="الاشتراكات" title="باقات الاشتراك" description="إدارة كتالوج الخطط وحدود الاستخدام والأسعار. الأسعار مخزنة بأصغر وحدة للعملة." />
    {error && <div style={{ marginBottom: 16 }}><DataError /></div>}
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 15 }}>
      {(plans ?? []).map((plan) => (
        <article className="card" key={plan.id} style={{ borderColor: plan.is_popular ? "#b9ddc7" : undefined }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
            <div><div className="eyebrow">{plan.slug} · {plan.billing_cycle}</div><h2 className="card-title">{plan.name_ar}</h2><p className="card-description">{plan.description_ar}</p></div>
            <StatusPill value={plan.is_active ? "active" : "draft"} />
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, marginTop: 16, direction: "ltr", textAlign: "right" }}>
            {(plan.price_cents / 100).toFixed(2)} <span style={{ fontSize: 12, color: "#748078" }}>{plan.currency}</span>
          </div>
          <PlanEditor plan={plan} />
          {Array.isArray(plan.features) && <div style={{ marginTop: 15, borderTop: "1px solid #eef1ee", paddingTop: 12 }}>
            {(plan.features as string[]).map((feature) => <div className="row-meta" key={feature} style={{ marginBottom: 6 }}>✓ {feature}</div>)}
          </div>}
        </article>
      ))}
    </div>
  </>;
}
