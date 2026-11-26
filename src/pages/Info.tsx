import { BadgeCheck, Building2, FileSearch, HandCoins, Home, KeyRound, Landmark, Languages, Receipt, Scale, TrendingUp } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LeadForm } from '../components/blocks';
import { Button, Card, LinkButton, Money, Notice, Page, PageHeader } from '../components/ui';
import { useApp, useTitle } from '../lib/app';
import { ServiceCta } from './ToolsBasic';

// ───────────── 5) services & prices ─────────────

export function Services() {
  const { t, bi, config } = useApp();
  useTitle(t('الخدمات والأسعار', 'שירותים ומחירים'));
  return (
    <Page>
      <PageHeader title={t('الخدمات والأسعار', 'שירותים ומחירים')} lead={t('النشر مجاني. الخدمات القانونية اختيارية، بسعر ثابت تعرفه مسبقاً.', 'הפרסום חינם. השירותים המשפטיים הם רשות, במחיר קבוע שידוע מראש.')} />

      <div className="mb-6 flex items-start gap-3 rounded-2xl bg-olive-800 p-4 text-sand-50 sm:items-center sm:p-5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-saffron-500 text-ink">
          <HandCoins className="size-6" />
        </span>
        <div>
          <p className="text-lg font-bold">{t('لا نتقاضى عمولة وساطة', 'איננו גובים דמי תיווך')}</p>
          <p className="text-sm text-olive-200">{t('لا من المؤجّر ولا من المستأجر، ولا نسبة من الصفقة. تدفع فقط مقابل خدمة طلبتها.', 'לא מהמשכיר ולא מהשוכר, וגם לא אחוז מהעסקה. משלמים רק על שירות שהזמנתם.')}</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {config.prices.map((item) => (
          <Card key={item.id} className="flex flex-col p-5">
            <h2 className="text-lg">{bi(item.name)}</h2>
            <p className="mt-2 text-3xl font-bold text-olive-900">
              {item.price === null ? <span className="text-xl">{t('تواصل معنا', 'צרו קשר')}</span> : item.price === 0 ? t('مجاناً', 'חינם') : <Money value={item.price} per={item.per === 'month' ? t('/ شهر', '/ חודש') : undefined} />}
            </p>
            <p className="mt-2 flex-1 text-sm text-sand-700">{bi(item.note)}</p>
            <div className="mt-4">
              {item.id === 'free_listing' ? (
                <LinkButton to="/add">{t('انشر الآن', 'פרסמו עכשיו')}</LinkButton>
              ) : item.id === 'tenant_passport' ? (
                <LinkButton to="/tools/tenant-passport" variant="olive">
                  {t('ابدأ الجواز', 'התחילו דרכון')}
                </LinkButton>
              ) : (
                <ServiceCta serviceId={item.id} source={`service:${item.id}`} label={item.price === null ? t('تواصل معنا', 'צרו קשר') : t('اطلب الخدمة', 'הזמנת השירות')} variant="olive" />
              )}
            </div>
          </Card>
        ))}
      </div>

      <p className="mt-6 text-xs text-sand-600">{t('الأسعار بالشيكل. الخدمات القانونية يقدّمها محامون مرخّصون؛ تفاصيل كل خدمة تُتَّفق كتابياً قبل الدفع.', 'המחירים בשקלים. השירותים המשפטיים ניתנים ע"י עורכי דין מורשים; פרטי כל שירות מסוכמים בכתב לפני התשלום.')}</p>
    </Page>
  );
}

// ───────────── 6) buying property in Turkey ─────────────

