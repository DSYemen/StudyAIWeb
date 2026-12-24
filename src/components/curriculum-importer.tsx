"use client";

import Link from "next/link";
import { useState } from "react";
import { BookIngestion } from "@/components/book-ingestion";

type Country = { id: string; name: string };
type Grade = { id: string; country_id: string; name: string };
type Semester = { id: string; grade_id: string | null; name: string };
type Book = {
  id: string;
  grade_id: string;
  semester_id: string | null;
  name: string;
  academic_year: string | null;
};

export function CurriculumImporter({
  countries,
  grades,
  semesters,
  books,
}: {
  countries: Country[];
  grades: Grade[];
  semesters: Semester[];
  books: Book[];
}) {
  const [countryId, setCountryId] = useState("");
  const [gradeId, setGradeId] = useState("");
  const [semesterId, setSemesterId] = useState("");
  const [bookId, setBookId] = useState("");

  const availableGrades = grades.filter((grade) => grade.country_id === countryId);
  const availableSemesters = semesters.filter((semester) => semester.grade_id === null || semester.grade_id === gradeId);
  const availableBooks = books.filter((book) => book.grade_id === gradeId);
  const selectedBook = availableBooks.find((book) => book.id === bookId);

  return <div style={{ display: "grid", gap: 16 }}>
    <section className="card">
      <h2 className="card-title">حدد سياق المنهج</h2>
      <p className="card-description">استيراد Markdown هو قناة رفع خاصة بملفات .md/.markdown إلى مادة أو كتاب موجود. اختر الدولة والصف والفصل والكتاب، وسيُحفظ المحتوى كمسودات مرتبطة بالسجل نفسه؛ ولا ينشئ استيراد Markdown سجلاً منفصلاً للمادة.</p>
      <div className="form-grid" style={{ marginTop: 16 }}>
        <div className="field">
          <label htmlFor="import-country">الدولة</label>
          <select id="import-country" value={countryId} required onChange={(event) => {
            setCountryId(event.target.value);
            setGradeId("");
            setSemesterId("");
            setBookId("");
          }}>
            <option value="">اختر الدولة</option>
            {countries.map((country) => <option key={country.id} value={country.id}>{country.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="import-grade">الصف الدراسي</label>
          <select id="import-grade" value={gradeId} required disabled={!countryId} onChange={(event) => {
            setGradeId(event.target.value);
            setSemesterId("");
            setBookId("");
          }}>
            <option value="">اختر الصف</option>
            {availableGrades.map((grade) => <option key={grade.id} value={grade.id}>{grade.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="import-semester">الفصل الدراسي</label>
          <select id="import-semester" value={semesterId} required disabled={!gradeId} onChange={(event) => {
            setSemesterId(event.target.value);
            setBookId("");
          }}>
            <option value="">اختر الفصل</option>
            {availableSemesters.map((semester) => <option key={semester.id} value={semester.id}>{semester.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="import-book">الكتاب الموجود</label>
          <select id="import-book" value={bookId} required disabled={!semesterId} onChange={(event) => setBookId(event.target.value)}>
            <option value="">اختر الكتاب</option>
            {availableBooks.map((book) => {
              const bookSemester = semesters.find((semester) => semester.id === book.semester_id)?.name;
              return <option key={book.id} value={book.id}>
                {[book.name, book.academic_year, bookSemester].filter(Boolean).join(" — ")}
              </option>;
            })}
          </select>
          {semesterId && availableBooks.length === 0 && (
            <span className="row-meta">لا يوجد كتاب لهذا الصف. <Link href="/books" style={{ color: "var(--green)" }}>أضف كتاباً أولاً</Link>.</span>
          )}
        </div>
      </div>
    </section>

    {selectedBook && semesterId && (
      <BookIngestion key={`${selectedBook.id}:${semesterId}`} bookId={selectedBook.id} semesterId={semesterId} initialJobs={[]} markdownOnly />
    )}

    <div className="callout">
      يتطلب التضمين ضبط GEMINI_API_KEY وعمليات الرفع حدّ الطلبات المهيأ عبر Upstash. تُحفظ المقاطع والتضمينات كمسودات بعد نجاح المعالجة. راجع المقاطع في <Link href="/nodes" style={{ textDecoration: "underline" }}>شجرة المحتوى</Link>، ثم انشرها وانشر الكتاب من <Link href="/books" style={{ textDecoration: "underline" }}>صفحة الكتب</Link> بعد اعتمادها لتصبح متاحة لتطبيق Android.
    </div>
  </div>;
}
