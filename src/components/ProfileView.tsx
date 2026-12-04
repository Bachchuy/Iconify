import React, { useEffect, useState } from 'react';
import { Ban, Edit3, Lock, LogIn, LogOut, Sparkles, Trash2 } from 'lucide-react';
import type { Language, PostItem, PrivateGeneration, UserProfile } from '../types/iconify';
import { getT } from '../utils/i18n';
import { deletePrivateMedia, fetchPrivateMediaBlobUrl } from '../lib/apiClient';
import { deletePrivateGenerationRecord, updateUserProfileInfo } from '../lib/firestoreService';
import { sanitizeUsername } from '../utils/iconifyLogic';
import { SafeImage, UserAvatar } from './CharacterAvatar';

interface ProfileViewProps {
  lang: Language;
  currentUser: UserProfile | null;
  userPosts: PostItem[];
  privateGenerations: PrivateGeneration[];
  blockedUserIds: string[];
  onSignIn: () => void;
  onSignOut: () => void;
  onProfileUpdated: (updated: Partial<UserProfile>) => void;
  onDeletePost: (post: PostItem) => void;
  onPrivateDeleted: (genId: string) => void;
  onUnblockUser: (targetId: string) => void;
  onOpenStudio: () => void;
}

function PrivateGenerationTile({
  gen,
  lang,
  onDelete,
}: {
  gen: PrivateGeneration;
  lang: Language;
  onDelete: (gen: PrivateGeneration) => void;
}) {
  const [blobUrl, setBlobUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    let createdUrl = '';
    if (gen.imageUrl.startsWith('/api/media/private/')) {
      fetchPrivateMediaBlobUrl(gen.imageUrl)
        .then((url) => {
          if (!active) {
            URL.revokeObjectURL(url);
            return;
          }
          createdUrl = url;
          setBlobUrl(url);
        })
        .catch(() => {});
    } else {
      setBlobUrl(gen.imageUrl);
    }
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [gen.imageUrl]);

  return (
    <div className="rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
      <div className="aspect-[3/4] relative bg-zinc-100 dark:bg-zinc-950">
        <SafeImage src={blobUrl} alt={gen.characterName} className="w-full h-full object-cover" />
        <button
          type="button"
          onClick={() => onDelete(gen)}
          aria-label={lang === 'vi' ? 'Xóa ảnh riêng tư' : 'Delete private generation'}
          className="absolute top-2.5 right-2.5 w-9 h-9 rounded-xl bg-black/65 hover:bg-rose-600 text-white flex items-center justify-center transition-colors"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
      <div className="p-3 flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
          {gen.characterName}
        </span>
        <span className="text-zinc-500 dark:text-zinc-400 flex items-center gap-1 shrink-0">
          <Lock className="w-3 h-3" />
          {lang === 'vi' ? 'Riêng tư' : 'Private'}
        </span>
      </div>
    </div>
  );
}

