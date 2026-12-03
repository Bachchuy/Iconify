import React, { useState } from 'react';
import {
  Crown,
  Flame,
  Glasses,
  Shield,
  Sparkles,
  Swords,
  Wand2,
  Zap,
} from 'lucide-react';
import { getCharacterById } from '../features/character-library/registry';

interface CharacterEmblemProps {
  characterId: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function CharacterEmblem({ characterId, size = 'md', className = '' }: CharacterEmblemProps) {
  const dim = size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-14 h-14' : 'w-11 h-11';
  const preset = getCharacterById(characterId);

  const renderSilhouette = () => {
    switch (characterId) {
      case 'albert-einstein':
        return (
          <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
            <path
              d="M9 24c-3-4-2-10 3-12 1-5 7-7 12-5 5-2 11 0 12 5 5 2 6 8 3 12-1 3-3 4-4 3-1-5-5-9-11-9s-10 4-11 9c-1 1-3 0-4-3Z"
              fill="currentColor"
              opacity="0.9"
            />
            <path d="M16 33c2-3 5-4 8-3 3-1 6 0 8 3-3 2-6 2-8 1-2 1-5 1-8-1Z" fill="currentColor" />
          </svg>
        );
      case 'salvador-dali':
        return (
          <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
            <path
              d="M7 22c3 8 9 11 17 8 8 3 14 0 17-8-2 5-6 7-11 6-3-1-5-2-6-2s-3 1-6 2c-5 1-9-1-11-6Z"
              fill="currentColor"
            />
          </svg>
        );
      case 'charlie-chaplin':
        return (
          <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
            <path d="M12 22c0-7 5-12 12-12s12 5 12 12H12Z" fill="currentColor" />
            <rect x="7" y="21" width="34" height="3.5" rx="1.75" fill="currentColor" />
            <rect x="20" y="32" width="8" height="4.5" rx="1.2" fill="currentColor" />
          </svg>
        );
      case 'donald-trump':
        return (
          <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
            <path
              d="M10 27c0-9 6-16 16-16 8 0 13 4 13 10-5-2-11-2-17 0-5 2-8 5-12 6Z"
              fill="currentColor"
            />
          </svg>
        );
      case 'volodymyr-zelensky':
        return (
          <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
            <path d="M13 19c1-6 5-9 11-9s10 3 11 9c-3-2-7-3-11-3s-8 1-11 3Z" fill="currentColor" />
            <path d="M14 27c1 7 5 11 10 11s9-4 10-11c-2 2-5 3-10 3s-8-1-10-3Z" fill="currentColor" opacity="0.88" />
          </svg>
        );
      case 'xi-jinping':
        return (
          <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
            <path d="M11 26c0-9 5-15 13-15s13 6 13 15c-3-5-8-8-14-8-4 0-9 3-12 8Z" fill="currentColor" />
          </svg>
        );
      case 'karl-marx':
        return (
          <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
            <path d="M10 23c0-8 6-14 14-14s14 6 14 14c-3-3-7-5-14-5s-11 2-14 5Z" fill="currentColor" />
            <path d="M11 26c1 10 6 15 13 15s12-5 13-15c-4 3-8 4-13 4s-9-1-13-4Z" fill="currentColor" opacity="0.9" />
          </svg>
        );
      case 'vladimir-lenin':
        return (
          <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
            <path d="M10 21c0 3 1 5 3 6v-7c-1 0-2 0-3 1Zm28 0c0 3-1 5-3 6v-7c1 0 2 0 3 1Z" fill="currentColor" />
            <path d="M17 29c2-2 5-2 7-1 2-1 5-1 7 1-2 1-4 1-7 0-3 1-5 1-7 0Z" fill="currentColor" />
            <path d="M19 32h10l-5 8-5-8Z" fill="currentColor" />
          </svg>
        );
      case 'abraham-lincoln':
        return (
          <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
            <path d="M13 19c1-6 6-10 11-10s10 4 11 10c-4-3-7-4-11-4s-7 1-11 4Z" fill="currentColor" opacity="0.75" />
            <path d="M13 24c0 10 5 16 11 16s11-6 11-16h-3c0 7-3 11-8 11s-8-4-8-11h-3Z" fill="currentColor" />
          </svg>
        );
      case 'satoru-gojo':
        return (
          <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
            <path d="M10 24L8 16l6 2 3-8 7 6 7-6 3 8 6-2-2 8H10Z" fill="currentColor" opacity="0.85" />
            <rect x="10" y="25" width="28" height="8" rx="3" fill="currentColor" />
          </svg>
        );
      case 'naruto-uzumaki':
        return (
          <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
            <rect x="8" y="16" width="32" height="9" rx="3" fill="currentColor" />
            <path d="M11 30h8M11 34h8M29 30h8M29 34h8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        );
      case 'monkey-d-luffy':
        return (
          <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
            <ellipse cx="24" cy="30" rx="19" ry="5" fill="currentColor" />
            <path d="M14 28c0-9 4-14 10-14s10 5 10 14H14Z" fill="currentColor" opacity="0.88" />
          </svg>
        );
      case 'vietnamese-imperial':
        return (
          <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
            <path d="M10 31c-1-11 6-17 14-17s15 6 14 17c-5-4-10-5-14-3-4-2-9-1-14 3Z" fill="currentColor" />
            <circle cx="24" cy="21" r="3" fill="white" opacity="0.8" />
          </svg>
        );
      case 'harry-potter':
        return <Glasses className="w-5 h-5" />;
      case 'cyberpunk-runner':
        return <Zap className="w-5 h-5" />;
      case 'arcane-mage':
      case 'high-elf':
        return <Wand2 className="w-5 h-5" />;
      case 'samurai-warrior':
      case 'kratos':
      case 'roronoa-zoro':
      case 'geralt-of-rivia':
        return <Swords className="w-5 h-5" />;
      case 'medieval-knight':
      case 'three-kingdoms-general':
        return <Shield className="w-5 h-5" />;
      case 'roman-general':
        return <Crown className="w-5 h-5" />;
      case 'tanjiro-kamado':
        return <Flame className="w-5 h-5" />;
      default:
        return <Sparkles className="w-5 h-5" />;
    }
  };

  return (
    <div
      className={`${dim} rounded-xl bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 flex items-center justify-center p-1.5 shrink-0 ${className}`}
      style={
        preset?.accentHex
          ? {
              color: preset.accentHex,
              backgroundColor: `${preset.accentHex}18`,
            }
          : undefined
      }
    >
      {renderSilhouette()}
    </div>
  );
}

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SafeImage({ src, alt, className = '', fallbackLabel }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-violet-100 via-zinc-100 to-blue-100 dark:from-violet-950/60 dark:via-zinc-900 dark:to-blue-950/60 text-zinc-600 dark:text-zinc-300 p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Sparkles className="w-7 h-7 mb-2 text-violet-600 dark:text-violet-400" />
        <span className="text-xs font-medium">{fallbackLabel || alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function UserAvatar({
  src,
  name,
  size = 'md',
}: {
  src?: string;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  const sizeClass =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
      ? 'w-20 h-20 text-2xl'
      : 'w-10 h-10 text-sm';

  const initials = (name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-full object-cover border border-zinc-200 dark:border-zinc-800 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-gradient-to-br from-violet-600 to-blue-600 text-white font-semibold flex items-center justify-center shrink-0 select-none`}
      aria-hidden="true"
    >
      {initials || 'I'}
    </div>
  );
}