export function Turkey() {
  const { t } = useApp();
  useTitle(t('شراء عقار في تركيا', 'רכישת נכס בטורקיה'));

  const services: Array<{ icon: ReactNode; title: string; text: string }> = [
    { icon: <FileSearch className="size-5" />, title: t('فحص العقار', 'בדיקת הנכס'), text: t('سند الملكية (الطابو)، الرهون والديون، التراخيص، وهوية البائع.', 'רישום הבעלות (טאפו), שעבודים וחובות, היתרים, וזהות המוכר.') },
    { icon: <Languages className="size-5" />, title: t('العقد مشروحاً بالعربية', 'החוזה מוסבר בערבית'), text: t('نقرأ العقد التركي ونشرح لك كل بند قبل أن توقّع.', 'קוראים את החוזה הטורקי ומסבירים כל סעיף לפני החתימה.') },
    { icon: <Scale className="size-5" />, title: t('تقييم العقار', 'הערכת שווי'), text: t('ترتيب تقرير التقييم الإلزامي للأجانب ومراجعة نتيجته معك.', 'הסדרת דוח השמאות המחייב לזרים ומעבר על תוצאותיו יחד איתכם.') },
    { icon: <KeyRound className="size-5" />, title: t('نقل الطابو', 'העברת הטאפו'), text: t('مرافقة في دائرة الطابو حتى تسجيل العقار باسمك.', 'ליווי במשרד הטאפו עד לרישום הנכס על שמכם.') },
    { icon: <Home className="size-5" />, title: t('إدارة التأجير', 'ניהול השכרה'), text: t('إن أردت تأجير العقار: مستأجر، عقد، وتحصيل.', 'אם תרצו להשכיר: שוכר, חוזה וגבייה.') },
    { icon: <Receipt className="size-5" />, title: t('التقارير الضريبية في إسرائيل', 'דיווח מס בישראל'), text: t('ماذا يجب أن تبلّغ عنه سلطة الضرائب في إسرائيل كمالك عقار في الخارج.', 'מה צריך לדווח לרשות המסים בישראל כבעלי נכס בחו"ל.') },
    { icon: <TrendingUp className="size-5" />, title: t('إعادة البيع', 'מכירה חוזרת'), text: t('عندما تقرر البيع: فحص، عقد ونقل ملكية.', 'כשתחליטו למכור: בדיקה, חוזה והעברת בעלות.') },
  ];

  const costs: Array<[string, string]> = [
    [t('رسوم الطابو', 'אגרת טאפו'), t('4% من قيمة العقار. رسمياً 2% على المشتري و2% على البائع، لكن كثيراً ما يدفعها المشتري كاملة — اتفق على ذلك كتابياً.', '4% משווי הנכס. רשמית 2% על הקונה ועוד 2% על המוכר, אך לעיתים קרובות הקונה משלם הכול — סכמו זאת בכתב.')],
    [t('تقرير تقييم', 'דוח שמאות'), t('إلزامي للمشترين الأجانب، من مقيّم مرخّص.', 'חובה לקונים זרים, משמאי מורשה.')],
    [t('مترجم محلّف', 'מתורגמן מוסמך'), t('مطلوب في دائرة الطابو لمن لا يتحدث التركية.', 'נדרש במשרד הטאפו למי שאינו דובר טורקית.')],
    [t('مجموع تكاليف الإغلاق', 'סך עלויות הסגירה'), t('عادةً 4–7% من سعر العقار، حسب الصفقة.', 'בדרך כלל 4–7% ממחיר הנכס, בהתאם לעסקה.')],
  ];

  return (
    <>
      <section className="pattern-stars bg-olive-900 text-sand-50">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
          <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-sand-50/20 px-3 py-1 text-xs font-medium text-olive-200">
            <Landmark className="size-3.5 text-saffron-400" />
            {t('خدمة قانونية', 'שירות משפטי')}
          </p>
          <h1 className="max-w-3xl text-3xl sm:text-4xl">
            {t('شراء عقار في تركيا،', 'רכישת נכס בטורקיה,')} <span className="text-saffron-400">{t('مع محامٍ إسرائيلي يتحدث التركية', 'עם עורך דין ישראלי דובר טורקית')}</span>
          </h1>
          <p className="mt-3 max-w-2xl text-olive-200">{t('نفحص العقار، نشرح لك العقد بالعربية، ونرافقك حتى تسجيل الطابو — وتعرف كل التكاليف قبل أن تدفع.', 'בודקים את הנכס, מסבירים את החוזה בערבית, ומלווים עד לרישום בטאפו — וכל העלויות ידועות לפני שמשלמים.')}</p>
          <Button size="lg" className="mt-6" onClick={() => document.getElementById('turkey-form')?.scrollIntoView({ behavior: 'smooth' })}>
            {t('أخبرنا ماذا تبحث', 'ספרו לנו מה אתם מחפשים')}
          </Button>
        </div>
      </section>

      <Page>
        <h2 className="mb-4 text-2xl">{t('ماذا تشمل الخدمة', 'מה כולל השירות')}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((s) => (
            <Card key={s.title} className="flex gap-3.5 p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-olive-100 text-olive-800">{s.icon}</span>
              <div>
                <h3 className="text-[15px]">{s.title}</h3>
                <p className="mt-0.5 text-[13px] text-sand-700">{s.text}</p>
              </div>
            </Card>
          ))}
        </div>

        <h2 className="mb-1 mt-10 text-2xl">{t('كم تكلّف الصفقة فوق سعر العقار؟', 'כמה עולה העסקה מעבר למחיר הנכס?')}</h2>
        <p className="mb-4 max-w-2xl text-sand-700">{t('أرقام عامة للتخطيط. التكلفة الفعلية تُحسب لكل صفقة.', 'מספרים כלליים לתכנון. העלות בפועל מחושבת לכל עסקה.')}</p>
        <div className="divide-y divide-sand-200 rounded-2xl border border-sand-200 bg-white">
          {costs.map(([label, text]) => (
            <div key={label} className="grid gap-1 p-4 sm:grid-cols-[220px_1fr] sm:gap-4">
              <p className="font-semibold">{label}</p>
              <p className="text-sm text-sand-700">{text}</p>
            </div>
          ))}
        </div>

        <Notice tone="warn" className="mt-4" title={t('لا نعِد بأرباح', 'איננו מבטיחים תשואה')}>
          {t('لا نبيع عقارات ولا نضمن عائداً أو ارتفاعاً في القيمة. أسعار العقارات وسعر صرف الليرة قد يتحركان ضدك. دورنا أن تفهم ما تشتريه وأن تكون الصفقة سليمة قانونياً.', 'איננו מוכרים נכסים ואיננו מבטיחים תשואה או עליית ערך. מחירי הנדל"ן ושער הלירה עלולים לנוע נגדכם. התפקיד שלנו הוא שתבינו מה אתם קונים ושהעסקה תהיה תקינה משפטית.')}
        </Notice>

        <Card id="turkey-form" className="mt-10 grid scroll-mt-20 gap-6 p-5 sm:p-8 md:grid-cols-[0.8fr_1.2fr]">
          <div>
            <span className="mb-3 flex size-11 items-center justify-center rounded-xl bg-olive-100 text-olive-800">
              <Building2 className="size-6" />
            </span>
            <h2 className="text-2xl">{t('أخبرنا عن خطتك', 'ספרו לנו על התוכנית')}</h2>
            <p className="mt-2 text-sm text-sand-700">{t('الميزانية، المدينة والهدف — ونعود إليك بمحادثة أولى دون التزام.', 'תקציב, עיר ומטרה — ונחזור אליכם לשיחה ראשונה ללא התחייבות.')}</p>
          </div>
          <LeadForm source="turkey" variant="turkey" />
        </Card>
        <p className="mt-4 text-xs text-sand-600">{t('المعلومات في هذه الصفحة عامة وليست استشارة قانونية أو ضريبية أو استثمارية.', 'המידע בעמוד זה כללי ואינו ייעוץ משפטי, מיסויי או השקעתי.')}</p>
      </Page>
    </>
  );
}

