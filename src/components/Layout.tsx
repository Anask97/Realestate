import { Home, Menu, PlusCircle, Search, Wrench, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useApp, waLink } from '../lib/app';
import { formatPhone } from '../../shared/phone';
import { cx, LinkButton } from './ui';

export function Logo({ light }: { light?: boolean }) {
  const { config, lang } = useApp();
  return (
    <Link to="/" className="flex items-center gap-2" aria-label={config.brand[lang]}>
      <svg viewBox="0 0 64 64" className="size-9" aria-hidden>
        <rect width="64" height="64" rx="16" className={light ? 'fill-sand-50/10' : 'fill-olive-900'} />
        <path d="M18 50V30c0-9 6-16 14-16s14 7 14 16v20h-8V31c0-5-2.500-9-6-9s-6 4-6 9v19z" className="fill-saffron-500" />
        <rect x="16" y="50" width="32" height="4" rx="2" className="fill-sand-50" />
      </svg>
      <span className={cx('text-xl font-bold leading-none', light ? 'text-sand-50' : 'text-olive-900')}>
        {config.brand[lang]}
        <span className={cx('ms-1.5 text-xs font-medium', light ? 'text-olive-300' : 'text-sand-500')} lang={lang === 'ar' ? 'he' : 'ar'}>
          {config.brand[lang === 'ar' ? 'he' : 'ar']}
        </span>
      </span>
    </Link>
  );
}

export function LangToggle({ light }: { light?: boolean }) {
  const { lang, setLang } = useApp();
  return (
    <div className={cx('flex rounded-full border p-0.5 text-xs font-semibold', light ? 'border-sand-50/25' : 'border-sand-300 bg-white')} role="group" aria-label="language">
      {(['ar', 'he'] as const).map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={lang === code}
          onClick={() => setLang(code)}
          className={cx('h-7 rounded-full px-2.5 transition-colors', lang === code ? (light ? 'bg-sand-50 text-olive-900' : 'bg-olive-800 text-sand-50') : light ? 'text-sand-50/80' : 'text-sand-600')}
        >
          {code === 'ar' ? 'عربي' : 'עברית'}
        </button>
      ))}
    </div>
  );
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12.040 2a9.900 9.900 0 0 0-8.430 15.100L2 22l5.050-1.570A9.900 9.900 0 1 0 12.040 2Zm0 1.800a8.100 8.100 0 0 1 6.870 12.400 8.100 8.100 0 0 1-10.700 2.730l-.330-.190-3.050.950.970-2.960-.210-.340A8.100 8.100 0 0 1 12.040 3.800ZM8.530 7.300c-.190 0-.500.070-.760.360-.260.290-1 .980-1 2.380s1.020 2.760 1.170 2.950c.140.190 1.990 3.170 4.900 4.320 2.420.950 2.910.760 3.440.710.520-.050 1.690-.690 1.930-1.360.240-.670.240-1.240.170-1.360-.070-.120-.260-.190-.550-.330-.290-.140-1.690-.830-1.950-.930-.260-.100-.450-.140-.640.140-.190.290-.740.930-.900 1.120-.170.190-.330.210-.620.070-.290-.140-1.210-.450-2.300-1.420-.850-.760-1.430-1.690-1.590-1.980-.170-.290-.020-.440.120-.580.130-.130.290-.330.430-.500.140-.170.190-.290.290-.480.100-.190.050-.360-.020-.500-.070-.140-.640-1.550-.880-2.120-.230-.550-.470-.480-.640-.490h-.560Z" />
    </svg>
  );
}
export { WhatsAppIcon };

/** Floating WhatsApp button, on every page. The number is a placeholder until the admin sets a real one. */
export function WhatsAppFab() {
  const { config, t } = useApp();
  const text = t('مرحباً داري، أريد نشر بيتي / أبحث عن بيت.', 'שלום דארי, אני רוצה לפרסם דירה / מחפש דירה.');
  return (
    <a
      href={waLink(config.whatsappNumber, text)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t('تواصل معنا على واتساب', 'דברו איתנו בוואטסאפ')}
      className="no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] end-4 z-40 flex size-14 items-center justify-center rounded-full bg-wa text-white shadow-lg shadow-ink/20 transition-transform hover:scale-105 md:bottom-6"
    >
      <WhatsAppIcon className="size-8" />
    </a>
  );
}

function useNav() {
  const { t } = useApp();
  return [
    { to: '/listings', label: t('البيوت', 'דירות') },
    { to: '/tools', label: t('الأدوات', 'כלים') },
    { to: '/services', label: t('الخدمات والأسعار', 'שירותים ומחירים') },
    { to: '/turkey', label: t('عقارات في تركيا', 'נדל"ן בטורקיה') },
  ];
}

