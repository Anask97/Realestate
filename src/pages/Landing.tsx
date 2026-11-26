import { BadgeCheck, BellRing, Calculator, Camera, ChevronDown, FileCheck2, HandCoins, IdCard, Languages, Plane, Scale, Search, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LeadForm } from '../components/blocks';
import { WhatsAppIcon } from '../components/Layout';
import { AButton, Card, LinkButton, Money } from '../components/ui';
import { useApp, useTitle, waLink } from '../lib/app';

export function useTools() {
  const { t } = useApp();
  return [
    { to: '/tools/rent-estimate', icon: Scale, title: t('كم الإيجار العادل؟', 'מה שכר הדירה ההוגן?'), text: t('تقدير لنطاق الإيجار حسب البلد، الغرف والمواصفات.', 'הערכת טווח שכר דירה לפי יישוב, חדרים ומאפיינים.') },
    { to: '/tools/landlord-return', icon: Calculator, title: t('حاسبة عائد المؤجّر', 'מחשבון תשואה למשכיר'), text: t('العائد الإجمالي والصافي والتدفق الشهري بعد المصاريف.', 'תשואה ברוטו ונטו ותזרים חודשי אחרי הוצאות.') },
    { to: '/tools/contract-check', icon: FileCheck2, title: t('فحص عقد الإيجار', 'בדיקת חוזה שכירות'), text: t('هل الضمانات والبنود ضمن قواعد «الإيجار المنصف»؟', 'האם הערבויות והסעיפים עומדים בכללי «שכירות הוגנת»?') },
    { to: '/tools/tenant-passport', icon: IdCard, title: t('جواز المستأجر', 'דרכון שוכר'), text: t('ملف موثّق تشاركه مع المؤجّر برابط واحد.', 'פרופיל מאומת שמשתפים עם המשכיר בקישור אחד.') },
    { to: '/tools/reminders', icon: BellRing, title: t('تذكير بدفع الإيجار', 'תזכורות לתשלום שכירות'), text: t('تذكير شهري للمستأجر، سجل دفعات وإيصال PDF.', 'תזכורת חודשית לשוכר, יומן תשלומים וקבלה ב-PDF.') },
  ];
}

