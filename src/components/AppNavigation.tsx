import React from 'react';
import {
  Camera,
  Compass,
  Globe,
  Home,
  Layers,
  LogIn,
  Moon,
  PlusSquare,
  Sparkles,
  Sun,
  Swords,
  Trophy,
  User as UserIcon,
} from 'lucide-react';
import { getT } from '../utils/i18n';
import type { Language, NavSection, ThemeMode, UserProfile } from '../types/iconify';
import { UserAvatar } from './CharacterAvatar';

interface NavItem {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

function getDesktopNavItems(lang: Language): NavItem[] {
  const t = getT(lang);
  return [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'camera', label: t.nav.camera, icon: Camera },
    { id: 'explore', label: t.nav.explore, icon: Compass },
    { id: 'create', label: t.nav.create, icon: PlusSquare },
    { id: 'workshop', label: t.nav.workshop, icon: Layers },
    { id: 'arena', label: t.nav.arena, icon: Swords },
    { id: 'leaderboard', label: t.nav.leaderboard, icon: Trophy },
    { id: 'profile', label: t.nav.profile, icon: UserIcon },
  ];
}

// Mobile bottom nav stays crisp at 5 primary tabs (zero clutter)
function getMobileNavItems(lang: Language): NavItem[] {
  const t = getT(lang);
  return [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'explore', label: t.nav.explore, icon: Compass },
    { id: 'camera', label: t.nav.camera, icon: Camera },
    { id: 'arena', label: t.nav.arena, icon: Swords },
    { id: 'profile', label: t.nav.profile, icon: UserIcon },
  ];
}

export function MobileTopBar({
  lang,
  theme,
  section,
  onSelectSection,
  onToggleLang,
  onToggleTheme,
}: {
  lang: Language;
  theme: ThemeMode;
  section: NavSection;
  onSelectSection: (section: NavSection) => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
}) {
  const t = getT(lang);

  return (
    <header className="lg:hidden sticky top-0 z-30 h-[52px] px-3.5 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md border-b border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={() => onSelectSection('home')}
        className="font-display text-xl font-bold tracking-tight bg-gradient-to-r from-violet-600 to-blue-600 bg-clip-text text-transparent whitespace-nowrap shrink-0"
      >
        Iconify
      </button>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onSelectSection('create')}
          aria-label={t.nav.create}
          className={`min-h-[36px] px-2.5 rounded-xl text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 ${
            section === 'create'
              ? 'bg-violet-600 text-white'
              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          AI
        </button>
        <button
          type="button"
          onClick={() => onSelectSection('workshop')}
          aria-label={t.nav.workshop}
          className={`min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center ${
            section === 'workshop'
              ? 'bg-violet-600 text-white'
              : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Layers className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onToggleLang}
          aria-label={lang === 'vi' ? 'Switch to English' : 'Chuyển sang Tiếng Việt'}
          className="min-w-[36px] min-h-[36px] rounded-xl text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center"
        >
          {lang.toUpperCase()}
        </button>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          className="min-w-[36px] min-h-[36px] rounded-xl text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center"
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
}

export function DesktopLeftSidebar({
  lang,
  theme,
  section,
  currentUser,
  authReady,
  onGoHome,
  onSelectSection,
  onToggleLang,
  onToggleTheme,
  onSignIn,
}: {
  lang: Language;
  theme: ThemeMode;
  section: NavSection;
  currentUser: UserProfile | null;
  authReady: boolean;
  onGoHome: () => void;
  onSelectSection: (section: NavSection) => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onSignIn: () => void;
}) {
  const t = getT(lang);
  const desktopNavItems = getDesktopNavItems(lang);

  return (
    <aside className="hidden lg:flex flex-col justify-between w-60 xl:w-64 shrink-0 sticky top-0 h-screen py-5">
      <div className="space-y-5 overflow-y-auto pr-1">
        <div className="px-2 space-y-0.5">
          <button
            type="button"
            onClick={onGoHome}
            className="font-display text-2xl font-bold tracking-tight bg-gradient-to-r from-violet-600 to-blue-600 bg-clip-text text-transparent"
          >
            Iconify
          </button>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">{t.slogan}</p>
        </div>

        <button
          type="button"
          onClick={() => onSelectSection('camera')}
          className="w-full min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-700 hover:to-blue-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-sm"
        >
          <Camera className="w-4 h-4" />
          {t.actions.createLook}
        </button>

        <nav aria-label="Main navigation" className="space-y-1">
          {desktopNavItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full min-h-[42px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-violet-600/10 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300'
                    : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-900'
                }`}
              >
                <Icon className="w-4.5 h-4.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Sidebar Controls: Theme, Language & Account */}
      <div className="space-y-3 pt-4 border-t border-zinc-200/80 dark:border-zinc-800/80">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleLang}
            className="flex-1 min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 flex items-center justify-center gap-1.5 transition-colors"
          >
            <Globe className="w-3.5 h-3.5" />
            {lang === 'vi' ? 'Tiếng Việt' : 'English'}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="min-w-[40px] min-h-[38px] rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 flex items-center justify-center transition-colors"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
        </div>

        {currentUser ? (
          <button
            type="button"
            onClick={() => onSelectSection('profile')}
            className="w-full p-2.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 hover:bg-white dark:hover:bg-zinc-900 flex items-center gap-2.5 text-left transition-colors"
          >
            <UserAvatar src={currentUser.avatarUrl} name={currentUser.displayName} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-zinc-950 dark:text-zinc-50 truncate">
                {currentUser.displayName}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                @{currentUser.username}
              </div>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            disabled={!authReady}
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-bold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
          >
            <LogIn className="w-4 h-4" />
            {t.actions.signIn}
          </button>
        )}
      </div>
    </aside>
  );
}

export function MobileBottomNav({
  lang,
  section,
  onSelectSection,
}: {
  lang: Language;
  section: NavSection;
  onSelectSection: (section: NavSection) => void;
}) {
  const mobileNavItems = getMobileNavItems(lang);

  return (
    <nav
      aria-label="Mobile navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[60px] pb-safe bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md border-t border-zinc-200/80 dark:border-zinc-800/80 grid grid-cols-5 items-center"
    >
      {mobileNavItems.map((item) => {
        const Icon = item.icon;
        const active = section === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectSection(item.id)}
            aria-current={active ? 'page' : undefined}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
              active
                ? 'text-violet-600 dark:text-violet-400'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Icon className="w-5 h-5" />
            <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
