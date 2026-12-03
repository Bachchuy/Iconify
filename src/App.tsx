import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  Camera,
  Compass,
  Flame,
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
  X,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  addPostComment,
  castOrUpdatePostVote,
  deleteOwnPost,
  ensureUserProfile,
  fetchActiveBattles,
  fetchCommunityPresets,
  fetchPostComments,
  fetchPublicPostsPage,
  fetchUserPrivateGenerations,
  fetchUserSocialState,
  incrementPresetUsage,
  submitModerationReport,
  toggleFollowUser,
  togglePostReaction,
  updateUserPrivatePrefs,
} from './lib/firestoreService';
import { DEFAULT_IMAGE_PROVIDER, type ImageProviderId, type ImageProviderStatus } from './shared/imageProviders';
import { fetchServerHealth, fetchUserQuota } from './lib/apiClient';
import {
  CHARACTER_PRESETS,
  getCharacterById,
  getDailyChallengeCharacter,
} from './features/character-library/registry';
import { DEMO_COMMENTS, DEMO_POSTS } from './utils/demoData';
import { computeLeaderboard, filterAndRankPosts } from './utils/iconifyLogic';
import { getT } from './utils/i18n';
import type {
  Battle,
  CharacterDNA,
  CommentItem,
  CommunityPreset,
  FeedTab,
  Language,
  NavSection,
  PostItem,
  PrivateGeneration,
  QuotaStatus,
  ReportReason,
  ThemeMode,
  UserProfile,
  VoteOption,
} from './types/iconify';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CharacterEmblem, UserAvatar } from './components/CharacterAvatar';
import { PostCard } from './components/PostCard';
import { TransformationStudio } from './components/TransformationStudio';
import { ExploreView } from './components/ExploreView';
import { LeaderboardView } from './components/LeaderboardView';
import { ProfileView } from './components/ProfileView';
import { ReportModal } from './components/ReportModal';
import { LiveCameraStudio } from './features/camera/LiveCameraStudio';
import { WorkshopView } from './features/community-workshop/WorkshopView';
import { CosplayArenaView } from './features/cosplay-arena/CosplayArenaView';