function Section({ id, title, lead, children, className = '' }: { id?: string; title: ReactNode; lead?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={`mx-auto max-w-6xl scroll-mt-20 px-4 py-10 sm:py-14 ${className}`}>
      <h2 className="text-2xl sm:text-[28px]">{title}</h2>
      {lead && <p className="mt-2 max-w-2xl text-sand-700">{lead}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

/** A miniature of the real product flow — a WhatsApp note going in, a bilingual ad coming out. */
function HeroDemo() {
  const { t } = useApp();
  return (
    <div className="mx-auto w-full max-w-[340px] rounded-[2rem] border border-sand-50/15 bg-olive-950 p-2.5 shadow-2xl shadow-black/30" aria-hidden>
      <div className="overflow-hidden rounded-[1.5rem] bg-chat">
        <div className="flex items-center gap-2.5 bg-wa-dark px-3.5 py-2.5 text-white">
          <span className="flex size-8 items-center justify-center rounded-full bg-white/15 text-sm font-bold">د</span>
          <div className="leading-tight">
            <p className="text-sm font-semibold">{t('داري', 'דארי')}</p>
            <p className="text-[11px] text-white/75">{t('يكتب الآن…', 'מקליד/ה…')}</p>
          </div>
        </div>
        <div className="space-y-2 p-3 text-[13px] leading-relaxed text-ink">
          <div className="ms-auto w-fit max-w-[85%] rounded-xl rounded-ee-sm bg-bubble p-1.5 shadow-sm">
            <div className="grid grid-cols-3 gap-1">
              {['bg-olive-300', 'bg-sand-300', 'bg-olive-200'].map((c, i) => (
                <div key={i} className={`flex h-14 w-full items-center justify-center rounded-lg ${c}`}>
                  <Camera className="size-4 text-olive-700/60" />
                </div>
              ))}
            </div>
            <p className="px-1.5 pt-1.5" lang="ar">
              شقة 3 غرف بحيفا، طابق ثاني، فيها ممد وموقف. الإيجار 3200.
            </p>
          </div>
          <div className="w-fit max-w-[92%] rounded-xl rounded-es-sm bg-white p-2.5 shadow-sm">
            <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-olive-700">
              <Sparkles className="size-3" />
              {t('الإعلان جاهز بلغتين', 'המודעה מוכנה בשתי שפות')}
            </p>
            <div className="rounded-lg border border-sand-200 bg-sand-50 p-2.5">
              <p className="font-semibold" lang="ar">
                شقة 3 غرف للإيجار في حيفا
              </p>
              <p className="text-sand-700" lang="he">
                דירת 3 חדרים להשכרה בחיפה
              </p>
              <div className="mt-1.5 flex items-center justify-between">
                <Money value={3200} className="font-bold text-olive-900" />
                <span className="flex items-center gap-1 rounded-full bg-olive-800 px-2 py-0.5 text-[10px] font-semibold text-sand-50">
                  <BadgeCheck className="size-3" />
                  {t('موثّق من محامٍ', 'מאומת ע"י עו"ד')}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  const { t, bi, config } = useApp();
  const tools = useTools();
  useTitle('');
  const publishLink = waLink(config.whatsappNumber, t('مرحباً داري، أريد نشر بيتي مجاناً. سأرسل الصور والتفاصيل.', 'שלום דארי, אני רוצה לפרסם את הדירה בחינם. אשלח תמונות ופרטים.'));

  const steps = [
    { icon: Camera, title: t('أرسل الصور والتفاصيل', 'שלחו תמונות ופרטים'), text: t('صور البيت ورسالة قصيرة على واتساب — بكلماتك وبلهجتك.', 'תמונות של הדירה והודעה קצרה בוואטסאפ — במילים שלכם.') },
    { icon: Languages, title: t('الذكاء الاصطناعي يكتب الإعلان', 'הבינה המלאכותית כותבת את המודעה'), text: t('عنوان ووصف بالعربية والعبرية وكل التفاصيل مرتّبة. أنت تراجع وتؤكّد.', 'כותרת ותיאור בערבית ובעברית, וכל הפרטים מסודרים. אתם בודקים ומאשרים.') },
    { icon: BadgeCheck, title: t('شارة توثيق من محامٍ (اختياري)', 'תג אימות מעורך דין (לא חובה)'), text: t('محامٍ يفحص المستندات، وإعلانك يحصل على شارة تزيد الثقة.', 'עורך דין בודק את המסמכים, והמודעה מקבלת תג שמגביר אמון.') },
  ];

  const faq = [
    {
      q: t('هل النشر مجاني فعلاً؟', 'הפרסום באמת בחינם?'),
      a: t('نعم. نشر الإعلان مجاني، ولا نتقاضى عمولة وساطة من المؤجّر ولا من المستأجر. الخدمات المدفوعة اختيارية وأسعارها ثابتة ومعلنة.', 'כן. פרסום המודעה חינם, ואיננו גובים דמי תיווך מהמשכיר או מהשוכר. השירותים בתשלום הם רשות, ומחיריהם קבועים וגלויים.'),
    },
    {
      q: t('ما معنى «موثّق من محامٍ»؟', 'מה פירוש «מאומת ע"י עו"ד»?'),
      a: t('محامٍ يراجع مستندات الملكية وهوية صاحب الإعلان. الشارة تعني أن الفحص تمّ — وهي ليست ضماناً لحالة العقار ولا بديلاً عن فحصك الشخصي.', 'עורך דין בודק את מסמכי הבעלות ואת זהות המפרסם. התג מעיד שהבדיקה בוצעה — הוא אינו ערובה למצב הנכס ואינו תחליף לבדיקה שלכם.'),
    },
    {
      q: t('كيف يُكتب الإعلان بالعبرية إن كنت أكتب بالعربية؟', 'איך נכתבת המודעה בערבית אם אני כותב בעברית?'),
      a: t('تكتب التفاصيل بلغتك، والذكاء الاصطناعي يصوغ عنواناً ووصفاً باللغتين ويستخرج السعر والغرف والمساحة. قبل النشر تراجع كل حقل وتعدّله.', 'כותבים את הפרטים בשפה שלכם, והבינה המלאכותית מנסחת כותרת ותיאור בשתי השפות ומחלצת מחיר, חדרים וגודל. לפני הפרסום בודקים ומתקנים כל שדה.'),
    },
    {
      q: t('كيف تحمونني من الإعلانات المزيفة؟', 'איך אתם מגנים עליי ממודעות מזויפות?'),
      a: t('كل ناشر يتحقق من رقم هاتفه، نكشف الصور المنسوخة من إعلانات أخرى، ننبّه فريقنا عند سعر أقل بكثير من المعقول، وكل إعلان يُراجَع قبل ظهوره. وفي كل إعلان زر «بلّغ».', 'כל מפרסם מאמת את מספר הטלפון, אנחנו מזהים תמונות שהועתקו ממודעות אחרות, הצוות מקבל התראה על מחיר נמוך באופן חריג, וכל מודעה נבדקת לפני שהיא עולה. בכל מודעה יש כפתור «דיווח».'),
    },
    {
      q: t('هل تقدير الإيجار دقيق؟', 'האם הערכת שכר הדירה מדויקת?'),
      a: t('هو تقدير وليس تخميناً رسمياً: يعتمد على متوسطات إيجار معلنة لكل بلد وعلى إعلانات مشابهة، ويُعرض كنطاق. حيث لا تتوفر بيانات كافية نقول ذلك بوضوح.', 'זו הערכה ולא שמאות: היא מבוססת על ממוצעי שכירות מפורסמים לכל יישוב ועל מודעות דומות, ומוצגת כטווח. כשאין מספיק נתונים — נאמר זאת במפורש.'),
    },
    {
      q: t('في أي بلدات تعملون؟', 'באילו יישובים אתם פועלים?'),
      a: t('نبدأ بحيفا والجليل: البلدات العربية والمدن المختلطة. إن كان بلدك غير موجود، اترك تفاصيلك في النموذج وسنخبرك عند الوصول إليه.', 'מתחילים בחיפה ובגליל: יישובים ערביים וערים מעורבות. אם היישוב שלכם לא מופיע, השאירו פרטים בטופס ונעדכן כשנגיע אליו.'),
    },
  ];

  return (
    <>
      {/* Hero */}
      <section className="pattern-stars bg-olive-900 text-sand-50">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-10 sm:py-16 md:grid-cols-[1.15fr_0.85fr]">
          <div>
            <p className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-sand-50/20 px-3 py-1 text-xs font-medium text-olive-200">
              <HandCoins className="size-3.5 text-saffron-400" />
              {t('بدون عمولة وساطة', 'ללא דמי תיווך')}
            </p>
            <h1 className="text-[32px] leading-[1.3] sm:text-5xl sm:leading-[1.25]">
              {t('بيوت موثّقة بالعربية،', 'בתים מאומתים בערבית,')}
              <br />
              <span className="text-saffron-400">{t('ومحامٍ وراء كل صفقة', 'ועורך דין מאחורי כל עסקה')}</span>
            </h1>
            <p className="mt-4 max-w-xl text-[15px] text-olive-200 sm:text-lg">
              {t('للإيجار والبيع في البلدات العربية والمدن المختلطة. أرسل صور بيتك على واتساب، ونحن نكتب الإعلان بالعربية والعبرية.', 'להשכרה ולמכירה ביישובים הערביים ובערים המעורבות. שלחו תמונות בוואטסאפ, ואנחנו כותבים את המודעה בערבית ובעברית.')}
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <AButton href={publishLink} target="_blank" rel="noopener noreferrer" size="lg">
                <WhatsAppIcon className="size-5" />
                {t('انشر بيتك مجاناً عبر واتساب', 'פרסמו את הדירה בחינם בוואטסאפ')}
              </AButton>
              <LinkButton to="/listings" size="lg" variant="outline" className="!border-sand-50/30 !bg-transparent !text-sand-50 hover:!bg-sand-50/10">
                <Search className="size-5" />
                {t('ابحث عن بيت', 'חפשו דירה')}
              </LinkButton>
            </div>
            <p className="mt-3 text-[13px] text-olive-300">
              {t('تفضّل الموقع؟', 'מעדיפים דרך האתר?')}{' '}
              <Link to="/add" className="font-semibold text-sand-50 underline underline-offset-4">
                {t('أضف الإعلان من هنا', 'הוסיפו מודעה מכאן')}
              </Link>
            </p>
          </div>
          <HeroDemo />
        </div>
      </section>

      {/* How it works */}
      <Section id="how" title={t('كيف يعمل؟', 'איך זה עובד?')} lead={t('ثلاث خطوات، من هاتفك، في دقائق.', 'שלושה צעדים, מהטלפון, בכמה דקות.')}>
        <ol className="grid gap-4 md:grid-cols-3">
          {steps.map((step, i) => (
            <li key={i}>
              <Card className="h-full p-5">
                <div className="mb-3 flex items-center gap-3">
                  <span className="flex size-9 items-center justify-center rounded-full bg-olive-800 text-sm font-bold text-sand-50 tnum">{i + 1}</span>
                  <step.icon className="size-5 text-olive-600" />
                </div>
                <h3 className="text-base">{step.title}</h3>
                <p className="mt-1 text-sm text-sand-700">{step.text}</p>
              </Card>
            </li>
          ))}
        </ol>
      </Section>

      {/* Tools */}
      <div className="border-y border-sand-200 bg-sand-100">
        <Section id="tools" title={t('أدوات مجانية قبل أن توقّع', 'כלים חינמיים לפני שחותמים')} lead={t('للمؤجّر وللمستأجر — بالعربية والعبرية.', 'למשכיר ולשוכר — בערבית ובעברית.')}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tools.map((tool) => (
              <Link key={tool.to} to={tool.to} className="group flex gap-3.5 rounded-2xl border border-sand-200 bg-white p-4 transition-colors hover:border-olive-500">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-olive-100 text-olive-800 transition-colors group-hover:bg-olive-800 group-hover:text-sand-50">
                  <tool.icon className="size-5" />
                </span>
                <div>
                  <h3 className="text-[15px]">{tool.title}</h3>
                  <p className="mt-0.5 text-[13px] text-sand-700">{tool.text}</p>
                </div>
              </Link>
            ))}
          </div>
        </Section>
      </div>

      {/* Services & prices */}
      <Section id="services" title={t('الخدمات والأسعار', 'שירותים ומחירים')} lead={t('أسعار ثابتة ومعلنة. لا نتقاضى عمولة وساطة.', 'מחירים קבועים וגלויים. איננו גובים דמי תיווך.')}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {config.prices.map((item) => (
            <Card key={item.id} className="flex items-center justify-between gap-3 p-4">
              <h3 className="text-[15px]">{bi(item.name)}</h3>
              <p className="shrink-0 text-lg font-bold text-olive-900">
                {item.price === null ? <span className="text-sm">{t('تواصل معنا', 'צרו קשר')}</span> : item.price === 0 ? t('مجاناً', 'חינם') : <Money value={item.price} per={item.per === 'month' ? t('/ شهر', '/ חודש') : undefined} />}
              </p>
            </Card>
          ))}
        </div>
        <LinkButton to="/services" variant="ghost" className="mt-4">
          {t('كل التفاصيل', 'לכל הפרטים')} ←
        </LinkButton>
      </Section>

      {/* Turkey teaser */}
      <section className="mx-auto max-w-6xl px-4">
        <div className="pattern-stars flex flex-col gap-5 rounded-3xl bg-olive-800 p-6 text-sand-50 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="max-w-xl">
            <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-saffron-400">
              <Plane className="size-4" />
              {t('شراء عقار في تركيا؟', 'קונים נכס בטורקיה?')}
            </p>
            <h2 className="text-xl sm:text-2xl">{t('محامٍ إسرائيلي يتحدث التركية، يرافقك من الفحص حتى الطابو', 'עורך דין ישראלי דובר טורקית, מלווה אתכם מהבדיקה ועד הטאפו')}</h2>
            <p className="mt-2 text-sm text-olive-200">{t('فحص العقار، شرح العقد بالعربية، وكل التكاليف بوضوح قبل أن تدفع.', 'בדיקת הנכס, הסבר החוזה בערבית, וכל העלויות בשקיפות לפני שמשלמים.')}</p>
          </div>
          <LinkButton to="/turkey" size="lg" className="shrink-0">
            {t('اعرف التفاصيل', 'לפרטים')}
          </LinkButton>
        </div>
      </section>

      {/* FAQ */}
      <Section id="faq" title={t('أسئلة شائعة', 'שאלות נפוצות')}>
        <div className="divide-y divide-sand-200 rounded-2xl border border-sand-200 bg-white">
          {faq.map((item, i) => (
            <details key={i} className="group px-4 sm:px-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
                {item.q}
                <ChevronDown className="size-4 shrink-0 text-sand-500 transition-transform group-open:rotate-180" />
              </summary>
              <p className="pb-4 text-sm text-sand-700">{item.a}</p>
            </details>
          ))}
        </div>
      </Section>

      {/* Lead form */}
      <section id="contact" className="mx-auto max-w-6xl scroll-mt-20 px-4 pb-6">
        <Card className="grid gap-6 p-5 sm:p-8 md:grid-cols-[0.8fr_1.2fr]">
          <div>
            <h2 className="text-2xl">{t('اترك تفاصيلك ونتواصل معك', 'השאירו פרטים ונחזור אליכם')}</h2>
            <p className="mt-2 text-sm text-sand-700">{t('مؤجّر، مستأجر، مشترٍ، وسيط أو مقاول — أخبرنا ماذا تحتاج، ونعود إليك على واتساب.', 'משכיר, שוכר, קונה, מתווך או יזם — ספרו לנו מה אתם צריכים, ונחזור אליכם בוואטסאפ.')}</p>
          </div>
          <LeadForm source="landing" />
        </Card>
      </section>
    </>
  );
}
