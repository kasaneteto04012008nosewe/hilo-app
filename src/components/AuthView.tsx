import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Mail, RefreshCw, Server } from 'lucide-react';
import {
  apiFetch,
  ApiError,
  getConfiguredServerUrl,
  hasBundledServerUrl,
  isNativeApp,
  setConfiguredServerUrl,
} from '../lib/api.ts';
import {
  getGoogleRedirectResult,
  signInWithGooglePopup,
  signInWithGoogleRedirect,
} from '../lib/firebase.ts';
import type { AppConfig, UserProfile } from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

interface AuthViewProps {
  config: AppConfig;
  onAuthenticated: (user: UserProfile) => void;
}

interface PendingVerification {
  pendingUserId: number;
  email: string;
  delivered: boolean;
  devPreviewCode?: string;
}

interface AccountOption {
  id: number;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  createdAt: string;
}

type AuthStep = 'form' | 'verify' | 'select-account';

function GoogleMark() {
  return (
    <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function GitHubMark() {
  return (
    <svg className="h-[18px] w-[18px] shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 .5C5.648.5.5 5.648.5 12c0 5.084 3.292 9.395 7.86 10.916.575.106.785-.25.785-.555 0-.273-.01-1-.015-1.962-3.197.694-3.872-1.541-3.872-1.541-.523-1.328-1.277-1.681-1.277-1.681-1.044-.714.079-.7.079-.7 1.154.081 1.762 1.185 1.762 1.185 1.026 1.758 2.692 1.25 3.347.956.104-.743.402-1.25.731-1.538-2.552-.29-5.236-1.276-5.236-5.68 0-1.255.448-2.281 1.184-3.085-.119-.29-.513-1.459.112-3.042 0 0 .966-.309 3.165 1.178a11.01 11.01 0 0 1 2.882-.388c.978.005 1.963.132 2.882.388 2.198-1.487 3.162-1.178 3.162-1.178.627 1.583.233 2.752.114 3.042.738.804 1.182 1.83 1.182 3.085 0 4.415-2.688 5.387-5.248 5.672.413.356.781 1.057.781 2.131 0 1.538-.014 2.778-.014 3.156 0 .308.207.667.791.554C20.213 21.391 23.5 17.082 23.5 12 23.5 5.648 18.352.5 12 .5Z" />
    </svg>
  );
}

function DiscordMark() {
  return (
    <svg className="h-[18px] w-[18px] shrink-0 fill-[#5865F2]" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.11 13.11 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
    </svg>
  );
}

export function AuthView({ config, onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [step, setStep] = useState<AuthStep>('form');

  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [pending, setPending] = useState<PendingVerification | null>(null);
  const [digits, setDigits] = useState<string[]>(['', '', '', '']);
  const [resendCooldown, setResendCooldown] = useState(0);
  const digitRefs = useRef<Array<HTMLInputElement | null>>([]);

  const [accountOptions, setAccountOptions] = useState<AccountOption[]>([]);

  const [loading, setLoading] = useState(false);
  const [oauthProviderLoading, setOauthProviderLoading] = useState<
    'google' | 'github' | 'discord' | null
  >(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const anyOAuthLoading = oauthProviderLoading !== null;

  const nativeApp = isNativeApp();
  const bundledServer = hasBundledServerUrl();
  const [serverPanelOpen, setServerPanelOpen] = useState(
    nativeApp && !bundledServer && !getConfiguredServerUrl(),
  );
  const [serverUrlInput, setServerUrlInput] = useState(() => getConfiguredServerUrl());

  function handleSaveServerUrl(e: FormEvent) {
    e.preventDefault();
    const cleaned = serverUrlInput.trim().replace(/\/+$/, '');
    if (cleaned && !/^https?:\/\//i.test(cleaned)) {
      setError('La URL debe empezar con https:// o http://');
      return;
    }
    setConfiguredServerUrl(cleaned);
    setError(null);
    setInfo(
      cleaned
        ? 'Servidor guardado. Ya puedes iniciar sesión.'
        : 'URL de servidor borrada.',
    );
    setServerPanelOpen(false);
  }

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(
      () => setResendCooldown((prev) => Math.max(0, prev - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (step === 'verify') {
      digitRefs.current[0]?.focus();
    }
  }, [step]);

  useEffect(() => {
    const finishFromSession = async () => {
      try {
        const me = await apiFetch<{ user: UserProfile | null }>('/api/auth/me');
        if (me.user) {
          onAuthenticated(me.user);
        }
      } catch {
        // Ignore silent check failure
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const data = event.data as { type?: string; error?: string } | null;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        if (pollTimerRef.current !== null) {
          window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        popupRef.current = null;
        setOauthProviderLoading(null);
        void finishFromSession();
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        if (pollTimerRef.current !== null) {
          window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        popupRef.current = null;
        setOauthProviderLoading(null);
        setError(data.error || 'No se pudo completar el inicio de sesión.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [onAuthenticated]);

  useEffect(() => {
    let active = true;
    void getGoogleRedirectResult()
      .then(async (cred) => {
        if (!active || !cred?.user) return;
        setOauthProviderLoading('google');
        const idToken = await cred.user.getIdToken();
        const res = await apiFetch<{ user: UserProfile }>('/api/auth/google', {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (active) onAuthenticated(res.user);
      })
      .catch((err) => {
        if (!active) return;
        const code = (err as { code?: string })?.code;
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          return;
        }
        if (err instanceof Error && err.message) {
          setError(err.message);
        }
      })
      .finally(() => {
        if (active) setOauthProviderLoading(null);
      });
    return () => {
      active = false;
    };
  }, [onAuthenticated]);

  async function handleGoogleSignIn() {
    setError(null);
    setInfo(null);
    setOauthProviderLoading('google');
    try {
      const cred = await signInWithGooglePopup();
      const idToken = await cred.user.getIdToken();
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/google', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      onAuthenticated(res.user);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/popup-blocked') {
        try {
          await signInWithGoogleRedirect();
          return;
        } catch (redirectErr) {
          setError(
            redirectErr instanceof Error
              ? redirectErr.message
              : 'Tu navegador bloqueó la ventana de Google. Permite popups o abre Hilo en el navegador.',
          );
          return;
        }
      }
      if (code === 'auth/unauthorized-domain') {
        const originLabel =
          window.location.protocol === 'file:'
            ? 'la app local (file://)'
            : window.location.hostname || window.location.origin;
        setError(
          window.location.protocol === 'file:'
            ? 'Esta versión .exe se abrió en modo local sin dominio autorizado. Vuelve a compilar desde Hilo para que conecte al servidor o usa la versión web.'
            : `Este dominio (${originLabel}) no está autorizado en Firebase. Agrégalo en Firebase Console → Authentication → Settings → Authorized domains.`,
        );
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar sesión con Google.',
      );
    } finally {
      setOauthProviderLoading(null);
    }
  }

  async function handleExternalOAuth(provider: 'github' | 'discord') {
    setError(null);
    setInfo(null);
    const label = provider === 'github' ? 'GitHub' : 'Discord';
    const configured =
      provider === 'github'
        ? config.githubLoginConfigured
        : config.discordLoginConfigured;

    if (configured === false) {
      const callbackPath =
        provider === 'github' ? '/auth/callback' : '/auth/discord/callback';
      const secretsText =
        provider === 'github'
          ? 'GITHUB_CLIENT_ID y GITHUB_CLIENT_SECRET'
          : 'DISCORD_CLIENT_ID y DISCORD_CLIENT_SECRET';
      setError(
        `Para activar ${label}, configura ${secretsText} en Secretos y agrega la URL de retorno: ${window.location.origin}${callbackPath}`,
      );
      return;
    }

    // Open blank popup synchronously during user click so browsers don't block it
    const popup = window.open(
      'about:blank',
      `hilo-${provider}-oauth`,
      'width=520,height=680,menubar=no,toolbar=no,status=no',
    );
    setOauthProviderLoading(provider);
    try {
      const res = await apiFetch<{ url: string }>(
        `/api/auth/oauth/${provider}/url`,
      );
      if (!popup || popup.closed) {
        // Fallback to same-window navigation when WebView/browser blocks all popups
        window.location.href = res.url;
        return;
      }
      popup.location.href = res.url;
      popupRef.current = popup;
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
      pollTimerRef.current = window.setInterval(() => {
        if (!popupRef.current || popupRef.current.closed) {
          if (pollTimerRef.current !== null) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          popupRef.current = null;
          setOauthProviderLoading(null);
          void apiFetch<{ user: UserProfile | null }>('/api/auth/me')
            .then((me) => {
              if (me.user) onAuthenticated(me.user);
            })
            .catch(() => {});
        }
      }, 500);
    } catch (err) {
      if (popup && !popup.closed) {
        popup.close();
      }
      setOauthProviderLoading(null);
      setError(
        err instanceof Error
          ? err.message
          : `No se pudo iniciar sesión con ${label}.`,
      );
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        pendingUserId: number;
        email: string;
        delivered: boolean;
        devPreviewCode?: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      setPending({
        pendingUserId: res.pendingUserId,
        email: res.email,
        delivered: res.delivered,
        devPreviewCode: res.devPreviewCode,
      });
      setDigits(['', '', '', '']);
      setResendCooldown(20);
      setStep('verify');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la cuenta.');
    } finally {
      setLoading(false);
    }
  }

  async function submitLogin(selectedAccountId?: number) {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        user?: UserProfile;
        requiresVerification?: boolean;
        pendingUserId?: number;
        email?: string;
        delivered?: boolean;
        devPreviewCode?: string;
        requiresAccountSelection?: boolean;
        accounts?: AccountOption[];
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier,
          password,
          accountId: selectedAccountId,
        }),
      });

      if (res.requiresAccountSelection && res.accounts) {
        setAccountOptions(res.accounts);
        setStep('select-account');
        return;
      }

      if (res.requiresVerification && res.pendingUserId && res.email) {
        setPending({
          pendingUserId: res.pendingUserId,
          email: res.email,
          delivered: Boolean(res.delivered),
          devPreviewCode: res.devPreviewCode,
        });
        setDigits(['', '', '', '']);
        setResendCooldown(20);
        setStep('verify');
        return;
      }

      if (res.user) {
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setLoading(false);
    }
  }

  function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    void submitLogin();
  }

  async function handleVerifyCode(codeOverride?: string) {
    if (!pending) return;
    const code = codeOverride ?? digits.join('');
    if (!/^\d{4}$/.test(code)) {
      setError('Ingresa los 4 dígitos del código.');
      return;
    }

    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/verify-code', {
        method: 'POST',
        body: JSON.stringify({
          pendingUserId: pending.pendingUserId,
          code,
        }),
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Código incorrecto.');
      setDigits(['', '', '', '']);
      digitRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  }

  async function handleResendCode() {
    if (!pending || resendCooldown > 0) return;
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        delivered: boolean;
        devPreviewCode?: string;
      }>('/api/auth/resend-code', {
        method: 'POST',
        body: JSON.stringify({
          pendingUserId: pending.pendingUserId,
          email: pending.email,
        }),
      });
      setPending((prev) =>
        prev
          ? {
              ...prev,
              delivered: res.delivered,
              devPreviewCode: res.devPreviewCode,
            }
          : null,
      );
      setDigits(['', '', '', '']);
      setResendCooldown(20);
      setInfo(
        res.delivered
          ? 'Te enviamos un código nuevo a tu correo.'
          : 'Generamos un nuevo código de prueba.',
      );
      digitRefs.current[0]?.focus();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'No se pudo reenviar el código.',
      );
    } finally {
      setLoading(false);
    }
  }

  function handleDigitChange(index: number, raw: string) {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    const lastChar = cleaned.slice(-1);
    setDigits((prev) => {
      const next = [...prev];
      next[index] = lastChar;
      if (index === 3 && next.every((d) => d.length === 1)) {
        window.setTimeout(() => void handleVerifyCode(next.join('')), 40);
      }
      return next;
    });

    if (index < 3) {
      digitRefs.current[index + 1]?.focus();
    }
  }

  function handleDigitKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      digitRefs.current[index - 1]?.focus();
    }
    if (e.key === 'ArrowLeft' && index > 0) {
      digitRefs.current[index - 1]?.focus();
    }
    if (e.key === 'ArrowRight' && index < 3) {
      digitRefs.current[index + 1]?.focus();
    }
  }

  function handleDigitPaste(e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 4);
    if (!pasted) return;
    const next = ['', '', '', ''];
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i]!;
    }
    setDigits(next);
    if (pasted.length === 4) {
      digitRefs.current[3]?.focus();
      window.setTimeout(() => void handleVerifyCode(pasted), 40);
    } else {
      digitRefs.current[pasted.length]?.focus();
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#F8F9FB] lg:grid lg:grid-cols-[1.08fr_1fr]">
      {/* Left editorial panel (desktop) */}
      <aside className="hidden lg:flex flex-col justify-between px-14 py-12 bg-[#0F2422] text-white">
        <div className="flex items-center gap-2.5">
          <svg
            className="h-7 w-7 text-[#5EEAD4]"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M6 9.5C6 7.567 7.567 6 9.5 6H18.5C20.433 6 22 7.567 22 9.5V15.5C22 17.433 20.433 19 18.5 19H12L7.5 22.5V18.6C6.585 17.905 6 16.774 6 15.5V9.5Z"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
            <circle cx="11.2" cy="12.5" r="1.2" fill="currentColor" />
            <circle cx="16.8" cy="12.5" r="1.2" fill="currentColor" />
          </svg>
          <span className="font-display text-xl font-bold tracking-tight">Hilo</span>
        </div>

        <div className="max-w-md space-y-6">
          <h1
            className="font-display text-[clamp(2.4rem,3.4vw,3.35rem)] font-bold leading-[1.08] tracking-[-0.03em] text-white"
            style={{ textWrap: 'balance' }}
          >
            Habla directo con tus amigos reales.
          </h1>
          <p className="text-base leading-relaxed text-[#CBD5D4]">
            Un espacio sencillo para mensajes directos en tiempo real. Sin perfiles falsos ni ruido: solo tú y la gente que conoces.
          </p>

          <svg
            viewBox="0 0 360 120"
            className="w-full max-w-[340px] pt-4 text-[#5EEAD4]/25"
            fill="none"
            aria-hidden="true"
          >
            <rect
              x="2"
              y="14"
              width="196"
              height="36"
              rx="18"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <line
              x1="24"
              y1="32"
              x2="132"
              y2="32"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <rect
              x="148"
              y="66"
              width="210"
              height="36"
              rx="18"
              fill="#5EEAD4"
              fillOpacity="0.14"
              stroke="#5EEAD4"
              strokeOpacity="0.45"
              strokeWidth="1.5"
            />
            <line
              x1="176"
              y1="84"
              x2="314"
              y2="84"
              stroke="#5EEAD4"
              strokeOpacity="0.7"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <p className="text-xs text-[#94ACA9]">
          Mensajes directos · Verificación de correo · Solo usuarios reales
        </p>
      </aside>

      {/* Right auth surface */}
      <main className="flex min-h-screen flex-col items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-[420px]">
          {/* Mobile wordmark */}
          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <svg
              className="h-6 w-6 text-[#0F766E]"
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M6 9.5C6 7.567 7.567 6 9.5 6H18.5C20.433 6 22 7.567 22 9.5V15.5C22 17.433 20.433 19 18.5 19H12L7.5 22.5V18.6C6.585 17.905 6 16.774 6 15.5V9.5Z"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinejoin="round"
              />
              <circle cx="11.2" cy="12.5" r="1.2" fill="currentColor" />
              <circle cx="16.8" cy="12.5" r="1.2" fill="currentColor" />
            </svg>
            <span className="font-display text-xl font-bold tracking-tight text-[#111827]">
              Hilo
            </span>
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white p-7 sm:p-8 shadow-[0_1px_3px_rgba(17,24,39,0.04)]">
            {step === 'form' && (
              <>
                <div className="mb-6">
                  <h2 className="font-display text-2xl font-bold tracking-tight text-[#111827]">
                    {mode === 'register' ? 'Crea tu cuenta' : 'Inicia sesión'}
                  </h2>
                  <p className="mt-1.5 text-sm text-[#6B7280]">
                    {mode === 'register'
                      ? 'Regístrate con tu correo o entra con Google, GitHub o Discord.'
                      : 'Entra con tu correo, usuario, Google, GitHub o Discord.'}
                  </p>
                </div>

                {/* Segmented mode control */}
                <div className="mb-6 grid grid-cols-2 rounded-xl bg-[#F3F4F6] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError(null);
                      setInfo(null);
                    }}
                    className={`h-10 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      mode === 'register'
                        ? 'bg-white text-[#111827] shadow-xs'
                        : 'text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    Crear cuenta
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                      setInfo(null);
                    }}
                    className={`h-10 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      mode === 'login'
                        ? 'bg-white text-[#111827] shadow-xs'
                        : 'text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    Entrar
                  </button>
                </div>

                {/* Social Sign-In */}
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={anyOAuthLoading || loading}
                    className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-[#D1D5DB] bg-white px-4 text-sm font-medium text-[#111827] transition-colors hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-60"
                  >
                    <GoogleMark />
                    <span>
                      {oauthProviderLoading === 'google'
                        ? 'Conectando...'
                        : 'Continuar con Google'}
                    </span>
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => void handleExternalOAuth('github')}
                      disabled={anyOAuthLoading || loading}
                      className="flex h-11 items-center justify-center gap-2 rounded-xl border border-[#D1D5DB] bg-white px-3 text-sm font-medium text-[#111827] transition-colors hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-60"
                    >
                      <GitHubMark />
                      <span>
                        {oauthProviderLoading === 'github'
                          ? 'Conectando...'
                          : 'GitHub'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleExternalOAuth('discord')}
                      disabled={anyOAuthLoading || loading}
                      className="flex h-11 items-center justify-center gap-2 rounded-xl border border-[#D1D5DB] bg-white px-3 text-sm font-medium text-[#111827] transition-colors hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] disabled:opacity-60"
                    >
                      <DiscordMark />
                      <span>
                        {oauthProviderLoading === 'discord'
                          ? 'Conectando...'
                          : 'Discord'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="my-5 flex items-center gap-3">
                  <div className="h-px flex-1 bg-[#E5E7EB]" />
                  <span className="text-xs text-[#9CA3AF]">o con correo</span>
                  <div className="h-px flex-1 bg-[#E5E7EB]" />
                </div>

                {nativeApp && !bundledServer && (
                  <div className="mb-4 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2 text-xs text-[#374151]">
                        <Server className="h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                        <span className="truncate font-medium">
                          {getConfiguredServerUrl()
                            ? `Conectado a: ${getConfiguredServerUrl()}`
                            : 'Falta el enlace de Hilo publicado (gratis)'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setServerPanelOpen((prev) => !prev)}
                        className="shrink-0 text-xs font-semibold text-[#0F766E] hover:text-[#115E59]"
                      >
                        {serverPanelOpen ? 'Cerrar' : 'Cambiar enlace'}
                      </button>
                    </div>
                    {serverPanelOpen && (
                      <form onSubmit={handleSaveServerUrl} className="mt-2.5 space-y-2">
                        <input
                          type="url"
                          value={serverUrlInput}
                          onChange={(e) => setServerUrlInput(e.target.value)}
                          placeholder="https://tu-enlace-publicado.run.app"
                          className="h-9 w-full rounded-lg border border-[#D1D5DB] bg-white px-3 text-xs text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] leading-snug text-[#6B7280]">
                            No necesitas pagar nada: publica Hilo gratis con <strong>Publish</strong> en AI Studio y pega aquí ese enlace.
                          </p>
                          <button
                            type="submit"
                            className="shrink-0 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59]"
                          >
                            Guardar
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {info && (
                  <div className="mb-4 rounded-xl border border-[#D1FAE5] bg-[#ECFDF5] px-3.5 py-2.5 text-sm text-[#047857]">
                    {info}
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="mb-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#B91C1C]"
                  >
                    {error}
                  </div>
                )}

                {mode === 'register' ? (
                  <form onSubmit={handleRegister} className="space-y-4">
                    <div>
                      <label
                        htmlFor="register-email"
                        className="mb-1.5 block text-xs font-medium text-[#374151]"
                      >
                        Correo electrónico
                      </label>
                      <input
                        id="register-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="tu@correo.com"
                        className="h-11 w-full rounded-xl border border-[#D1D5DB] bg-white px-3.5 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="register-password"
                        className="mb-1.5 block text-xs font-medium text-[#374151]"
                      >
                        Contraseña
                      </label>
                      <div className="relative">
                        <input
                          id="register-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Mínimo 6 caracteres"
                          className="h-11 w-full rounded-xl border border-[#D1D5DB] bg-white pl-3.5 pr-11 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={
                            showPassword ? 'Ocultar contraseña' : 'Ver contraseña'
                          }
                          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading || anyOAuthLoading}
                      className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 disabled:opacity-60"
                    >
                      <span>{loading ? 'Enviando código...' : 'Enviar código de 4 dígitos'}</span>
                      {!loading && <ArrowRight className="h-4 w-4" />}
                    </button>

                    {config.maxAccountsPerEmail > 1 && (
                      <p className="pt-1 text-center text-xs text-[#6B7280]">
                        Modo de prueba: hasta {config.maxAccountsPerEmail} cuentas por correo.
                      </p>
                    )}
                  </form>
                ) : (
                  <form onSubmit={handleLoginSubmit} className="space-y-4">
                    <div>
                      <label
                        htmlFor="login-identifier"
                        className="mb-1.5 block text-xs font-medium text-[#374151]"
                      >
                        Correo o @usuario
                      </label>
                      <input
                        id="login-identifier"
                        type="text"
                        required
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="tu@correo.com o @usuario"
                        className="h-11 w-full rounded-xl border border-[#D1D5DB] bg-white px-3.5 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="login-password"
                        className="mb-1.5 block text-xs font-medium text-[#374151]"
                      >
                        Contraseña
                      </label>
                      <div className="relative">
                        <input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Tu contraseña"
                          className="h-11 w-full rounded-xl border border-[#D1D5DB] bg-white pl-3.5 pr-11 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={
                            showPassword ? 'Ocultar contraseña' : 'Ver contraseña'
                          }
                          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading || anyOAuthLoading}
                      className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 disabled:opacity-60"
                    >
                      <span>{loading ? 'Entrando...' : 'Entrar'}</span>
                      {!loading && <ArrowRight className="h-4 w-4" />}
                    </button>
                  </form>
                )}
              </>
            )}

            {step === 'verify' && pending && (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setStep('form');
                    setError(null);
                    setInfo(null);
                  }}
                  className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-[#6B7280] hover:text-[#111827]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Volver</span>
                </button>

                <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-[#F0FDFA] text-[#0F766E]">
                  <Mail className="h-5 w-5" />
                </div>

                <h2 className="mt-4 font-display text-2xl font-bold tracking-tight text-[#111827]">
                  Verifica tu correo
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[#6B7280]">
                  {pending.delivered
                    ? 'Te enviamos un código de 4 dígitos a '
                    : 'Generamos un código de 4 dígitos para '}
                  <span className="font-medium text-[#111827]">{pending.email}</span>.
                </p>

                {pending.devPreviewCode && !pending.delivered && (
                  <div className="mt-4 rounded-xl border border-[#CCFBF1] bg-[#F0FDFA] px-4 py-3 text-xs text-[#115E59]">
                    <p>
                      Vista previa de prueba (aún no hay servicio de correo configurado): tu código es{' '}
                      <span className="font-mono text-base font-semibold tracking-widest text-[#0F766E] tabular-nums">
                        {pending.devPreviewCode}
                      </span>
                    </p>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#B91C1C]"
                  >
                    {error}
                  </div>
                )}

                {info && (
                  <div className="mt-4 rounded-xl border border-[#D1FAE5] bg-[#ECFDF5] px-3.5 py-2.5 text-sm text-[#047857]">
                    {info}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleVerifyCode();
                  }}
                  className="mt-6"
                >
                  <div
                    className="flex justify-center gap-3"
                    role="group"
                    aria-label="Código de verificación de 4 dígitos"
                  >
                    {digits.map((val, idx) => (
                      <input
                        key={idx}
                        ref={(el) => {
                          digitRefs.current[idx] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                        maxLength={1}
                        value={val}
                        onChange={(e) => handleDigitChange(idx, e.target.value)}
                        onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                        onPaste={handleDigitPaste}
                        aria-label={`Dígito ${idx + 1}`}
                        className="h-16 w-14 rounded-xl border border-[#D1D5DB] bg-[#F9FAFB] text-center font-mono text-2xl font-semibold text-[#111827] tabular-nums transition-colors focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                      />
                    ))}
                  </div>

                  <button
                    type="submit"
                    disabled={loading || digits.some((d) => !d)}
                    className="mt-6 flex h-11 w-full items-center justify-center rounded-xl bg-[#0F766E] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#115E59] disabled:opacity-60"
                  >
                    {loading ? 'Verificando...' : 'Verificar y continuar'}
                  </button>
                </form>

                <div className="mt-5 text-center">
                  <button
                    type="button"
                    disabled={loading || resendCooldown > 0}
                    onClick={handleResendCode}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0F766E] hover:text-[#115E59] disabled:text-[#9CA3AF]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>
                      {resendCooldown > 0
                        ? `Reenviar código en ${resendCooldown}s`
                        : 'Reenviar código'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {step === 'select-account' && (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setStep('form');
                    setAccountOptions([]);
                    setError(null);
                  }}
                  className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-[#6B7280] hover:text-[#111827]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Volver</span>
                </button>

                <h2 className="font-display text-2xl font-bold tracking-tight text-[#111827]">
                  Elige una cuenta
                </h2>
                <p className="mt-1.5 text-sm text-[#6B7280]">
                  Encontramos {accountOptions.length} cuentas de prueba asociadas a este correo.
                </p>

                {error && (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#B91C1C]"
                  >
                    {error}
                  </div>
                )}

                <div className="mt-5 divide-y divide-[#F3F4F6] border-y border-[#F3F4F6]">
                  {accountOptions.map((acc) => {
                    const label = acc.displayName || acc.username || 'Cuenta sin nombre';
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        disabled={loading}
                        onClick={() => void submitLogin(acc.id)}
                        className="flex w-full items-center gap-3.5 py-3.5 text-left transition-colors hover:bg-[#F9FAFB] px-2 -mx-2 rounded-xl"
                      >
                        <Avatar src={acc.avatarUrl} name={label} size="md" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[#111827]">
                            {label}
                          </p>
                          <p className="truncate text-xs text-[#6B7280]">
                            {acc.username ? `@${acc.username}` : 'Perfil pendiente'}
                            {!acc.emailVerified ? ' · Sin verificar' : ''}
                          </p>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-[#9CA3AF]" />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