// ───────────── legal placeholders ─────────────

function Legal({ title, sections }: { title: string; sections: Array<[string, string]> }) {
  const { t } = useApp();
  useTitle(title);
  return (
    <Page narrow>
      <PageHeader title={title} />
      <Notice tone="warn" className="mb-6" title={t('نص مؤقت', 'נוסח זמני')}>
        {t('هذه الصفحة نص مبدئي إلى أن يُعتمد النص القانوني النهائي قبل الإطلاق.', 'עמוד זה הוא נוסח ראשוני עד לאישור הנוסח המשפטי הסופי לפני ההשקה.')}
      </Notice>
      <div className="space-y-5">
        {sections.map(([heading, body]) => (
          <section key={heading}>
            <h2 className="text-lg">{heading}</h2>
            <p className="mt-1 text-sand-700">{body}</p>
          </section>
        ))}
      </div>
      <p className="mt-8 text-sm">
        <Link to="/" className="text-olive-700 underline">
          {t('العودة للرئيسية', 'חזרה לעמוד הראשי')}
        </Link>
      </p>
    </Page>
  );
}

export function Privacy() {
  const { t } = useApp();
  return (
    <Legal
      title={t('سياسة الخصوصية', 'מדיניות פרטיות')}
      sections={[
        [t('ما الذي نجمعه', 'מה אנחנו אוספים'), t('رقم الهاتف للتحقق، تفاصيل الإعلانات وصورها، بيانات نماذج التواصل، وبيانات جواز المستأجر التي تدخلها بنفسك.', 'מספר טלפון לאימות, פרטי המודעות ותמונותיהן, נתוני טופסי יצירת הקשר, ונתוני דרכון השוכר שאתם מזינים.')],
        [t('رقم الهوية والمستندات', 'מספר זהות ומסמכים'), t('نطلب آخر 4 أرقام من الهوية فقط. مستندات المستأجر تُحفظ في تخزين خاص، يراها فريق المراجعة فقط، ولا تُعرض للعموم.', 'אנו מבקשים רק את 4 הספרות האחרונות של תעודת הזהות. מסמכי השוכר נשמרים באחסון פרטי, נראים רק לצוות הבודק, ואינם מוצגים לציבור.')],
        [t('كيف نستخدم البيانات', 'איך אנחנו משתמשים בנתונים'), t('لنشر الإعلانات، للتواصل معك بخصوص طلبك، لمنع الاحتيال، ولتحسين تقديرات الإيجار. لا نبيع بياناتك.', 'לפרסום מודעות, ליצירת קשר בנוגע לפנייתכם, למניעת הונאות ולשיפור הערכות שכר הדירה. איננו מוכרים את הנתונים שלכם.')],
        [t('الذكاء الاصطناعي', 'בינה מלאכותית'), t('نص إعلانك وصوره قد يُرسلان إلى مزوّد ذكاء اصطناعي لصياغة الإعلان باللغتين.', 'טקסט המודעה ותמונותיה עשויים להישלח לספק בינה מלאכותית לצורך ניסוח המודעה בשתי השפות.')],
        [t('حقوقك', 'הזכויות שלכם'), t('يمكنك طلب الاطلاع على بياناتك، تصحيحها أو حذفها عبر التواصل معنا على واتساب.', 'ניתן לבקש לעיין בנתונים, לתקנם או למחוק אותם באמצעות פנייה אלינו בוואטסאפ.')],
      ]}
    />
  );
}

