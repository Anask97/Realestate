import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Bi, Lang, PublicConfig } from '../../shared/types';

// ───────────── API ─────────────

export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
    public fields: string[] = [],
  ) {
    super(code);
  }
}

export async function api<T = unknown>(path: string, options: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: options.method ?? (options.body || options.form ? 'POST' : 'GET'),
    credentials: 'same-origin',
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options.form ?? (options.body ? JSON.stringify(options.body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data?.error ?? 'error', res.status, data?.fields ?? []);
  return data as T;
}

/** Shrinks a phone photo in the browser before upload — most visitors are on mobile data. */
export async function uploadPhoto(file: File): Promise<{ id: string; url: string; thumb: string }> {
  let blob: Blob = file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    if (scale < 1 || file.size > 1_500_000) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', 0.85));
    }
  } catch {
    // Unsupported format in this browser — send the original and let the server decide.
  }
  const form = new FormData();
  form.append('file', blob, 'photo.jpg');
  return api('/uploads/photo', { form });
}

// ───────────── app context: language, config, signed-in phone ─────────────

interface Me {
  owner: { phone: string; name: string } | null;
  isAdmin: boolean;
}

interface AppCtx {
  lang: Lang;
  setLang(lang: Lang): void;
  /** Picks the current language from an Arabic/Hebrew pair. */
  t(ar: string, he: string): string;
  bi(text: Bi | undefined | null): string;
  config: PublicConfig;
  reloadConfig(): Promise<void>;
  me: Me;
  reloadMe(): Promise<void>;
  logout(): Promise<void>;
  /** utm_source / referrer the visitor arrived with — stored with every lead. */
  channel: string;
}

const DEFAULT_CONFIG: PublicConfig = {
  brand: { ar: 'داري', he: 'דארי' },
  whatsappNumber: '972XXXXXXXXX',
  prices: [],
  otpDemo: true,
  aiEngine: 'basic',
};

const Ctx = createContext<AppCtx | null>(null);

function initialLang(): Lang {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl === 'he' || fromUrl === 'ar') return fromUrl;
  try {
    const saved = localStorage.getItem('dari_lang');
    if (saved === 'he' || saved === 'ar') return saved;
  } catch {
    /* storage unavailable */
  }
  return 'ar'; // Arabic is the default
}

function detectChannel(): string {
  try {
    const saved = sessionStorage.getItem('dari_channel');
    if (saved) return saved;
    const params = new URLSearchParams(location.search);
    const ref = document.referrer;
    const fromRef = /facebook|fb\.|instagram/i.test(ref) ? 'facebook' : /whatsapp|wa\.me/i.test(ref) ? 'whatsapp' : /google\./i.test(ref) ? 'google' : ref && !ref.includes(location.host) ? 'referral' : 'direct';
    const channel = (params.get('utm_source') ?? params.get('src') ?? fromRef).toLowerCase().slice(0, 40);
    sessionStorage.setItem('dari_channel', channel);
    return channel;
  } catch {
    return 'direct';
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const [config, setConfig] = useState<PublicConfig>(DEFAULT_CONFIG);
  const [me, setMe] = useState<Me>({ owner: null, isAdmin: false });
  const [channel] = useState(detectChannel);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = 'rtl';
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem('dari_lang', next);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const reloadConfig = useCallback(async () => setConfig(await api<PublicConfig>('/config')), []);
  const reloadMe = useCallback(async () => setMe(await api<Me>('/me')), []);
  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' });
    await reloadMe();
  }, [reloadMe]);

  useEffect(() => {
    reloadConfig().catch(() => {});
    reloadMe().catch(() => {});
  }, [reloadConfig, reloadMe]);

  const value = useMemo<AppCtx>(
    () => ({
      lang,
      setLang,
      t: (ar, he) => (lang === 'he' ? he : ar),
      bi: (text) => (text ? text[lang] : ''),
      config,
      reloadConfig,
      me,
      reloadMe,
      logout,
      channel,
    }),
    [lang, setLang, config, reloadConfig, me, reloadMe, logout, channel],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useApp outside AppProvider');
  return ctx;
}

// ───────────── formatting ─────────────

export const num = (n: number | null | undefined, digits = 0) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits }));
/** Plain-text money for messages and attributes. In JSX prefer <Money>. */
export const shekel = (n: number | null | undefined) => `${num(n)} ₪`;

export function waLink(number: string, text: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

export function useTitle(title: string) {
  const { config, lang } = useApp();
  useEffect(() => {
    document.title = title ? `${title} | ${config.brand[lang]}` : `${config.brand.ar} | Dari`;
  }, [title, config.brand, lang]);
}
