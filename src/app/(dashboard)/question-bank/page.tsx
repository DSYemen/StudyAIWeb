import { DataError, DataTable, StatusPill } from "@/components/data-table";
import { MutationForm, RecordAction } from "@/components/mutation-form";
import { PageHeading } from "@/components/page-heading";
import { QuestionImport } from "@/components/question-import";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { QuestionsBulkActions } from "@/components/questions-bulk-actions";
import { RecordEditor } from "@/components/record-editor";

export default async function QuestionBankPage() {
  const supabase = await createSupabaseServerClient();
  const [itemsResult, sectionsResult, subjectsResult, gradesResult, countriesResult, semestersResult] = await Promise.all([
    supabase.from("question_bank_items").select("id,question_text,subject_id,section_id,country_id,grade_id,semester_id,option_a,option_b,option_c,option_d,correct_answer,explanation,year,difficulty,is_ministerial,is_published").order("created_at", { ascending: false }).limit(500),
    supabase.from("question_bank_sections").select("id,title,subject_id,grade_id,semester_id,description,is_active").order("title"),
    supabase.from("question_bank_subjects").select("id,name,emoji,color_hex,sort_order,is_active").order("sort_order"),
    supabase.from("grades").select("id,name,country_id").order("sort_order"),
    supabase.from("countries").select("id,name").order("sort_order"),
    supabase.from("semesters").select("id,name,term_number").order("sort_order"),
  ]);
  const items = itemsResult.data ?? [];
  const sections = sectionsResult.data ?? [];
  const subjects = subjectsResult.data ?? [];
  const grades = gradesResult.data ?? [];
  const countries = countriesResult.data ?? [];
  const semesters = semestersResult.data ?? [];

  return <>
    <PageHeading eyebrow="الأسئلة الوزارية" title="بنك الأسئلة" description="أضف الأسئلة يدوياً أو استورد دفعات JSON وCSV. تظل الأسئلة الجديدة غير منشورة إلى حين مراجعتها." />
    {(itemsResult.error || sectionsResult.error) && <div style={{ marginBottom: 16 }}><DataError /></div>}
    <div className="content-grid" style={{ marginBottom: 16 }}>
      <MutationForm action="createQuestion" title="إضافة سؤال اختيار من متعدد" fields={[
        { name: "id", label: "معرّف السؤال (اختياري)", placeholder: "يُنشأ تلقائياً" },
        { name: "question_text", label: "نص السؤال", type: "textarea", required: true, full: true },
        { name: "section_id", label: "القسم", type: "select", required: true, options: sections.map((item) => ({ value: item.id, label: item.title })) },
        { name: "subject_id", label: "المادة", type: "select", required: true, options: subjects.map((item) => ({ value: item.id, label: item.name })) },
        { name: "country_id", label: "الدولة", type: "select", required: true, options: countries.map((item) => ({ value: item.id, label: item.name })) },
        { name: "grade_id", label: "الصف", type: "select", required: true, options: grades.map((item) => ({ value: item.id, label: item.name })) },
        { name: "semester_id", label: "الفصل (اختياري)", type: "select", options: semesters.map((item) => ({ value: item.id, label: item.name })) },
        { name: "option_a", label: "الخيار أ", required: true },
        { name: "option_b", label: "الخيار ب", required: true },
        { name: "option_c", label: "الخيار ج", required: true },
        { name: "option_d", label: "الخيار د", required: true },
        { name: "correct_answer", label: "الإجابة الصحيحة (0 إلى 3)", type: "number", required: true },
        { name: "year", label: "السنة", defaultValue: "2024" },
        { name: "difficulty", label: "الصعوبة", type: "select", defaultValue: "medium", options: ["easy", "medium", "hard"].map((item) => ({ value: item, label: item })) },
        { name: "explanation", label: "الشرح", type: "textarea", full: true },
        { name: "is_ministerial", label: "سؤال وزاري", type: "checkbox", defaultValue: true },
      ]} buttonLabel="إضافة كمسودة" />
      <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
        <QuestionImport />
        <section className="card">
          <h2 className="card-title">معلومات التهيئة</h2>
          <p className="card-description">لاستيراد الأسئلة يلزم تطابق section_id وsubject_id وgrade_id مع السجلات الموجودة في قاعدة البيانات. معرّف الإجابة الصحيحة: 0 للخيار أ، و3 للخيار د.</p>
        </section>
      </div>
    </div>
    <div className="content-grid" style={{ marginBottom: 16 }}>
      <MutationForm action="createQuestionSubject" title="إضافة مادة لبنك الأسئلة" fields={[
        { name: "id", label: "المعرّف (اختياري)", placeholder: "يُنشأ تلقائياً" },
        { name: "name", label: "اسم المادة", required: true },
        { name: "emoji", label: "الرمز", defaultValue: "📘" },
        { name: "color_hex", label: "اللون", defaultValue: "#3B82F6" },
        { name: "sort_order", label: "الترتيب", type: "number", defaultValue: 0 },
      ]} />
      <MutationForm action="createQuestionSection" title="إضافة قسم للأسئلة" fields={[
        { name: "id", label: "المعرّف (اختياري)", placeholder: "يُنشأ تلقائياً" },
        { name: "title", label: "اسم القسم", required: true },
        { name: "subject_id", label: "المادة", type: "select", required: true, options: subjects.map((item) => ({ value: item.id, label: item.name })) },
        { name: "grade_id", label: "الصف (اختياري)", type: "select", options: grades.map((item) => ({ value: item.id, label: item.name })) },
        { name: "semester_id", label: "الفصل (اختياري)", type: "select", options: semesters.map((item) => ({ value: item.id, label: item.name })) },
        { name: "description", label: "الوصف", type: "textarea" },
      ]} />
    </div>
    <div className="content-grid" style={{ marginBottom: 16 }}>
      <section className="card">
        <h2 className="card-title">مواد بنك الأسئلة ({subjects.length})</h2>
        <DataTable rows={subjects} columns={[
          { key: "name", label: "المادة", render: (item) => <span>{item.emoji} {item.name}</span> },
          { key: "id", label: "المعرّف" },
          { key: "is_active", label: "الحالة", render: (item) => <StatusPill value={item.is_active ? "active" : "suspended"} /> },
          { key: "actions", label: "إجراءات", render: (item) => <div style={{ display: "grid", gap: 6 }}>
            <RecordEditor action="updateQuestionSubject" initialData={item} deleteAction="deleteQuestionSubject" deleteData={{ id: item.id }} fields={[
              { name: "name", label: "اسم المادة", required: true },
              { name: "emoji", label: "الرمز" },
              { name: "color_hex", label: "اللون", required: true },
              { name: "sort_order", label: "الترتيب", type: "number", required: true },
              { name: "is_active", label: "نشطة", type: "checkbox" },
            ]} />
            <RecordAction action="toggleQuestionSubjectActive" data={{ id: item.id, is_active: !item.is_active }} label={item.is_active ? "تعطيل" : "تنشيط"} />
          </div> },
        ]} />
      </section>
      <section className="card">
        <h2 className="card-title">أقسام الأسئلة ({sections.length})</h2>
        <DataTable rows={sections} columns={[
          { key: "title", label: "القسم" },
          { key: "subject_id", label: "المادة", render: (item) => subjects.find((subject) => subject.id === item.subject_id)?.name ?? item.subject_id },
          { key: "is_active", label: "الحالة", render: (item) => <StatusPill value={item.is_active ? "active" : "suspended"} /> },
          { key: "actions", label: "إجراءات", render: (item) => <div style={{ display: "grid", gap: 6 }}>
            <RecordEditor action="updateQuestionSection" initialData={item} deleteAction="deleteQuestionSection" deleteData={{ id: item.id }} fields={[
              { name: "title", label: "اسم القسم", required: true },
              { name: "subject_id", label: "المادة", type: "select", required: true, options: subjects.map((subject) => ({ value: subject.id, label: subject.name })) },
              { name: "grade_id", label: "الصف", type: "select", options: [{ value: "", label: "كل الصفوف" }, ...grades.map((grade) => ({ value: grade.id, label: grade.name }))] },
              { name: "semester_id", label: "الفصل", type: "select", options: [{ value: "", label: "كل الفصول" }, ...semesters.map((semester) => ({ value: semester.id, label: semester.name }))] },
              { name: "description", label: "الوصف", type: "textarea" },
              { name: "is_active", label: "نشط", type: "checkbox" },
            ]} />
            <RecordAction action="toggleQuestionSectionActive" data={{ id: item.id, is_active: !item.is_active }} label={item.is_active ? "تعطيل" : "تنشيط"} />
          </div> },
        ]} />
      </section>
    </div>
    <section className="card">
      <QuestionsBulkActions
        items={items}
        countries={countries}
        grades={grades}
        semesters={semesters}
        subjects={subjects}
        sections={sections}
      />
    </section>
  </>;
}
