import type { GuideContent } from '@/lib/guide/guideTypes';

export const GUIDE_AR: GuideContent = {
  code: 'ar',
  dir: 'rtl',
  guideName: 'دليل المسافر إلى Compact (Hitchhiker’s Guide to Compact)',
  tagline: 'دليل عمل ميداني سريع ومحلي أولاً لاستخدام Terminus 1 على أجهزة Mac والهاتف.',
  epigraph: 'لا داعي للذعر (DON’T PANIC)',
  labels: {
    backToChat: 'العودة إلى المحادثة',
    languageLabel: 'اللغة',
    searchPlaceholder: 'ابحث في التعليمات أو الموصلات أو الأوامر…',
    allChapters: 'جميع الأقسام',
    saveToWorkspace: 'حفظ في Workspace',
    savedToWorkspace: 'تم الحفظ في Workspace',
    tryPrompt: 'جرّب الأمر',
    autoBadge: 'تشغيل تلقائي',
    confirmBadge: 'بوابة التأكيد',
    capabilityCol: 'الإجراء / الخدمة',
    gateCol: 'وضع الأمان',
    behaviorCol: 'ما الذي يحدث',
    noMatches: 'لا توجد أقسام مطابقة لبحثك. جرّب مسح التصفية أو تغيير الفصل.',
    loadingLocale: 'جارٍ تحميل لغة الدليل…',
    footerNote: 'مُضمّن محلياً للعمل دون اتصال بالإنترنت بنسبة 100% على Mac وAndroid.',
  },
  chapters: [
    {
      id: 'overview',
      navLabel: '1. الفلسفة والبنية',
      title: '1. مرحباً بك في Compact — شريك عملك في جيبك',
      summary:
        'يشغّل Compact نموذج Terminus 1 (بحجم 1.57B مُكمّم) مباشرة على جهازك لتعمل المسودات الخاصة والحسابات وملفات PDF ومساحة العمل بدون الاعتماد على السحابة، مع اتصال مباشر بتطبيقات Google Workspace متى شئت.',
      callout:
        'لماذا يبقى سريعاً على الهاتف: يثبّت Compact 4–5 مخططات أدوات فقط في بادئة KV ثابتة (~98% إعادة استخدام للذاكرة المؤقتة)، ويضغط بيانات Google JSON بأكثر من 90% خارج نافذة النموذج.',
      sections: [
        {
          heading: 'الذكاء المحلي أولاً',
          body: 'يبدأ كل شيء من مربع الكتابة مع اختيار Terminus 1 افتراضياً:',
          bullets: [
            'الوضع الفوري (افتراضي): يكون زر Thinking مغلقاً (`reasoning_effort: none`) لتحقيق أقصى سرعة في استدعاء الأدوات والردود.',
            'وضع Thinking: فعّل زر Thinking قبل التحليلات المعقدة أو تتبع الأخطاء لمشاهدة سلسلة التفكير.',
            'حسابات دقيقة (<1 ms): تمر الضرائب والفوائد والنسب المئوية وتحويل الوحدات عبر الحاسبة المحلية الحتمية بدلاً من التخمين.',
          ],
        },
        {
          heading: 'ناقل القدرات ذو البادئة المقسمة',
          bullets: [
            'خمس أدوات موحدة تغطي كامل التطبيق: `workspace` و`calculate` و`web_lookup` و`connector` و`search_docs` لملفات PDF.',
            'يتم أرشفة رسائل البريد الكبيرة تلقائياً في Workspace (`emails/*.md`) للحفاظ على نافذة 4,096 توكن خفيفة.',
          ],
        },
      ],
    },
    {
      id: 'quickstart',
      navLabel: '2. البدء السريع',
      title: '2. أول 60 ثانية على Mac والهاتف',
      summary: 'أرسل سؤالك مباشرة، أرفق مستنداتك، أو اختر أحد قوالب Cowork Playbooks أسفل مربع الإدخال.',
      sections: [
        {
          heading: 'أدوات المحرر والمرفقات',
          bullets: [
            'اضغط `+` لإرفاق ملفات PDF (تُفهرس محلياً لأداة `search_docs`) أو الصور أو الملفات النصية والبرمجية.',
            'على الشاشة الرئيسية الفارغة، استخدم القوالب الجاهزة (`Check Bookings`، `Email → Calendar`، `Expense CSV & GST`، `Drive / URL Brief`).',
            'فعّل Settings → Developer Mode لعرض زمن التوكن الأول `TTFT` وسرعة `tok/s` وتفاصيل الطلبات.',
          ],
        },
        {
          heading: 'أزرار الشريط العلوي',
          bullets: [
            'Workspace: يفتح اللوحة الجانبية على Mac أو صفحة ملء الشاشة على الهاتف لملفات `.md` و`.csv` و`.html`.',
            'Connect: يعرض نقطة خضراء وعدد اتصالات Google Workspace المفعّلة.',
            'قائمة Terminus 1: للتبديل بين النماذج المحلية المكتشفة.',
          ],
        },
      ],
    },
    {
      id: 'connections',
      navLabel: '3. ربط Google',
      title: '3. ربط التطبيقات الحية (بدون خادم وسيط)',
      summary:
        'اطلب من Terminus 1 فحص المواعيد والأوقات المتاحة، البحث في Gmail، أو تعديل الأحداث مباشرة من جهازك.',
      callout: 'بدون أي خوادم وسيطة: تبقى رموز OAuth محصورة في التخزين المحلي على جهازك.',
      sections: [
        {
          heading: 'Google Workspace (التقويم، Gmail، المهام، Drive، جهات الاتصال)',
          bullets: [
            'افتح Connect من الشريط العلوي (أو Workspace → Connections).',
            'على Mac / الويب: أدخل Google Web OAuth Client ID ثم اضغط Sign in للموافقة عبر Google Identity Services.',
            'على Android / للاختبار: افتح "Paste access token instead"، الصق رمز Bearer (`ya29.…`) واضغط Connect Token.',
            'ستظهر شارة Connected الخضراء مع بريدك الإلكتروني؛ ويمكنك قطع الاتصال بنقرة واحدة في أي وقت.',
          ],
        },
      ],
    },
    {
      id: 'safety',
      navLabel: '4. بوابة الأمان والتأكيد',
      title: '4. القراءة التلقائية مقابل التأكيد البشري',
      summary:
        'عمليات القراءة تجري تلقائياً خلال أجزاء من الثانية؛ أما أي إجراء يعدّل البيانات أو ينشئ مسودات أو يدفع مالاً أو يفتح تطبيقاً خارجياً فيتوقف على بطاقة موافقة حتى تضغط Confirm.',
      safetyRows: [
        {
          capability: 'قائمة التقويم والأوقات المتاحة',
          mode: 'auto',
          detail: 'يقرأ المواعيد القادمة أو الفترات الفارغة ويعرض الحقول الأساسية فقط.',
        },
        {
          capability: 'إنشاء / تعديل / حذف حدث Calendar',
          mode: 'confirm',
          detail: 'يعرض العنوان والوقت والمكان ومعرّف الحدث على بطاقة تأكيد قبل إرسال أي تعديل.',
        },
        {
          capability: 'بحث Gmail وقراءة رسائل MIME',
          mode: 'auto',
          detail: 'يفك ترميز Base64URL ويزيل الردود المقتبسة المكررة ويحفظ الرسائل الطويلة في Workspace.',
        },
        {
          capability: 'مسودة Gmail / WhatsApp / Maps / UPI',
          mode: 'confirm',
          detail: 'يعرض المستلم أو الموضوع أو المبلغ أو النص وينتظر موافقتك الصريحة.',
        },
        {
          capability: 'تصدير Drive Docs/Sheets وعرض Tasks',
          mode: 'auto',
          detail: 'يحوّل المستندات إلى Markdown والجداول إلى CSV مباشرة داخل Workspace.',
        },
        {
          capability: 'الحاسبة والطقس والمؤقت',
          mode: 'auto',
          detail: 'ينفّذ الحسابات الدقيقة وتوقعات Open-Meteo والمؤقت واستعلامات القراءة فوراً.',
        },
      ],
      sections: [
        {
          heading: 'تخصيص قواعد التأكيد',
          body: 'من خلال Settings → Developer Mode → Tools أو خيارات Google Tasks داخل Connections يمكنك ضبط مستوى التأكيد لكل أداة.',
        },
      ],
    },
    {
      id: 'workspace',
      navLabel: '5. مساحة العمل والملفات',
      title: '5. مساحة Cowork — الجداول وقوائم المهام والواجهات',
      summary: 'حوّل المحادثات إلى ملفات حية قابلة للمعاينة والتعديل والتثبيت والتصدير.',
      sections: [
        {
          heading: 'معاينات ذكية (Preview / Raw / Edit)',
          bullets: [
            'جداول `.csv`: عرض مرقّم مع حساب تلقائي لمجموع الأعمدة الرقمية (`Sum`).',
            'خطط العمل `.md`: مربعات الاختيار `- [ ]` تفاعلية؛ انقر عليها في Preview لتحديث الملف فوراً.',
            'أدوات مرئية `.html`: تشغيل لوحات مصغّرة تفاعلية داخل iframe معزول وآمن.',
          ],
        },
        {
          heading: 'المزامنة والتثبيت والتصدير',
          bullets: [
            'Pin to Chat: يثبّت الملف كمرجع مستمر في كل الردود القادمة ضمن ميزانية التوكن المحددة.',
            'Link Mac Folder: على متصفحات Chromium للحاسوب، اربط مجلداً محلياً للقراءة والكتابة المباشرة.',
            'استيراد وتصدير: يدعم `.md` و`.csv` و`.txt` و`.json` و`.html` مع مشاركة أصلية على الهاتف.',
          ],
        },
      ],
    },
    {
      id: 'prompts',
      navLabel: '6. وصفات الأوامر الجاهزة',
      title: '6. أوامر مجربة (اضغط للتشغيل)',
      summary: 'اضغط "جرّب الأمر" في أي بطاقة لتحميله فوراً داخل صندوق الكتابة.',
      recipes: [
        {
          title: 'فحص المواعيد والأوقات الفارغة',
          tag: 'قراءة التقويم',
          prompt: 'تحقق من حجوزاتي في Google Calendar والأوقات الفارغة غداً لمدة ساعة ولخّصها بوضوح.',
          explanation: 'يدمج `calendar.list` و`calendar.free_slots` في عرض موجز مضغوط.',
        },
        {
          title: 'تغيير موعد بأمان بعد الموافقة',
          tag: 'بوابة التأكيد',
          prompt: 'أعد جدولة اجتماع Team Sync غداً إلى الساعة 4:00 مساءً.',
          explanation: 'يحدد معرّف الحدث ويتوقف عند بطاقة التأكيد قبل إرسال PATCH.',
        },
        {
          title: 'مزامنة البريد ← التقويم',
          tag: 'متعدد الخطوات',
          prompt: 'ابحث في Gmail عن حجز طيران أو فندق وجهّز حدثاً في Google Calendar مع رقم الحجز.',
          explanation: 'يستخرج النص المنظف من البريد ويجهّز بطاقة `calendar.create`.',
        },
        {
          title: 'جدول المصروفات + ضريبة 18%',
          tag: 'حساب + CSV',
          prompt: 'احسب 18% ضريبة على Hotel 3200 وCab 850 وDinner 1300 واحفظ النتيجة في expenses.csv داخل workspace.',
          explanation: 'يستخدم الحاسبة الدقيقة وينشئ جدول CSV مع صف Sum التلقائي.',
        },
        {
          title: 'الملاحظات المثبتة ← قائمة مهام',
          tag: 'Workspace + تثبيت',
          prompt: 'حوّل ملفاتي المثبتة إلى قائمة مهام `- [ ]` واحفظها باسم brief.md في workspace.',
          explanation: 'ينشئ قائمة Markdown تفاعلية قابلة للتحديد.',
        },
      ],
      sections: [
        {
          heading: 'نصيحة لنماذج 1.57B',
          body: 'اذكر الأسماء والتواريخ وأسماء الملفات بوضوح (`expenses.csv`، `brief.md`)، وافتح محادثة جديدة `+ New Thread` عند الانتقال لموضوع مختلف للحفاظ على سرعة الذاكرة المؤقتة.',
        },
      ],
    },
    {
      id: 'fieldguide',
      navLabel: '7. العمل دون اتصال وحل المشكلات',
      title: '7. مصفوفة عدم الاتصال ودليل الإصلاح السريع',
      summary: 'تعرّف على المزايا المحلية الكاملة وكيفية حل مشكلات المنافذ أو انتهاء الرموز.',
      sections: [
        {
          heading: 'دون اتصال مقابل الاتصال بالشبكة',
          bullets: [
            '100% دون اتصال: محادثات وتفكير Terminus 1، ملفات Workspace، التثبيت Pin to Chat، الحاسبة، البحث المحلي في PDF (`search_docs`)، المؤقت، و`tasks.md` المحلي.',
            'يتطلب اتصالاً: Google Calendar وGmail وTasks وDrive وContacts، طقس Open-Meteo، والبحث عبر `web_lookup`.',
          ],
        },
        {
          heading: 'حلول سريعة',
          bullets: [
            'المنفذ المحلي (`11434` مقابل `11435`): إذا كان Ollama على `11434` بلا نماذج، يتحول Compact تلقائياً إلى `127.0.0.1:11435`. تحقق عبر Settings → Refresh Models.',
            'انتهاء صلاحية رمز Google: تنتهي رموز المتصفح عادةً خلال ~60 دقيقة؛ أعد التفويض من Connect في الشريط العلوي.',
            'بطء بعد محادثات طويلة: أنشئ `+ New Thread` وثبّت ملفاً أو ملفين فقط في Workspace.',
          ],
        },
      ],
    },
  ],
};