function IconifyApp() {
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem('iconify_lang');
    return saved === 'en' ? 'en' : 'vi';
  });

  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('iconify_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [section, setSection] = useState<NavSection>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (
        params.get('benchmark') === '1' ||
        params.get('lab') === '1' ||
        params.get('camera') === '1'
      ) {
        return 'camera';
      }
    }
    return 'home';
  });
  const [feedTab, setFeedTab] = useState<FeedTab>('for_you');
  const [activeCharacterFilter, setActiveCharacterFilter] = useState<string | null>(null);

  // Studio & Camera handoff state
  const [studioCharacterId, setStudioCharacterId] = useState<string>('satoru-gojo');
  const [studioPhotoDataUrl, setStudioPhotoDataUrl] = useState<string | null>(null);
  const [studioDna, setStudioDna] = useState<CharacterDNA | null>(null);
  const [activeCommunityPreset, setActiveCommunityPreset] = useState<CommunityPreset | null>(null);

  // Auth & User State
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [quota, setQuota] = useState<QuotaStatus | null>(null);
  const [localGuestGeneration, setLocalGuestGeneration] = useState(false);
  const [imageProvider,setImageProvider]=useState<ImageProviderId>(DEFAULT_IMAGE_PROVIDER);
  const [imageProviders,setImageProviders]=useState<ImageProviderStatus[]>([]);
  useEffect(() => { let active=true; void fetchServerHealth().then(h=>{ if(active){setLocalGuestGeneration(h.localGuestGeneration === true);setImageProviders(h.imageProviders??[]);setImageProvider(h.defaultImageProvider??DEFAULT_IMAGE_PROVIDER);} }).catch(()=>{}); return ()=>{active=false;}; }, []);
  useEffect(() => { if(!authReady || currentUser || !localGuestGeneration) return; let active=true; void fetchUserQuota(true).then(q=>{if(active)setQuota(q);}).catch(()=>{}); return ()=>{active=false;}; }, [authReady, currentUser, localGuestGeneration]);
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [votesByPost, setVotesByPost] = useState<Record<string, VoteOption>>({});
  const [reactedPostIds, setReactedPostIds] = useState<Set<string>>(new Set());
  const [userBattleVotes, setUserBattleVotes] = useState<Record<string, 'A' | 'B'>>({});
  const [privateGenerations, setPrivateGenerations] = useState<PrivateGeneration[]>([]);

  // Feed, Workshop Presets & Arena Battles Data State
  const [firestorePosts, setFirestorePosts] = useState<PostItem[]>([]);
  const [postsLoading, setPostsLoading] = useState(true);
  const [lastCursor, setLastCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMorePosts, setHasMorePosts] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [communityPresets, setCommunityPresets] = useState<CommunityPreset[]>([]);
  const [battles, setBattles] = useState<Battle[]>([]);

  // Comments cache per post
  const [commentsByPost, setCommentsByPost] = useState<Record<string, CommentItem[]>>(DEMO_COMMENTS);
  const [loadedCommentPosts, setLoadedCommentPosts] = useState<Set<string>>(
    new Set(Object.keys(DEMO_COMMENTS))
  );

  // Report modal & Toast
  const [reportingPost, setReportingPost] = useState<PostItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const t = getT(lang);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('iconify_theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem('iconify_lang', lang);
  }, [lang]);

  // Initial public feed, Workshop presets & Cosplay Arena battles load
  useEffect(() => {
    let active = true;
    setPostsLoading(true);
    Promise.all([
      fetchPublicPostsPage(20, null).catch(() => ({ posts: [], lastDoc: null, hasMore: false })),
      fetchCommunityPresets(40).catch(() => []),
      fetchActiveBattles(30).catch(() => []),
    ])
      .then(([postRes, presetList, battleList]) => {
        if (!active) return;
        setFirestorePosts(postRes.posts);
        setLastCursor(postRes.lastDoc);
        setHasMorePosts(postRes.hasMore);
        setCommunityPresets(presetList);
        setBattles(battleList);
      })
      .finally(() => {
        if (active) setPostsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setCurrentUser(null);
        setQuota(null);
        setBlockedUserIds([]);
        setFollowingIds(new Set());
        setVotesByPost({});
        setReactedPostIds(new Set());
        setUserBattleVotes({});
        setPrivateGenerations([]);
        setAuthReady(true);
        return;
      }

      try {
        const [{ profile, blockedUserIds: blocked }, social, gens, qStatus] = await Promise.all([
          ensureUserProfile(fbUser, { language: lang, theme }),
          fetchUserSocialState(fbUser.uid),
          fetchUserPrivateGenerations(fbUser.uid).catch(() => []),
          fetchUserQuota().catch(() => null),
        ]);
        setCurrentUser(profile);
        setBlockedUserIds(blocked);
        setFollowingIds(social.followingIds);
        setVotesByPost(social.votesByPost);
        setReactedPostIds(social.reactedPostIds);
        setUserBattleVotes(social.battleVotesById);
        setPrivateGenerations(gens);
        if (qStatus) setQuota(qStatus);
      } catch (err) {
        console.error('Auth bootstrap error:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Google sign-in failed:', err);
      showToast(
        lang === 'vi'
          ? 'Không thể hoàn tất đăng nhập Google. Vui lòng thử lại.'
          : 'Could not complete Google sign-in. Please try again.'
      );
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    showToast(lang === 'vi' ? 'Đã đăng xuất.' : 'Signed out.');
  };

  const allPosts = useMemo(() => {
    const map = new Map<string, PostItem>();
    for (const p of firestorePosts) map.set(p.id, p);
    for (const d of DEMO_POSTS) {
      if (!map.has(d.id)) map.set(d.id, d);
    }
    return Array.from(map.values());
  }, [firestorePosts]);

  const blockedSet = useMemo(() => new Set(blockedUserIds), [blockedUserIds]);

  const visibleFeedPosts = useMemo(
    () =>
      filterAndRankPosts(allPosts, {
        tab: feedTab,
        characterId: activeCharacterFilter,
        followingIds,
        blockedUserIds: blockedSet,
      }),
    [allPosts, feedTab, activeCharacterFilter, followingIds, blockedSet]
  );

  const postCountByCharacter = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of allPosts) {
      counts[p.characterId] = (counts[p.characterId] || 0) + 1;
    }
    return counts;
  }, [allPosts]);

  const eligibleArenaPosts = useMemo(
    () => firestorePosts.filter((p) => p.status === 'active' && p.arenaOptIn && !p.isDemo),
    [firestorePosts]
  );

  const topTodayMini = useMemo(
    () => computeLeaderboard(allPosts, { period: 'today' }).slice(0, 3),
    [allPosts]
  );

  const todayKey = new Date().toISOString().slice(0, 10);
  const dailyChallenge = getDailyChallengeCharacter(todayKey);

  const handleLoadMore = async () => {
    if (!lastCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchPublicPostsPage(20, lastCursor);
      setFirestorePosts((prev) => [...prev, ...res.posts]);
      setLastCursor(res.lastDoc);
      setHasMorePosts(res.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleTryInCamera = (characterId: string) => {
    setActiveCommunityPreset(null);
    setStudioCharacterId(characterId);
    setSection('camera');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTryFilter = (characterId: string) => {
    setActiveCommunityPreset(null);
    setStudioPhotoDataUrl(null);
    setStudioDna(null);
    setStudioCharacterId(characterId);
    setSection('create');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTryPresetInCamera = (preset: CommunityPreset) => {
    setActiveCommunityPreset(preset);
    setStudioCharacterId(preset.baseCharacterId);
    incrementPresetUsage(preset);
    setCommunityPresets((prev) =>
      prev.map((p) => (p.id === preset.id ? { ...p, usageCount: p.usageCount + 1 } : p))
    );
    setSection('camera');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTryPresetInAiStudio = (preset: CommunityPreset) => {
    setActiveCommunityPreset(preset);
    setStudioCharacterId(preset.baseCharacterId);
    setStudioDna(preset.dnaConfig);
    incrementPresetUsage(preset);
    setCommunityPresets((prev) =>
      prev.map((p) => (p.id === preset.id ? { ...p, usageCount: p.usageCount + 1 } : p))
    );
    setSection('create');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFilterByCharacter = (characterId: string) => {
    setActiveCharacterFilter(characterId);
    setSection('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleVote = async (post: PostItem, option: VoteOption) => {
    if (!currentUser) {
      showToast(t.feed.signInToInteract);
      handleSignIn();
      return;
    }
    if (post.isDemo) {
      showToast(
        lang === 'vi'
          ? 'Đây là bài đăng mẫu (Demo). Hãy đăng bài thật từ Camera AR hoặc AI Studio để cộng đồng bình chọn!'
          : 'This is a demo showcase post. Publish a real transformation to cast persistent votes!'
      );
      return;
    }
    const prevVote = votesByPost[post.id] || null;
    if (prevVote === option) return;

    try {
      const res = await castOrUpdatePostVote(post, currentUser.uid, prevVote, option);
      if (res) {
        setVotesByPost((prev) => ({ ...prev, [post.id]: option }));
        setFirestorePosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? { ...p, voteCounts: res.voteCounts, votesTotal: res.votesTotal }
              : p
          )
        );
      }
    } catch {
      showToast(lang === 'vi' ? 'Không thể lưu bình chọn lúc này.' : 'Unable to save vote right now.');
    }
  };

  const handleReact = async (post: PostItem) => {
    if (!currentUser) {
      showToast(t.feed.signInToInteract);
      handleSignIn();
      return;
    }
    if (post.isDemo) {
      showToast(
        lang === 'vi'
          ? 'Bài đăng mẫu chỉ dùng để minh họa giao diện.'
          : 'Demo showcase posts are read-only previews.'
      );
      return;
    }
    const reacted = reactedPostIds.has(post.id);
    try {
      const nextCount = await togglePostReaction(post, currentUser.uid, reacted);
      setReactedPostIds((prev) => {
        const next = new Set(prev);
        if (reacted) next.delete(post.id);
        else next.add(post.id);
        return next;
      });
      setFirestorePosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, reactionsCount: nextCount } : p))
      );
    } catch {
      showToast(lang === 'vi' ? 'Không thể cập nhật lượt thích.' : 'Could not update reaction.');
    }
  };

  const handleLoadComments = async (postId: string) => {
    if (postId.startsWith('demo-')) return;
    try {
      const list = await fetchPostComments(postId);
      setCommentsByPost((prev) => ({ ...prev, [postId]: list }));
      setLoadedCommentPosts((prev) => new Set(prev).add(postId));
    } catch {
      // Handled via structured error log
    }
  };

  const handleAddComment = async (post: PostItem, text: string) => {
    if (!currentUser) {
      showToast(t.feed.signInToInteract);
      handleSignIn();
      return;
    }
    if (post.isDemo) {
      showToast(
        lang === 'vi'
          ? 'Bài đăng mẫu không lưu bình luận. Hãy bình luận trên bài đăng thật của cộng đồng!'
          : 'Demo posts are read-only previews. Comment on real community posts!'
      );
      return;
    }
    const created = await addPostComment(post, currentUser, text);
    setCommentsByPost((prev) => ({
      ...prev,
      [post.id]: [...(prev[post.id] || []), created],
    }));
    setFirestorePosts((prev) =>
      prev.map((p) => (p.id === post.id ? { ...p, commentsCount: p.commentsCount + 1 } : p))
    );
  };

  const handleFollowToggle = async (authorId: string) => {
    if (!currentUser) {
      showToast(t.feed.signInToInteract);
      handleSignIn();
      return;
    }
    const currently = followingIds.has(authorId);
    const nextState = await toggleFollowUser(currentUser, authorId, currently);
    setFollowingIds((prev) => {
      const next = new Set(prev);
      if (nextState) next.add(authorId);
      else next.delete(authorId);
      return next;
    });
    setCurrentUser((prev) =>
      prev
        ? {
            ...prev,
            followingCount: Math.max(0, prev.followingCount + (nextState ? 1 : -1)),
          }
        : null
    );
  };

  const handleDeletePost = async (post: PostItem) => {
    if (!currentUser || post.authorId !== currentUser.uid) return;
    await deleteOwnPost(post.id, currentUser);
    setFirestorePosts((prev) => prev.filter((p) => p.id !== post.id));
    setCurrentUser((prev) =>
      prev ? { ...prev, postsCount: Math.max(0, prev.postsCount - 1) } : null
    );
    showToast(lang === 'vi' ? 'Đã xóa bài viết.' : 'Post deleted.');
  };

  const handleBlockUser = async (authorId: string, authorName: string) => {
    if (!currentUser) {
      handleSignIn();
      return;
    }
    if (blockedUserIds.includes(authorId)) return;
    const next = [...blockedUserIds, authorId];
    setBlockedUserIds(next);
    await updateUserPrivatePrefs(currentUser.uid, { blockedUserIds: next });
    showToast(`${t.moderation.blockedToast} (${authorName})`);
  };

  const handleUnblockUser = async (targetId: string) => {
    if (!currentUser) return;
    const next = blockedUserIds.filter((id) => id !== targetId);
    setBlockedUserIds(next);
    await updateUserPrivatePrefs(currentUser.uid, { blockedUserIds: next });
  };

  const handleReportSubmit = async (reason: ReportReason, details: string) => {
    if (!currentUser || !reportingPost) {
      handleSignIn();
      return;
    }
    await submitModerationReport({
      reporterId: currentUser.uid,
      targetType: 'post',
      targetId: reportingPost.id,
      reason,
      details,
    });
    showToast(t.moderation.submitted);
  };

  const handleSharePost = (post: PostItem) => {
    const shareUrl = `${window.location.origin}/?post=${encodeURIComponent(post.id)}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shareUrl).catch(() => {});
    }
    showToast(t.actions.copied);
  };

  const desktopNavItems: {
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'camera', label: t.nav.camera, icon: Camera },
    { id: 'explore', label: t.nav.explore, icon: Compass },
    { id: 'create', label: t.nav.create, icon: PlusSquare },
    { id: 'workshop', label: t.nav.workshop, icon: Layers },
    { id: 'arena', label: t.nav.arena, icon: Swords },
    { id: 'leaderboard', label: t.nav.leaderboard, icon: Trophy },
    { id: 'profile', label: t.nav.profile, icon: UserIcon },
  ];

  // Mobile bottom nav stays crisp at 5 primary tabs (zero clutter)
  const mobileNavItems: {
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'explore', label: t.nav.explore, icon: Compass },
    { id: 'camera', label: t.nav.camera, icon: Camera },
    { id: 'arena', label: t.nav.arena, icon: Swords },
    { id: 'profile', label: t.nav.profile, icon: UserIcon },
  ];

  const feedTabs: { id: FeedTab; label: string }[] = [
    { id: 'for_you', label: t.tabs.for_you },
    { id: 'following', label: t.tabs.following },
    { id: 'trending', label: t.tabs.trending },
    { id: 'latest', label: t.tabs.latest },
    { id: 'anime', label: t.tabs.anime },
    { id: 'gaming', label: t.tabs.gaming },
    { id: 'historical', label: t.tabs.historical },
    { id: 'original', label: t.tabs.original },
    { id: 'presets', label: t.tabs.presets },
  ];

  const activeCharPreset = activeCharacterFilter ? getCharacterById(activeCharacterFilter) : null;
  const ownPublishedPosts = useMemo(
    () => (currentUser ? firestorePosts.filter((p) => p.authorId === currentUser.uid) : []),
    [firestorePosts, currentUser]
  );

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50 transition-colors">
      {/* Mobile Compact Sticky Top Bar (52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] px-3.5 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md border-b border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setSection('home')}
          className="font-display text-xl font-bold tracking-tight bg-gradient-to-r from-violet-600 to-blue-600 bg-clip-text text-transparent whitespace-nowrap shrink-0"
        >
          Iconify
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSection('create')}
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
            onClick={() => setSection('workshop')}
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
            onClick={() => setLang((l) => (l === 'vi' ? 'en' : 'vi'))}
            aria-label={lang === 'vi' ? 'Switch to English' : 'Chuyển sang Tiếng Việt'}
            className="min-w-[36px] min-h-[36px] rounded-xl text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center"
          >
            {lang.toUpperCase()}
          </button>
          <button
            type="button"
            onClick={() => setTheme((m) => (m === 'light' ? 'dark' : 'light'))}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="min-w-[36px] min-h-[36px] rounded-xl text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Desktop Shell */}
      <div className="max-w-[1400px] mx-auto px-4 lg:px-6 flex gap-6 xl:gap-8">
        {/* Left Sticky Sidebar (Desktop) */}
        <aside className="hidden lg:flex flex-col justify-between w-60 xl:w-64 shrink-0 sticky top-0 h-screen py-5">
          <div className="space-y-5 overflow-y-auto pr-1">
            <div className="px-2 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setSection('home');
                  setActiveCharacterFilter(null);
                }}
                className="font-display text-2xl font-bold tracking-tight bg-gradient-to-r from-violet-600 to-blue-600 bg-clip-text text-transparent"
              >
                Iconify
              </button>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{t.slogan}</p>
            </div>

            <button
              type="button"
              onClick={() => setSection('camera')}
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
                    onClick={() => setSection(item.id)}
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
                onClick={() => setLang((l) => (l === 'vi' ? 'en' : 'vi'))}
                className="flex-1 min-h-[38px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 flex items-center justify-center gap-1.5 transition-colors"
              >
                <Globe className="w-3.5 h-3.5" />
                {lang === 'vi' ? 'Tiếng Việt' : 'English'}
              </button>
              <button
                type="button"
                onClick={() => setTheme((m) => (m === 'light' ? 'dark' : 'light'))}
                aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
                className="min-w-[40px] min-h-[38px] rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 flex items-center justify-center transition-colors"
              >
                {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              </button>
            </div>

            {currentUser ? (
              <button
                type="button"
                onClick={() => setSection('profile')}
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
                onClick={handleSignIn}
                disabled={!authReady}
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-bold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
              >
                <LogIn className="w-4 h-4" />
                {t.actions.signIn}
              </button>
            )}
          </div>
        </aside>

        {/* Central Main Workspace */}
        <main className="flex-1 min-w-0 py-5 lg:py-6 pb-24 lg:pb-12">
          {section === 'camera' && (
            <LiveCameraStudio
              lang={lang}
              initialCharacterId={studioCharacterId}
              initialCommunityPreset={activeCommunityPreset}
              currentUser={currentUser}
              quota={quota}
              localGuestGeneration={localGuestGeneration}
              imageProvider={imageProvider}
              imageProviders={imageProviders}
              onImageProviderChange={setImageProvider}
              onQuotaChange={setQuota}
              onRequireSignIn={handleSignIn}
              onPostPublished={(post) => {
                setFirestorePosts((prev) => [post, ...prev]);
                setCurrentUser((prev) =>
                  prev ? { ...prev, postsCount: prev.postsCount + 1 } : null
                );
                setSection('home');
                setFeedTab('latest');
                showToast(
                  lang === 'vi'
                    ? 'Đã đăng tác phẩm lên cộng đồng!'
                    : 'Published to the community feed!'
                );
              }}
              onPrivateSaved={(gen) => {
                setPrivateGenerations((prev) => [gen, ...prev]);
              }}
              onSendToAiStudio={(photoDataUrl, charId, dna) => {
                setStudioPhotoDataUrl(photoDataUrl);
                setStudioCharacterId(charId);
                setStudioDna(dna);
                setSection('create');
              }}
              onOpenAiStudio={() => setSection('create')}
              onNotify={showToast}
            />
          )}

          {section === 'home' && (
            <div className="max-w-[660px] mx-auto space-y-5">
              {/* Compact Live Camera Quick Launch Banner */}
              <div className="rounded-2xl bg-gradient-to-r from-violet-600 to-blue-600 text-white p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">
                    {lang === 'vi' ? 'Iconify 2.0 · Live Camera AR' : 'Iconify 2.0 · Live AR Camera'}
                  </div>
                  <p className="text-xs text-violet-100 truncate">
                    {lang === 'vi'
                      ? 'Thử Gojo, Luffy, Cổ phục Việt, Einstein thời gian thực ngay trên camera.'
                      : 'Try Gojo, Luffy, Samurai & Einstein live on your camera.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSection('camera')}
                  className="min-h-[40px] px-4 rounded-xl bg-white text-violet-700 hover:bg-violet-50 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Camera className="w-4 h-4" />
                  {lang === 'vi' ? 'Mở Camera' : 'Open AR'}
                </button>
              </div>

              {/* Extended Feed Tabs */}
              <div className="border-b border-zinc-200/80 dark:border-zinc-800/80 pb-3 overflow-x-auto sm:overflow-visible">
                <div role="tablist" aria-label="Feed tabs" className="flex items-center gap-1.5 w-max sm:w-auto sm:flex-wrap">
                  {feedTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={feedTab === tab.id}
                      onClick={() => setFeedTab(tab.id)}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        feedTab === tab.id
                          ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                          : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Active Character Filter Notice */}
              {activeCharPreset && (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-violet-50 dark:bg-violet-950/35 border border-violet-200 dark:border-violet-800/70 px-4 py-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-zinc-600 dark:text-zinc-300">
                      {lang === 'vi' ? 'Đang lọc theo:' : 'Filtered by:'}
                    </span>
                    <span className="font-bold text-violet-700 dark:text-violet-300">
                      {activeCharPreset.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleTryInCamera(activeCharPreset.id)}
                      className="font-semibold text-violet-700 dark:text-violet-300 hover:underline"
                    >
                      {t.actions.tryLiveAr}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveCharacterFilter(null)}
                      aria-label={t.actions.clearFilter}
                      className="p-1 rounded-lg hover:bg-violet-200/60 dark:hover:bg-violet-900"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Feed Cards / Loading Skeletons / Empty States */}
              {postsLoading ? (
                <div className="space-y-5" aria-busy="true">
                  {[1, 2].map((n) => (
                    <div
                      key={n}
                      className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 space-y-4 animate-pulse"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-zinc-200 dark:bg-zinc-800" />
                        <div className="space-y-2 flex-1">
                          <div className="h-3.5 w-32 rounded bg-zinc-200 dark:bg-zinc-800" />
                          <div className="h-2.5 w-24 rounded bg-zinc-200 dark:bg-zinc-800" />
                        </div>
                      </div>
                      <div className="aspect-[3/4] rounded-2xl bg-zinc-200 dark:bg-zinc-800" />
                    </div>
                  ))}
                </div>
              ) : visibleFeedPosts.length === 0 ? (
                <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-10 text-center space-y-4">
                  <Sparkles className="w-8 h-8 mx-auto text-violet-600 dark:text-violet-400" />
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-sm mx-auto">
                    {feedTab === 'following' ? t.feed.emptyFollowing : t.feed.emptyFilter}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        feedTab === 'following' ? setFeedTab('for_you') : setSection('camera')
                      }
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold"
                    >
                      {feedTab === 'following' ? t.tabs.for_you : t.actions.createLook}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {visibleFeedPosts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      lang={lang}
                      currentUserId={currentUser?.uid || null}
                      userVote={votesByPost[post.id] || null}
                      userReacted={reactedPostIds.has(post.id)}
                      isFollowingAuthor={followingIds.has(post.authorId)}
                      comments={commentsByPost[post.id] || []}
                      commentsLoaded={loadedCommentPosts.has(post.id)}
                      onLoadComments={handleLoadComments}
                      onVote={handleVote}
                      onReact={handleReact}
                      onAddComment={handleAddComment}
                      onFollowToggle={handleFollowToggle}
                      onTryFilter={handleTryFilter}
                      onTryInCamera={handleTryInCamera}
                      onFilterByCharacter={handleFilterByCharacter}
                      onReportPost={(p) => setReportingPost(p)}
                      onBlockUser={handleBlockUser}
                      onDeletePost={handleDeletePost}
                      onShare={handleSharePost}
                    />
                  ))}

                  {hasMorePosts && (
                    <button
                      type="button"
                      onClick={handleLoadMore}
                      disabled={loadingMore}
                      className="w-full min-h-[44px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm font-semibold text-zinc-700 dark:text-zinc-200 transition-colors"
                    >
                      {loadingMore ? '...' : t.actions.loadMore}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {section === 'explore' && (
            <ExploreView
              lang={lang}
              posts={allPosts}
              postCountByCharacter={postCountByCharacter}
              onTryInCamera={handleTryInCamera}
              onTryFilter={handleTryFilter}
              onBrowseCharacterFeed={handleFilterByCharacter}
              onOpenWorkshop={() => setSection('workshop')}
            />
          )}

          {section === 'create' && (
            <TransformationStudio
              lang={lang}
              initialCharacterId={studioCharacterId}
              initialPhotoDataUrl={studioPhotoDataUrl}
              initialDna={studioDna}
              initialCommunityPreset={activeCommunityPreset}
              currentUser={currentUser}
              quota={quota}
              localGuestGeneration={localGuestGeneration}
              imageProvider={imageProvider}
              imageProviders={imageProviders}
              onImageProviderChange={setImageProvider}
              onQuotaChange={setQuota}
              onRequireSignIn={handleSignIn}
              onPostPublished={(post) => {
                setFirestorePosts((prev) => [post, ...prev]);
                setCurrentUser((prev) =>
                  prev ? { ...prev, postsCount: prev.postsCount + 1 } : null
                );
                setSection('home');
                setFeedTab('latest');
                showToast(
                  lang === 'vi'
                    ? 'Đã đăng bài biến hóa lên cộng đồng!'
                    : 'Published to the community feed!'
                );
              }}
              onPrivateSaved={(gen) => {
                setPrivateGenerations((prev) => [gen, ...prev]);
              }}
              onOpenLiveCamera={handleTryInCamera}
              onNotify={showToast}
            />
          )}

          {section === 'workshop' && (
            <WorkshopView
              lang={lang}
              currentUser={currentUser}
              presets={communityPresets}
              onRequireSignIn={handleSignIn}
              onPresetCreated={(created) => {
                setCommunityPresets((prev) => {
                  const updated = prev.map((p) =>
                    created.parentPresetId && p.id === created.parentPresetId
                      ? { ...p, remixCount: p.remixCount + 1 }
                      : p
                  );
                  return [created, ...updated];
                });
              }}
              onTryPresetInCamera={handleTryPresetInCamera}
              onTryPresetInAiStudio={handleTryPresetInAiStudio}
              onNotify={showToast}
            />
          )}

          {section === 'arena' && (
            <CosplayArenaView
              lang={lang}
              currentUser={currentUser}
              battles={battles}
              eligibleOptInPosts={eligibleArenaPosts}
              userBattleVotes={userBattleVotes}
              onRequireSignIn={handleSignIn}
              onBattleCreated={(battle) => setBattles((prev) => [battle, ...prev])}
              onBattleVoted={(battleId, choice, counts) => {
                setUserBattleVotes((prev) => ({ ...prev, [battleId]: choice }));
                setBattles((prev) =>
                  prev.map((b) => (b.id === battleId ? { ...b, ...counts } : b))
                );
              }}
              onOpenCamera={() => setSection('camera')}
              onNotify={showToast}
            />
          )}

          {section === 'leaderboard' && (
            <LeaderboardView lang={lang} posts={allPosts} onTryFilter={handleTryInCamera} />
          )}

          {section === 'profile' && (
            <ProfileView
              lang={lang}
              currentUser={currentUser}
              userPosts={ownPublishedPosts}
              privateGenerations={privateGenerations}
              blockedUserIds={blockedUserIds}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onProfileUpdated={(patch) =>
                setCurrentUser((prev) => (prev ? { ...prev, ...patch } : null))
              }
              onDeletePost={handleDeletePost}
              onPrivateDeleted={(genId) =>
                setPrivateGenerations((prev) => prev.filter((g) => g.id !== genId))
              }
              onUnblockUser={handleUnblockUser}
              onOpenStudio={() => setSection('camera')}
            />
          )}
        </main>

        {/* Right Panel: Daily Challenge, Trending Multiverse & Top Today (Desktop Home Only) */}
        {section === 'home' && (
          <aside className="hidden xl:block w-80 shrink-0 py-6">
            <div className="sticky top-6 space-y-5">
              {/* Daily Challenge Card */}
              <div className="rounded-2xl bg-gradient-to-br from-violet-600 to-blue-600 text-white p-5 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-100">
                  <Flame className="w-4 h-4" />
                  <span>{t.explore.dailyChallenge}</span>
                </div>
                <div>
                  <h2 className="text-lg font-bold">{dailyChallenge.name}</h2>
                  <p className="text-xs text-violet-100/90 mt-1">
                    {lang === 'vi' ? dailyChallenge.shortTagVi : dailyChallenge.shortTagEn}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleTryInCamera(dailyChallenge.id)}
                  className="w-full min-h-[40px] rounded-xl bg-white text-violet-700 hover:bg-violet-50 text-xs font-bold transition-colors"
                >
                  {t.explore.tryChallenge}
                </button>
              </div>

              {/* Trending Multiverse Filters */}
              <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                    {t.explore.trendingFilters}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSection('explore')}
                    className="text-xs font-semibold text-violet-600 dark:text-violet-400 hover:underline"
                  >
                    {lang === 'vi' ? 'Xem tất cả' : 'See all'}
                  </button>
                </div>

                <ul className="space-y-1.5">
                  {['satoru-gojo', 'monkey-d-luffy', 'vietnamese-imperial', 'albert-einstein', 'cyberpunk-runner', 'salvador-dali']
                    .map((id) => getCharacterById(id))
                    .filter((p): p is NonNullable<typeof p> => Boolean(p))
                    .map((preset) => (
                      <li key={preset.id}>
                        <button
                          type="button"
                          onClick={() => handleTryInCamera(preset.id)}
                          className="w-full p-2 rounded-xl flex items-center gap-2.5 text-left hover:bg-zinc-100/80 dark:hover:bg-zinc-800/70 transition-colors"
                        >
                          <CharacterEmblem characterId={preset.id} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                              {preset.name}
                            </div>
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                              {lang === 'vi' ? preset.shortTagVi : preset.shortTagEn}
                            </div>
                          </div>
                        </button>
                      </li>
                    ))}
                </ul>
              </div>

              {/* Top Today Mini Leaderboard */}
              <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
                    {t.leaderboard.topTodayWidget}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSection('leaderboard')}
                    className="text-xs font-semibold text-violet-600 dark:text-violet-400 hover:underline"
                  >
                    {t.nav.leaderboard}
                  </button>
                </div>

                <ol className="space-y-2.5">
                  {topTodayMini.map((p, idx) => (
                    <li key={p.id} className="flex items-center gap-2.5">
                      <span className="w-5 text-xs font-mono-tabular font-bold text-zinc-400">
                        {idx + 1}.
                      </span>
                      <UserAvatar src={p.authorAvatarUrl} name={p.authorDisplayName} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {p.authorDisplayName}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {p.characterName}
                        </div>
                      </div>
                      <span className="text-xs font-mono-tabular font-semibold text-violet-600 dark:text-violet-400">
                        {p.votesTotal}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (60px, 5 tabs) */}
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
              onClick={() => setSection(item.id)}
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

      {/* Moderation Report Modal */}
      <ReportModal
        open={Boolean(reportingPost)}
        lang={lang}
        targetLabel={
          reportingPost ? `${reportingPost.authorDisplayName} · ${reportingPost.characterName}` : ''
        }
        onClose={() => setReportingPost(null)}
        onSubmit={handleReportSubmit}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-semibold shadow-lg max-w-[90vw] text-center"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <IconifyApp />
    </ErrorBoundary>
  );
}
