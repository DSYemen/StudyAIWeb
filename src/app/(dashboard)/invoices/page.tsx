import { DataTable, DataError, StatusPill } from "@/components/data-table";
import { PageHeading } from "@/components/page-heading";
import { requireStaff } from "@/lib/auth";

function formatAmount(amount: number, currency: string) {
  return new Intl.NumberFormat("ar", { style: "currency", currency }).format(amount / 100);
}

export default async function InvoicesPage() {
  const { supabase } = await requireStaff(true);
  const [invoicesResult, transactionsResult, profilesResult] = await Promise.all([
    supabase.from("invoices").select("id,invoice_number,user_id,plan_id,status,total_cents,currency,provider,provider_invoice_id,issued_at,paid_at,hosted_invoice_url").order("issued_at", { ascending: false }).limit(200),
    supabase.from("payment_transactions").select("id,invoice_id,user_id,amount_cents,currency,payment_method,status,provider,provider_payment_intent_id,created_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("profiles").select("id,email,full_name").limit(500),
  ]);
  const profiles = Object.fromEntries((profilesResult.data ?? []).map((profile) => [profile.id, profile]));
  const invoices = invoicesResult.data ?? [];
  const transactions = transactionsResult.data ?? [];
  return <>
    <PageHeading eyebrow="السجل المالي" title="الفواتير والمدفوعات" description="سجل تدقيقي للمدفوعات والفواتير. عمليات الاسترداد تتم عبر مزود الدفع ولا تنفذها هذه الشاشة." />
    {(invoicesResult.error || transactionsResult.error) && <div style={{ marginBottom: 16 }}><DataError message="تعذر تحميل السجل المالي. تأكد من صلاحية المشرف وسياسات قاعدة البيانات." /></div>}
    <section className="card" style={{ marginBottom: 16 }}>
      <h2 className="card-title">الفواتير ({invoices.length})</h2>
      <DataTable rows={invoices} columns={[
        { key: "invoice_number", label: "رقم الفاتورة" },
        { key: "user_id", label: "المستخدم", render: (invoice) => profiles[invoice.user_id]?.email ?? invoice.user_id },
        { key: "plan_id", label: "الباقة" },
        { key: "total_cents", label: "الإجمالي", render: (invoice) => formatAmount(invoice.total_cents, invoice.currency) },
        { key: "status", label: "الحالة", render: (invoice) => <StatusPill value={invoice.status} /> },
        { key: "provider", label: "مزود الدفع" },
        { key: "issued_at", label: "تاريخ الإصدار", render: (invoice) => new Date(invoice.issued_at).toLocaleDateString("ar") },
      ]} />
    </section>
    <section className="card">
      <h2 className="card-title">عمليات الدفع ({transactions.length})</h2>
      <DataTable rows={transactions} columns={[
        { key: "created_at", label: "التاريخ", render: (tx) => new Date(tx.created_at).toLocaleString("ar") },
        { key: "user_id", label: "المستخدم", render: (tx) => profiles[tx.user_id]?.email ?? tx.user_id },
        { key: "amount_cents", label: "المبلغ", render: (tx) => formatAmount(tx.amount_cents, tx.currency) },
        { key: "payment_method", label: "الطريقة" },
        { key: "provider", label: "المزود" },
        { key: "status", label: "الحالة", render: (tx) => <StatusPill value={tx.status} /> },
      ]} />
    </section>
  </>;
}
