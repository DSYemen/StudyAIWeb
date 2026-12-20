# بوابة إدارة مساعد دراستي

بوابة عربية RTL مبنية باستخدام Next.js App Router وTypeScript وSupabase SSR. تدير التصنيفات والكتب والعقد التعليمية وبنك الأسئلة والمستخدمين والباقات والسجل المالي، وتوفر رفع الكتب ومعالجتها واختبار البحث الدلالي.

## المتطلبات والإعداد

- Node.js 24.1 أو أحدث، وفق شرط package.json.
- Next.js 16.3 أو أحدث (المشروع مضبوط على 16.5.3) وReact 19.3.
- مشروع Supabase مع تطبيق الملف الموحد [`supabase/setup.sql`](./supabase/setup.sql) من SQL Editor. يحتوي الجداول والسياسات وبيانات البداية وإعداد Storage.
- متغيرات `.env.example`؛ انسخها إلى `.env.local` واملأ القيم من إعدادات Supabase ومزود Gemini.
- صفحة `/curriculum-import` لاستيراد Markdown حسب الدولة والصف والفصل والكتاب، مع حفظ المقاطع كمسودات للمراجعة قبل إتاحتها لتطبيق Android.

يدعم التطبيق مفاتيح Supabase الجديدة `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` و`SUPABASE_SECRET_KEY` مع رجوع تلقائي للتوافق مع `NEXT_PUBLIC_SUPABASE_ANON_KEY` و`SUPABASE_SERVICE_ROLE_KEY`. استخدم عنوان المشروع في `NEXT_PUBLIC_SUPABASE_URL` ولا تضع مفاتيح النشر/الخدمة الحديثة في ملف يضاف إلى العميل.

## متغيرات Vercel المطلوبة

في إعدادات المشروع عبر Vercel > Settings > Environment Variables، أضف المتغيرات التالية للإنتاج والـ Preview والـ Development حسب الحاجة:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY`
- `GEMINI_API_KEY` عند استخدام OCR والتضمينات
- `UPSTASH_REDIS_REST_URL` و`UPSTASH_REDIS_REST_TOKEN` لتحديد معدل الطلبات
- `STRIPE_SECRET_KEY` عند تفعيل Checkout. `STRIPE_WEBHOOK_SECRET` اختياري أثناء إعداد Sandbox، لكنه مطلوب لتلقي ومعالجة أحداث Stripe وتحديث الاشتراك تلقائياً؛ أنشئ Webhook في Test mode ثم أضف signing secret الخاص به قبل اختبار دورة الدفع كاملة.
- `NEXT_PUBLIC_APP_URL` بصيغة `https://<project>.vercel.app`

لا يحتاج تطبيق الموبايل إلى `NEXT_PUBLIC_STUDENT_APP_URL`. بعد الدفع أو الإلغاء، تعرض صفحة العودة تعليمات للمستخدم لإغلاق المتصفح والعودة إلى التطبيق. إذا أُضيف لاحقاً رابط ويب أو deep link مدعوم، يمكن إعداد `NEXT_PUBLIC_STUDENT_APP_URL` اختيارياً.

بعد إضافة المتغيرات نفّذ Redeploy. يمكن فحص جاهزية بيئة الخادم بلا كشف أسرار عبر `/api/health`؛ حالة غياب توقيع webhook لا تمنع تشغيل الموقع، لكنها تعني أن أحداث الدفع لن تُعالج وأن تفعيل الاشتراك لن يتزامن تلقائياً.
- Upstash Redis REST مطلوب لتحديد معدل استدعاءات الرفع والمعالجة والبحث. تتوقف هذه العمليات برسالة واضحة إلى أن تتم تهيئته.

لتأسيس مشروع جديد، شغّل [`supabase/setup.sql`](./supabase/setup.sql) مرة واحدة. للمشاريع الموجودة التي شغّلت السكربتات القديمة، شغّل migration Markdown مرة واحدة من مجلد [`supabase/migrations`](./supabase/migrations). أضف أي تغييرات SQL مستقبلية كملفات migrations جديدة، ولا تعِد تشغيل ملف التأسيس على قاعدة الإنتاج.

أنشئ حساب المشرف في Supabase Auth أولاً، ثم رقِّ الحساب من SQL Editor:

```sql
UPDATE public.profiles
SET role = 'super_admin'
WHERE email = 'admin@yourdomain.com';
```

```powershell
npm install
npm run dev
```

## الوظائف الرئيسية

- مصادقة Supabase عبر كوكيز SSR والتحقق الخادمي من المستخدم الفعلي ودوره وحالة الحساب.
- إدارة الدول والصفوف والفصول والكتب والمحتوى؛ جميع الكتب والمقاطع الجديدة مسودات افتراضياً.
- استيراد الأسئلة من JSON/CSV مع فحص المخطط والحجم، وإضافة الأسئلة كمسودات.
- رفع PDF/DOCX/Markdown حتى 50MB إلى Storage الخاص، واستخراج النص (مع Gemini OCR للصفحات المصورة ضمن حدود الخدمة)، وتحليل عناوين Markdown وتقطيع المحتوى مع تداخل، ثم إنشاء Gemini embeddings بدقة 768 وحفظها على دفعات من 50.
- تسجيل حالة مهام المعالجة، وإعادة محاولة المهام المتعثرة باستخدام معرّفات عقد حتمية لتجنب تكرار المقاطع. تبقى المقاطع الجديدة مسودات ولا يتغير إصدار الكتاب حتى يراجع المحرر المحتوى وينشره.
- إدارة أدوار الحسابات وحالتها للمشرفين فقط، وإدارة حدود وأسعار الباقات، وقراءة الفواتير والمدفوعات.
- إنشاء جلسات Stripe Checkout للمستخدم المسجل باشتراك شهري/فصلي/سنوي، مع تحقق المصدر ومفتاح Idempotency وحدود الطلبات.
- اختبار `match_curriculum_embeddings` بقيود الدولة والصف والفصل، ومعالجة Webhook لفواتير Stripe `invoice.paid` بعد التحقق من التوقيع.

## متغيرات الخادم

`SUPABASE_SECRET_KEY` (أو اسم التوافق القديم `SUPABASE_SERVICE_ROLE_KEY`) و`GEMINI_API_KEY` وبيانات Stripe وUpstash لا تستخدم بادئة `NEXT_PUBLIC_` ولا تُرسل إلى المتصفح. يتطلب Checkout مفتاح `STRIPE_SECRET_KEY`، بينما يتطلب تفعيل الاشتراك وتسجيل الفواتير عبر Webhook كلاً من مفتاح Stripe وسر توقيع Webhook. واجهة `POST /api/billing/checkout` تتطلب جلسة مستخدم Supabase أو Bearer token، ومعها `Idempotency-Key` بصيغة UUID و`{ "planId": "plan_pro_monthly" }`. تُمرّر `user_id` و`plan_id` إلى Metadata الاشتراك لتسوية Webhook. لا يحتاج تطبيق الموبايل إلى رابط عودة ويب.

## التحقق

```powershell
npm run typecheck
npm run build
```

تحتاج الوظائف المتصلة بـ Supabase وGemini وStorage وStripe إلى أسرار وخدمات مهيأة؛ إعداد المشروع وحده لا ينشئ بنية Supabase أو سياسات التخزين تلقائياً.
