import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { AuthView } from './components/AuthView.tsx';
import { ChatWorkspace } from './components/ChatWorkspace.tsx';
import { ProfileSetupView } from './components/ProfileSetupView.tsx';
import { apiFetch } from './lib/api.ts';
import { auth, signOutFirebase } from './lib/firebase.ts';
import {
  COLOR_THEMES,
  DEFAULT_THEME_ID,
  applyThemeToDocument,
  getThemeById,
} from './lib/themes.ts';
import {
  applyVencordThemeToDocument,
  getVencordThemeById,
  isVencordThemeId,
} from './lib/vencordThemes.ts';
import type { AppConfig, UserProfile } from './lib/types.ts';

const THEME_ID_KEY = 'hilo_theme_id';

export default function App() {
  const [themeId, setThemeId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(THEME_ID_KEY);
      if (saved && (COLOR_THEMES.some((t) => t.id === saved) || isVencordThemeId(saved))) {
        return saved;
      }
    } catch {
      // Ignore storage errors.
    }
    return DEFAULT_THEME_ID;
  });

  const [config, setConfig] = useState<AppConfig>({
    maxAccountsPerEmail: 2,
    emailDeliveryConfigured: false,
    gifProvider: null,
  });
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    if (isVencordThemeId(themeId)) {
      const vcTheme = getVencordThemeById(themeId);
      if (vcTheme) {
        applyVencordThemeToDocument(vcTheme);
      } else {
        applyThemeToDocument(getThemeById(DEFAULT_THEME_ID));
      }
    } else {
      applyThemeToDocument(getThemeById(themeId));
    }
    try {
      localStorage.setItem(THEME_ID_KEY, themeId);
    } catch {
      // Ignore storage errors.
    }
  }, [themeId]);

  const hydrateSession = useCallback(async () => {
    try {
      await auth.authStateReady();
      const [cfg, me] = await Promise.all([
        apiFetch<AppConfig>('/api/config').catch(() => ({
          maxAccountsPerEmail: 2,
          emailDeliveryConfigured: false,
          gifProvider: null,
        })),
        apiFetch<{ user: UserProfile | null }>('/api/auth/me').catch(() => ({
          user: null,
        })),
      ]);
      setConfig(cfg);
      setUser(me.user);
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    void hydrateSession();
    const unsub = onAuthStateChanged(auth, () => {});
    return () => unsub();
  }, [hydrateSession]);

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error.
    }
    await signOutFirebase().catch(() => {});
    setUser(null);
  }

  if (booting) {
    return (
      <div className="hilo-main flex min-h-screen w-full items-center justify-center">
        <div className="flex items-center gap-2.5 hilo-accent-text">
          <svg
            className="h-7 w-7 animate-pulse"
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
          <span className="font-display text-xl font-bold tracking-tight">
            Hilo
          </span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthView
        config={config}
        onAuthenticated={(authenticatedUser) => setUser(authenticatedUser)}
      />
    );
  }

  if (!user.profileCompleted || !user.username) {
    return (
      <ProfileSetupView
        user={user}
        onSaved={(updatedUser) => setUser(updatedUser)}
        onLogout={() => void handleLogout()}
      />
    );
  }

  return (
    <ChatWorkspace
      currentUser={user}
      themeId={themeId}
      discordBotTokenConfigured={Boolean(config.discordBotTokenConfigured)}
      onChangeTheme={(id) => setThemeId(id)}
      onUserUpdated={(updatedUser) => setUser(updatedUser)}
      onLogout={handleLogout}
    />
  );
}
