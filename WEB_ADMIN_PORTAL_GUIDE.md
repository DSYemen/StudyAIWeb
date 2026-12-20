# الدليل المعماري لبناء بوابة الإدارة الويب (Web Admin Portal) المتوافقة مع Supabase وتطبيق الأندرويد

يوضح هذا الدليل خطوة بخطوة كيفية تصميم وبناء **لوحة تحكم ويب احترافية** لإدارة المناهج الدراسية (حسب الدولة والصف والفصل الدراسي)، ومعالجة الكتب وتوليد متجهات البحث الدلالي (**pgvector Embeddings**)، وإدارة المستخدمين والاشتراكات والفواتير في **Supabase** بما يتوافق تماماً مع تطبيق الأندرويد **مساعد دراستي** وملف التأسيس [`supabase/curriculum_and_billing_seed.sql`](../supabase/curriculum_and_billing_seed.sql).

---

## 1. المكدس التقني الموصى به (Modern Tech Stack)

| الطبقة | التقنية المقترحة | السبب |
| :--- | :--- | :--- |
| **إطار العمل (Full-Stack)** | **Next.js 15+ (App Router) + TypeScript** | يدعم Server Actions و Route Handlers لعزل المفاتيح السرية (`SERVICE_ROLE_KEY` و `GEMINI_API_KEY`) عن المتصفح. |
| **المصادقة وقاعدة البيانات** | **`@supabase/ssr` + `@supabase/supabase-js`** | إدارة جلسات آمنة عبر الكوكيز (`HttpOnly`) والتحقق من صلاحيات `admin` / `editor` في الـ Middleware والخادم. |
| **واجهة المستخدم (RTL Arabic)** | **Tailwind CSS + shadcn/ui + Lucide Icons + `dir="rtl"`** | مكونات حديثة، سريعة، متجاوبة، وتدعم اللغة العربية والوضع الليلي بالكامل. |
| **استخراج النصوص من الكتب** | **`unpdf` / `pdf-parse` / `mammoth` (أو Gemini Multimodal OCR)** | استخراج نصوص الكتب العربية بدقة عالية (خصوصاً للكتب المصورة باستخدام Gemini Vision/PDF OCR). |
| **توليد التضمينات (Embeddings)** | **Gemini Embedding (`gemini-embedding-001` بأبعاد `768`)** | متوافق مع العمود `embedding extensions.vector(768)` وفهرس **HNSW** في قاعدة البيانات. |
| **المدفوعات والفواتير** | **Stripe / Moyasar / Google Play RTDN + Webhooks** | معالجة الاشتراكات الشهرية والفصلية والسنوية وتحديث جدول `invoices` و `payment_transactions` تلقائياً. |
| **التحقق من المدخلات** | **Zod + React Hook Form + TanStack Table** | التحقق الصارم من البيانات قبل إرسالها لـ Supabase وعرض الجداول الضخمة بكفاءة. |

---

## 2. التوافق المباشر مع تطبيق الأندرويد

صُمِّمت الجداول والدوال في [`supabase/curriculum_and_billing_seed.sql`](../supabase/curriculum_and_billing_seed.sql) لتتطابق مع استعلامات تطبيق الأندرويد في `SupabaseClient.kt` ومستودع `SupabaseSyncRepository.kt`:

1. **مزامنة المناهج التلقائية واليدوية (Supabase → RoomDB):**
   - يقرأ تطبيق الأندرويد الجداول: `countries`, `grades`, `books`, `units`, `lessons`, `nodes`, `question_bank_items`, `study_materials`.
   - **قاعدة التوافق الحرجة:** عند تعديل أو إضافة دروس في كتاب معيّن عبر لوحة الويب، يجب رفع رقم `books.version` (مثلاً من `1` إلى `2`) حتى يكتشف تطبيق الأندرويد وجود تحديث جديد عند المزامنة.