export function Layout({ children }: { children: ReactNode }) {
  const { t, me, logout } = useApp();
  const { pathname } = useLocation();
  const nav = useNav();
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    setMenu(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  const tabs = [
    { to: '/', label: t('الرئيسية', 'ראשי'), icon: Home, end: true },
    { to: '/listings', label: t('البيوت', 'דירות'), icon: Search },
    { to: '/add', label: t('أضف بيتك', 'פרסום'), icon: PlusCircle, accent: true },
    { to: '/tools', label: t('الأدوات', 'כלים'), icon: Wrench },
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="no-print sticky top-0 z-30 border-b border-sand-200 bg-sand-50/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <Logo />
          <nav className="ms-6 hidden items-center gap-1 md:flex">
            {nav.map((item) => (
              <NavLink key={item.to} to={item.to} className={({ isActive }) => cx('rounded-lg px-3 py-1.5 text-sm font-medium transition-colors', isActive ? 'bg-olive-100 text-olive-900' : 'text-sand-700 hover:bg-sand-100')}>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-2">
            <LangToggle />
            <span className="hidden md:block">
              <LinkButton to="/add" size="sm">
                <PlusCircle className="size-4" />
                {t('أضف بيتك مجاناً', 'פרסמו דירה בחינם')}
              </LinkButton>
            </span>
            <button type="button" className="flex size-9 items-center justify-center rounded-lg hover:bg-sand-200 md:hidden" onClick={() => setMenu(!menu)} aria-label="menu" aria-expanded={menu}>
              {menu ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>
        {menu && (
          <nav className="rise border-t border-sand-200 bg-sand-50 px-4 py-3 md:hidden">
            {[...nav, { to: '/privacy', label: t('سياسة الخصوصية', 'מדיניות פרטיות') }, { to: '/terms', label: t('شروط الاستخدام', 'תנאי שימוש') }].map((item) => (
              <Link key={item.to} to={item.to} className="block rounded-lg px-3 py-2.5 text-[15px] font-medium hover:bg-sand-100">
                {item.label}
              </Link>
            ))}
            {me.owner && (
              <button type="button" onClick={logout} className="block w-full rounded-lg px-3 py-2.5 text-start text-[15px] text-sand-600 hover:bg-sand-100">
                {t('تسجيل الخروج', 'התנתקות')} · <bdi dir="ltr">{formatPhone(me.owner.phone)}</bdi>
              </button>
            )}
          </nav>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="no-print mt-10 border-t border-sand-200 bg-sand-100 pb-24 md:pb-0">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 text-sm sm:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-sand-700">{t('بيوت موثّقة بالعربية، ومحامٍ وراء كل صفقة. لا نتقاضى عمولة وساطة.', 'בתים מאומתים בערבית, ועורך דין מאחורי כל עסקה. איננו גובים דמי תיווך.')}</p>
          </div>
          <div className="space-y-1.5">
            {nav.map((item) => (
              <Link key={item.to} to={item.to} className="block text-sand-700 hover:text-olive-800">
                {item.label}
              </Link>
            ))}
          </div>
          <div className="space-y-1.5">
            <Link to="/privacy" className="block text-sand-700 hover:text-olive-800">
              {t('سياسة الخصوصية', 'מדיניות פרטיות')}
            </Link>
            <Link to="/terms" className="block text-sand-700 hover:text-olive-800">
              {t('شروط الاستخدام', 'תנאי שימוש')}
            </Link>
            <Link to="/admin" className="block text-sand-500 hover:text-olive-800">
              {t('دخول الإدارة', 'כניסת מנהלים')}
            </Link>
            {me.owner && (
              <button type="button" onClick={logout} className="block text-sand-500 hover:text-olive-800">
                {t('تسجيل الخروج', 'התנתקות')} (<bdi dir="ltr">{formatPhone(me.owner.phone)}</bdi>)
              </button>
            )}
          </div>
        </div>
        <p className="border-t border-sand-200 px-4 py-4 text-center text-xs text-sand-500">
          {t('المعلومات والأدوات في الموقع عامة وليست استشارة قانونية.', 'המידע והכלים באתר כלליים ואינם ייעוץ משפטי.')} © {new Date().getFullYear()}
        </p>
      </footer>

      {/* Phone bottom bar */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-sand-200 bg-sand-50/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {tabs.map(({ to, label, icon: Icon, end, accent }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => cx('flex h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-medium', isActive ? 'text-olive-900' : 'text-sand-600')}>
            {({ isActive }) => (
              <>
                <span className={cx('flex h-8 w-12 items-center justify-center rounded-full transition-colors', accent ? 'bg-saffron-500 text-ink' : isActive ? 'bg-olive-100' : '')}>
                  <Icon className="size-5" />
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <WhatsAppFab />
    </div>
  );
}