export function Terms() {
  const { t } = useApp();
  return (
    <Legal
      title={t('شروط الاستخدام', 'תנאי שימוש')}
      sections={[
        [t('الخدمة', 'השירות'), t('داري منصة إعلانات عقارية وأدوات معلوماتية. لسنا وسيطاً عقارياً ولا طرفاً في أي صفقة بين المستخدمين، ولا نتقاضى عمولة وساطة.', 'דארי היא פלטפורמת מודעות נדל"ן וכלי מידע. איננו מתווכים ואיננו צד לעסקה בין משתמשים, ואיננו גובים דמי תיווך.')],
        [t('الإعلانات', 'מודעות'), t('الناشر مسؤول عن صحة إعلانه وعن حقه في عرض العقار. كل إعلان يخضع للمراجعة، ويحق لنا رفضه أو إزالته.', 'המפרסם אחראי לנכונות המודעה ולזכותו להציע את הנכס. כל מודעה כפופה לבדיקה, ואנו רשאים לדחות או להסיר אותה.')],
        [t('منع التمييز', 'איסור אפליה'), t('لا ننشر إعلانات تستثني أو تفضّل أشخاصاً بسبب القومية، الأصل، الدين أو درجة التديّن. عبارات كهذه تُحذف ويُراجَع الإعلان.', 'איננו מפרסמים מודעות שמדירות או מעדיפות אנשים בשל לאום, מוצא, דת או מידת דתיות. ניסוחים כאלה מוסרים והמודעה נבדקת.')],
        [t('الأدوات والتقديرات', 'כלים והערכות'), t('الحاسبات، تقدير الإيجار وفاحص العقود تقدّم معلومات عامة فقط، وليست استشارة قانونية أو ضريبية أو مالية.', 'המחשבונים, הערכת שכר הדירה ובודק החוזים מספקים מידע כללי בלבד, ואינם ייעוץ משפטי, מיסויי או פיננסי.')],
        [t('شارة «موثّق من محامٍ»', 'התג «מאומת ע"י עו"ד»'), t('الشارة تعني أن محامياً راجع المستندات التي قُدّمت له. ليست ضماناً لحالة العقار ولا بديلاً عن فحصك.', 'התג מעיד שעורך דין בדק את המסמכים שהוצגו לו. הוא אינו ערובה למצב הנכס ואינו תחליף לבדיקה שלכם.')],
      ]}
    />
  );
}

export function NotFound() {
  const { t } = useApp();
  return (
    <Page narrow className="py-20 text-center">
      <BadgeCheck className="mx-auto mb-3 size-10 text-olive-300" />
      <h1 className="text-2xl">{t('الصفحة غير موجودة', 'העמוד לא נמצא')}</h1>
      <LinkButton to="/" variant="olive" className="mt-5">
        {t('العودة للرئيسية', 'חזרה לעמוד הראשי')}
      </LinkButton>
    </Page>
  );
}