export function ProfileView({
  lang,
  currentUser,
  userPosts,
  privateGenerations,
  blockedUserIds,
  onSignIn,
  onSignOut,
  onProfileUpdated,
  onDeletePost,
  onPrivateDeleted,
  onUnblockUser,
  onOpenStudio,
}: ProfileViewProps) {
  const t = getT(lang);
  const [activeTab, setActiveTab] = useState<'published' | 'private'>('published');
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState(currentUser?.displayName || '');
  const [username, setUsername] = useState(currentUser?.username || '');
  const [bio, setBio] = useState(currentUser?.bio || '');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (currentUser) {
      setDisplayName(currentUser.displayName);
      setUsername(currentUser.username);
      setBio(currentUser.bio);
    }
  }, [currentUser]);

  if (!currentUser) {
    return (
      <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-8 sm:p-10 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 mx-auto flex items-center justify-center">
          <Sparkles className="w-7 h-7" />
        </div>
        <h1 className="text-2xl font-bold text-zinc-950 dark:text-zinc-50">
          {t.profile.signInPromptTitle}
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">
          {t.profile.signInPromptDesc}
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="min-h-[46px] px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors"
        >
          <LogIn className="w-4 h-4" />
          {t.actions.signIn}
        </button>
      </section>
    );
  }

  const totalReactions = userPosts.reduce((s, p) => s + p.reactionsCount, 0);
  const totalVotes = userPosts.reduce((s, p) => s + p.votesTotal, 0);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      const cleanName = displayName.trim().slice(0, 64) || currentUser.displayName;
      const cleanUsername = sanitizeUsername(username);
      const cleanBio = bio.trim().slice(0, 240);
      await updateUserProfileInfo(currentUser.uid, {
        displayName: cleanName,
        username: cleanUsername,
        bio: cleanBio,
      });
      onProfileUpdated({
        displayName: cleanName,
        username: cleanUsername,
        bio: cleanBio,
      });
      setEditing(false);
    } catch {
      setSaveError(
        lang === 'vi'
          ? 'Không thể lưu hồ sơ lúc này. Vui lòng thử lại.'
          : 'Unable to save profile right now. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePrivate = async (gen: PrivateGeneration) => {
    try {
      await deletePrivateGenerationRecord(gen.id);
      if (gen.imageUrl.startsWith('/api/media/private/')) {
        await deletePrivateMedia(gen.imageUrl).catch(() => {});
      }
      onPrivateDeleted(gen.id);
    } catch {
      // Keep tile intact if deletion failed
    }
  };

  return (
    <section className="space-y-6" aria-labelledby="profile-heading">
      {/* Profile Card */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <UserAvatar src={currentUser.avatarUrl} name={currentUser.displayName} size="lg" />
            <div className="min-w-0 space-y-1">
              <h1
                id="profile-heading"
                className="text-xl sm:text-2xl font-bold text-zinc-950 dark:text-zinc-50 truncate"
              >
                {currentUser.displayName}
              </h1>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">@{currentUser.username}</p>
              {currentUser.bio && (
                <p className="text-sm text-zinc-700 dark:text-zinc-300 max-w-md pt-1">
                  {currentUser.bio}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 transition-colors"
            >
              <Edit3 className="w-3.5 h-3.5" />
              {t.actions.editProfile}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-rose-600 hover:border-rose-300 flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t.actions.signOut}
            </button>
          </div>
        </div>

        {/* Inline Edit Form */}
        {editing && (
          <form
            onSubmit={handleSaveProfile}
            className="pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="edit-display-name" className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {t.profile.displayNameLabel}
                </label>
                <input
                  id="edit-display-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={64}
                  required
                  className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="edit-username" className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                  {t.profile.usernameLabel}
                </label>
                <input
                  id="edit-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  maxLength={32}
                  required
                  className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-bio" className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                {t.profile.bioLabel}
              </label>
              <textarea
                id="edit-bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                maxLength={240}
                rows={2}
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-sm"
              />
            </div>
            {saveError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">
                {saveError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                {t.actions.cancel}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold"
              >
                {t.actions.save}
              </button>
            </div>
          </form>
        )}

        {/* Stats Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
          {[
            { label: t.profile.followers, value: currentUser.followersCount },
            { label: t.profile.following, value: currentUser.followingCount },
            { label: t.profile.reactions, value: totalReactions },
            { label: t.profile.votes, value: totalVotes },
          ].map((stat) => (
            <div key={stat.label} className="space-y-0.5">
              <div className="text-xl font-bold font-mono-tabular text-zinc-950 dark:text-zinc-50">
                {stat.value}
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">{stat.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Tabs: Published vs Private Saved */}
      <div className="flex items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('published')}
          className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-colors ${
            activeTab === 'published'
              ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          {t.profile.publishedTab} ({userPosts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('private')}
          className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
            activeTab === 'private'
              ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Lock className="w-3.5 h-3.5" />
          {t.profile.privateTab} ({privateGenerations.length})
        </button>
      </div>

      {activeTab === 'published' ? (
        userPosts.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-10 text-center space-y-3">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">{t.profile.emptyPublished}</p>
            <button
              type="button"
              onClick={onOpenStudio}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {t.actions.createLook}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {userPosts.map((post) => (
              <div
                key={post.id}
                className="rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
              >
                <div className="aspect-[3/4] relative bg-zinc-100 dark:bg-zinc-950">
                  <SafeImage
                    src={post.imageUrl}
                    alt={post.characterName}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => onDeletePost(post)}
                    aria-label={t.actions.delete}
                    className="absolute top-2.5 right-2.5 w-9 h-9 rounded-xl bg-black/65 hover:bg-rose-600 text-white flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="p-3 space-y-1">
                  <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {post.characterName}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono-tabular">
                    {post.reactionsCount} {t.profile.reactions} · {post.votesTotal} {t.profile.votes}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
            {t.profile.privateNotice}
          </p>
          {privateGenerations.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-10 text-center">
              <p className="text-sm text-zinc-500 dark:text-zinc-400">{t.profile.emptyPrivate}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {privateGenerations.map((gen) => (
                <PrivateGenerationTile
                  key={gen.id}
                  gen={gen}
                  lang={lang}
                  onDelete={handleDeletePrivate}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Blocked Accounts Management */}
      {blockedUserIds.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-5 space-y-3">
          <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Ban className="w-4 h-4 text-zinc-500" />
            {t.profile.blockedTitle} ({blockedUserIds.length})
          </h2>
          <ul className="space-y-2">
            {blockedUserIds.map((uid) => (
              <li
                key={uid}
                className="flex items-center justify-between text-xs py-1.5 border-b last:border-b-0 border-zinc-100 dark:border-zinc-800"
              >
                <span className="font-mono text-zinc-600 dark:text-zinc-400">{uid}</span>
                <button
                  type="button"
                  onClick={() => onUnblockUser(uid)}
                  className="text-violet-600 dark:text-violet-400 font-semibold hover:underline"
                >
                  {t.actions.unblock}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
