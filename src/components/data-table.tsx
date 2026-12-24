"use client";

import { AlertCircle, Inbox } from "lucide-react";
import { useEffect, useRef } from "react";

export type TableColumn<Row> = {
  key: keyof Row | string;
  label: string;
  render?: (row: Row) => React.ReactNode;
};

export function DataTable<Row extends Record<string, unknown>>({
  rows,
  columns,
  emptyMessage = "لا توجد بيانات لعرضها بعد.",
}: {
  rows: Row[];
  columns: TableColumn<Row>[];
  emptyMessage?: string;
}) {
  if (!rows.length) {
    return <div className="empty-state"><Inbox size={25} style={{ margin: "0 auto 10px", opacity: .55 }} /><div>{emptyMessage}</div></div>;
  }
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{columns.map((column) => <th key={String(column.key)}>{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={String(row.id ?? index)}>
              {columns.map((column) => {
                const rawValue = row[column.key as keyof Row];
                return <td key={String(column.key)}>{column.render ? column.render(row) : (rawValue == null || rawValue === "" ? "—" : String(rawValue))}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SelectionCheckbox({
  checked,
  indeterminate = false,
  onChange,
  label,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      aria-label={label}
      className="selection-checkbox"
    />
  );
}

export function DataError({ message = "تعذر تحميل البيانات من قاعدة البيانات." }: { message?: string }) {
  return <div className="callout" role="alert" style={{ background: "#fff7f6", borderColor: "#f5d9d5", color: "#9d443e" }}>
    <AlertCircle size={16} style={{ verticalAlign: "middle", marginLeft: 7 }} />{message}
  </div>;
}

export function StatusPill({ value }: { value: string }) {
  const positive = ["active", "paid", "completed", "succeeded", "published", "trialing"].includes(value);
  const negative = ["suspended", "failed", "refunded", "uncollectible"].includes(value);
  const labels: Record<string, string> = {
    active: "نشط", paid: "مدفوعة", completed: "مكتمل", succeeded: "ناجحة",
    published: "منشور", draft: "مسودة", suspended: "موقوف", failed: "فشل",
    refunded: "مستردة", open: "مفتوحة", queued: "بالانتظار", extracting: "استخراج",
    chunking: "تقطيع", embedding: "تضمين", trialing: "تجريبي", canceled: "ملغى",
    expired: "منتهي", past_due: "متأخر", void: "ملغاة", uncollectible: "متعذرة",
    deleted: "محذوف", pending: "معلّق",
  };
  return <span className={`pill${positive ? "" : negative ? " red" : " gray"}`}>{labels[value] ?? value}</span>;
}
