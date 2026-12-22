"use client";

import { DataTable, StatusPill } from "@/components/data-table";
import { RecordAction } from "@/components/mutation-form";
import { RecordEditor } from "@/components/record-editor";

type Unit = {
  id: string;
  book_id: string;
  semester_id: string | null;
  title: string;
  description: string | null;
  order_index: number;
  is_active: boolean;
};

type Lesson = {
  id: string;
  unit_id: string;
  title: string;
  content: string;
  summary: string | null;
  page_number: number | null;
  order_index: number;
  is_active: boolean;
};

export function CurriculumRecordManager({
  units,
  lessons,
  books,
  semesters,
}: {
  units: Unit[];
  lessons: Lesson[];
  books: Array<{ id: string; name: string }>;
  semesters: Array<{ id: string; name: string }>;
}) {
  const bookNames = Object.fromEntries(books.map((book) => [book.id, book.name]));
  const unitNames = Object.fromEntries(units.map((unit) => [unit.id, unit.title]));
  return <div className="content-grid" style={{ marginTop: 16 }}>
    <section className="card">
      <h2 className="card-title">الوحدات ({units.length})</h2>
      <DataTable rows={units} columns={[
        { key: "title", label: "الوحدة", render: (unit) => <div><strong>{unit.title}</strong><div className="row-meta">{bookNames[unit.book_id] ?? unit.book_id}</div></div> },
        { key: "order_index", label: "الترتيب" },
        { key: "is_active", label: "الحالة", render: (unit) => <StatusPill value={unit.is_active ? "active" : "suspended"} /> },
        { key: "actions", label: "إجراءات", render: (unit) => <div style={{ display: "grid", gap: 6 }}>
          <RecordEditor action="updateUnit" initialData={unit} deleteAction="deleteUnit" deleteData={{ id: unit.id }} fields={[
            { name: "title", label: "العنوان", required: true },
            { name: "book_id", label: "الكتاب", type: "select", required: true, options: books.map((book) => ({ value: book.id, label: book.name })) },
            { name: "semester_id", label: "الفصل", type: "select", options: [{ value: "", label: "بدون" }, ...semesters.map((semester) => ({ value: semester.id, label: semester.name }))] },
            { name: "description", label: "الوصف", type: "textarea" },
            { name: "order_index", label: "الترتيب", type: "number", required: true },
            { name: "is_active", label: "نشطة", type: "checkbox" },
          ]} />
          <RecordAction action="toggleUnitActive" data={{ id: unit.id, is_active: !unit.is_active }} label={unit.is_active ? "تعطيل" : "تنشيط"} />
        </div> },
      ]} />
    </section>
    <section className="card">
      <h2 className="card-title">الدروس ({lessons.length})</h2>
      <DataTable rows={lessons} columns={[
        { key: "title", label: "الدرس", render: (lesson) => <div><strong>{lesson.title}</strong><div className="row-meta">{unitNames[lesson.unit_id] ?? lesson.unit_id}</div></div> },
        { key: "page_number", label: "الصفحة" },
        { key: "is_active", label: "الحالة", render: (lesson) => <StatusPill value={lesson.is_active ? "active" : "suspended"} /> },
        { key: "actions", label: "إجراءات", render: (lesson) => <div style={{ display: "grid", gap: 6 }}>
          <RecordEditor action="updateLesson" initialData={lesson} deleteAction="deleteLesson" deleteData={{ id: lesson.id }} fields={[
            { name: "title", label: "العنوان", required: true },
            { name: "unit_id", label: "الوحدة", type: "select", required: true, options: units.map((unit) => ({ value: unit.id, label: `${unit.title} — ${bookNames[unit.book_id] ?? unit.book_id}` })) },
            { name: "page_number", label: "الصفحة", type: "number", required: true },
            { name: "order_index", label: "الترتيب", type: "number", required: true },
            { name: "content", label: "المحتوى", type: "textarea", required: true },
            { name: "summary", label: "الملخص", type: "textarea" },
            { name: "is_active", label: "نشط", type: "checkbox" },
          ]} />
          <RecordAction action="toggleLessonActive" data={{ id: lesson.id, is_active: !lesson.is_active }} label={lesson.is_active ? "تعطيل" : "تنشيط"} />
        </div> },
      ]} />
    </section>
  </div>;
}