2. **البحث الدلالي للمعلم الذكي (`rpc/match_curriculum_embeddings`):**
   - يرسل تطبيق الأندرويد الطلب إلى `POST /rest/v1/rpc/match_curriculum_embeddings` بالمعاملات:
     - `query_text`, `country_id`, `grade_id`, `match_count` (ويمكن للويب أو دالة وسيطة تمرير `query_embedding` و `semester_id` أيضاً).
   - الدالة تدعم الوضعين معاً: **البحث المتجهي الهجين (Vector Cosine + Keyword)** عند توفر `query_embedding`، و**البحث النصي العربي (Arabic FTS + Trigram)** كخطة بديلة فورية عند تمرير نص فقط.
3. **حقوق النشر والمسودات (`is_published`):**
   - سياسات RLS تسمح لتطبيق الأندرويد بقراءة الصفوف التي فيها `is_published = TRUE` فقط، بينما يرى المحررون والمشرفون في لوحة الويب المسودات غير المنشورة لمراجعتها قبل النشر.

---

## 3. تهيئة Supabase قبل بناء لوحة الويب

1. **تنفيذ ملف SQL:**
   - افتح **Supabase Dashboard → SQL Editor**، الصق محتوى [`supabase/curriculum_and_billing_seed.sql`](../supabase/curriculum_and_billing_seed.sql) وشغّله.
   - سيتولى السكربت تفعيل إضافات `vector` و `pg_trgm` و `pgcrypto`، وإنشاء الجداول، الفهارس (بما فيها HNSW)، دوال الـ RPC، سياسات RLS، والبيانات الأولية.
2. **إنشاء حاوية التخزين (Storage Bucket):**
   - أنشئ Bucket خاص (Private) باسم `curriculum-pdfs` لحفظ ملفات الكتب PDF والملفات المصدرية، وبوكت عام للقراءة فقط باسم `book-covers` لأغلفة الكتب.
   - أضف سياسة Storage تسمح بالرفع والحذف فقط للمستخدمين الذين يحققون `public.is_curriculum_editor()`.
3. **تعيين أول حساب مشرف (`super_admin`):**
   - سجّل حسابك أولاً عبر واجهة Auth، ثم نفّذ في SQL Editor:
     ```sql
     UPDATE public.profiles
     SET role = 'super_admin'
     WHERE email = 'admin@yourdomain.com';
     ```
   - *(ملاحظة أمنية: يوجد Trigger في قاعدة البيانات يمنع أي مستخدم من تغيير عمود `role` لنفسه من العميل؛ لذلك يجب ترقية أول مشرف من SQL Editor أو عبر `SERVICE_ROLE_KEY`).*

---

## 4. هيكلة مشروع لوحة الويب (Next.js App Router)

```text
admin-portal/
├── src/
│   ├── app/
│   │   ├── (auth)/login/page.tsx               # تسجيل دخول المشرفين والمحررين
│   │   ├── (dashboard)/
│   │   │   ├── layout.tsx                      # القائمة الجانبية العربية + حارس الصلاحيات
│   │   │   ├── page.tsx                        # إحصائيات الطلاب، الاشتراكات، والمناهج
│   │   │   ├── taxonomy/page.tsx               # إدارة الدول والصفوف والفصول الدراسية
│   │   │   ├── books/
│   │   │   │   ├── page.tsx                    # قائمة الكتب وإصداراتها ونشرها
│   │   │   │   └── [bookId]/ingest/page.tsx    # رفع PDF/DOCX ومتابعة حالة التضمين
│   │   │   ├── nodes/page.tsx                  # استعراض/تعديل الشجرة التعليمية والتضمينات
│   │   │   ├── question-bank/page.tsx          # رفع وإدارة الأسئلة الوزارية (CSV / JSON / UI)
│   │   │   ├── users/page.tsx                  # إدارة المستخدمين والأدوار والحصص الشهرية
│   │   │   ├── plans/page.tsx                  # إدارة باقات الاشتراك والأسعار
│   │   │   └── invoices/page.tsx               # سجل الفواتير والمدفوعات والاسترداد
│   │   └── api/
│   │       ├── admin/ingest-book/route.ts      # معالجة الكتاب + تقطيعه + توليد Embeddings
│   │       ├── admin/search-test/route.ts      # تجربة البحث الدلالي RAG قبل النشر
│   │       └── webhooks/billing/route.ts       # استقبال إشعارات الدفع (Stripe / Moyasar)
│   └── lib/
│       ├── supabase/server.ts                  # عميل SSR وعميل Service Role للعمليات الحساسة
│       ├── ai/embeddings.ts                    # دالة استدعاء Gemini Embeddings (768-dim)
│       └── curriculum/chunker.ts               # تقطيع النصوص العربية مع التداخل (Overlap)
```

---

## 5. مسار رفع ومعالجة المناهج وتوليد التضمينات (RAG Ingestion Pipeline)

لضمان أعلى دقة للمعلم الذكي في تطبيق الأندرويد، نفّذ الخطوات التالية في الخادم (Route Handler أو Supabase Edge Function):

### الخطوة 1: الرفع والتسجيل
1. يختار المحرر: **الدولة (`country_id`) ← الصف (`grade_id`) ← الفصل (`semester_id`) ← الكتاب (`book_id`)**.
2. يرفع ملف PDF إلى `curriculum-pdfs/{country_id}/{grade_id}/{book_id}.pdf`.
3. يُنشأ سجل في `curriculum_ingestion_jobs` بحالة `queued`.

### الخطوة 2: استخراج النص وتنظيفه (Arabic-Aware Cleaning)
- استخرج النص صفحة بصفحة للحفاظ على رقم الصفحة الفعلي (`page_number`) ليظهر للطالب كمصدر موثوق في التطبيق.
- نظّف النصوص العربية (إزالة فواصل الأسطر المكسورة، وتطبيع المسافات، مع **إبقاء** الرموز الرياضية ومعادلات LaTeX).
- للكتب المصورة (Scanned PDFs)، مرّر الصفحات إلى نموذج Gemini Multimodal لاستخراج النص والمعادلات بصيغة Markdown + LaTeX.

### الخطوة 3: التقطيع الذكي (Hierarchical Semantic Chunking)
- أنشئ أولاً سجل الوحدة (`units`) والدرس (`lessons`) ثم قسّم كل درس إلى مقاطع (`nodes`) بحجم مثالي:
  - **حجم المقطع:** `350 – 500` كلمة (أو `~600–800` توكن).
  - **التداخل (Overlap):** `60 – 80` كلمة بين كل مقطعين متتاليين حتى لا تنقطع القوانين أو الأمثلة.
  - اربط كل Node بـ `book_id`, `country_id`, `grade_id`, `semester_id`, `parent_id`, `page_number`, و `path` (مثال: `/phy_12/u1/l1/c2`).

### الخطوة 4: توليد المتجهات (`vector(768)`) وتخزينها
```typescript
// مثال TypeScript في الخادم لتوليد التضمين بأبعاد 768 عبر Gemini API
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

export async function generateCurriculumEmbedding(title: string, content: string): Promise<number[]> {
  const textToEmbed = `${title}\n\n${content}`.slice(0, 8000);
  const response = await ai.models.embedContent({
    model: "gemini-embedding-001",
    contents: textToEmbed,
    config: {
      taskType: "RETRIEVAL_DOCUMENT",
      outputDimensionality: 768,
    },
  });
  return response.embeddings?.[0]?.values ?? [];
}
```
> **ملاحظة:** عند البحث من طرف المستخدم، استخدم `taskType: "RETRIEVAL_QUERY"` مع نفس `outputDimensionality: 768`.

### الخطوة 5: الحفظ الدفعي (Batch Upsert) وتحديث الإصدار
- ارفع المقاطع على دفعات (`50` سجل في كل دفعة) إلى جدول `nodes` مع `embedding`.
- حدّث `curriculum_ingestion_jobs` إلى `completed` مع إجمالي عدد المقاطع.
- ارفع `books.version = books.version + 1` وفعّل `is_published = TRUE` بعد المراجعة.

---

## 6. إدارة المستخدمين والاشتراكات والفواتير

### 6.1 حوكمة المستخدمين والأدوار (RBAC)
- تعرض صفحة `/users` جدول `profiles` مع ربطه بالاشتراك النشط (`user_subscriptions`) وحصة الذكاء الاصطناعي (`ai_messages_used_this_month`).
- يجب أن تتم عمليات تغيير الأدوار (`student` / `teacher` / `editor` / `admin`) أو تعليق الحساب (`status = 'suspended'`) عبر **Server Actions / API Routes** تتحقق أولاً من أن المستخدم الحالي دوره `admin` أو `super_admin`.

### 6.2 تدفق الدفع وإصدار الفواتير (Billing & Webhooks)
1. **بدء الاشتراك (Checkout):**
   - يختار الطالب باقة من `subscription_plans` (`plan_pro_monthly` أو `plan_pro_semester` أو `plan_pro_yearly`).
   - ينشئ الخادم جلسة دفع لدى بوابة الدفع (Stripe أو Moyasar أو التحقق من إيصال Google Play) ويرسل `user_id` و `plan_id` في الـ `metadata`.
2. **معالجة Webhook الدفع (Server-Only):**
   - تحقق دائماً من **التوقيع المشفر للـ Webhook** (`stripe.webhooks.constructEvent` أو توقيع Moyasar) قبل قبول الطلب.
   - استخدم **Idempotency** بالاعتماد على `provider_invoice_id` و `provider_payment_intent_id` (المحددة بـ `UNIQUE` في SQL) لمنع تكرار الفواتير.
   - عند نجاح الدفع (`invoice.paid` / `payment_succeeded`):
     1. حدّث أو أنشئ السجل في `user_subscriptions` (`status = 'active'` وتحديث `current_period_start` و `current_period_end`).
     2. أنشئ فاتورة في `invoices` (`status = 'paid'`, `paid_at = NOW()`, تفاصيل البنود في `line_items`).
     3. سجّل العملية المالية في `payment_transactions` للرجوع إليها عند التدقيق أو الاسترداد.
3. **عرض الفواتير والتحقق من الحصة:**
   - يستطيع الطالب من التطبيق أو الويب استعراض فواتيره فقط (محمي بسياسة `auth.uid() = user_id`).
   - عند استدعاء خدمات الذكاء الاصطناعي المدارة، استدعِ دالة `public.get_user_active_entitlement()` للتحقق من سقف الرسائل الشهرية المتاحة للباقة النشطة.

---

## 7. قائمة التحقق الأمنية (Security Checklist)

- [ ] **لا تكشف أبداً** `SUPABASE_SECRET_KEY` أو `SUPABASE_SERVICE_ROLE_KEY` أو `GEMINI_API_KEY` أو مفاتيح بوابات الدفع في كود المتصفح (`NEXT_PUBLIC_*`).
- [ ] **فعّل RLS دائماً** على كل جدول جديد؛ السياسات الموجودة في ملف SQL تطبّق مبدأ **Zero-Trust**.
- [ ] **تحقق من الجلسة في الخادم** عبر `supabase.auth.getUser()` وليس `getSession()` وحدها داخل Server Actions و API Routes.
- [ ] **قيّد حجم الملفات ونوعها** عند الرفع (مثلاً PDF/DOCX فقط وبحد أقصى 50MB) وتحقق من MIME Type في الخادم.
- [ ] **أضف Rate Limiting** على نقاط نهاية البحث والرفع والدفع لحماية الموارد من الإساءة.
- [ ] **اختبر البحث الدلالي** عبر شاشة `/api/admin/search-test` لكل دولة وصف وفصل قبل تفعيل `is_published = TRUE`.
