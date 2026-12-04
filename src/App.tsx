import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { Camera, Sparkles, X } from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  addPostComment,
  castOrUpdatePostVote,
  deleteOwnPost,
  ensureUserProfile,
  fetchActiveBattles,
  fetchCommunityPresets,
  fetchPostById,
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
import { deletePublicMedia, fetchServerHealth, fetchUserQuota } from './lib/apiClient';
import {
  CHARACTER_PRESETS,
  getCharacterById,
  getDailyChallengeCharacter,
} from './features/character-library/registry';
import { DEMO_COMMENTS, DEMO_POSTS } from './utils/demoData';
import {
  computeLeaderboard,
  filterAndRankPosts,
  parseSharedPostId,
  pinFocusedPost,
} from './utils/iconifyLogic';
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
import { DesktopLeftSidebar, MobileBottomNav, MobileTopBar } from './components/AppNavigation';
import { HomeRightSidebar } from './components/HomeRightSidebar';
import { PostCard } from './components/PostCard';
import { ReportModal } from './components/ReportModal';

const TransformationStudio = lazy(() =>
  import('./components/TransformationStudio').then((m) => ({ default: m.TransformationStudio }))
);
const ExploreView = lazy(() =>
  import('./components/ExploreView').then((m) => ({ default: m.ExploreView }))
);
const LeaderboardView = lazy(() =>
  import('./components/LeaderboardView').then((m) => ({ default: m.LeaderboardView }))
);
const ProfileView = lazy(() =>
  import('./components/ProfileView').then((m) => ({ default: m.ProfileView }))
);
const LiveCameraStudio = lazy(() =>
  import('./features/camera/LiveCameraStudio').then((m) => ({ default: m.LiveCameraStudio }))
);
const WorkshopView = lazy(() =>
  import('./features/community-workshop/WorkshopView').then((m) => ({ default: m.WorkshopView }))
);
const CosplayArenaView = lazy(() =>
  import('./features/cosplay-arena/CosplayArenaView').then((m) => ({ default: m.CosplayArenaView }))
);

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
  const [focusedPostId, setFocusedPostId] = useState<string | null>(() =>
    typeof window !== 'undefined' ? parseSharedPostId(window.location.search) : null
  );
  const fetchedSharedRef = useRef<string | null>(null);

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

  const clearFocusedPost = useCallback(() => {
    setFocusedPostId(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('post')) {
        url.searchParams.delete('post');
        const nextUrl = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    }
  }, []);

  useEffect(() => {
    if (!focusedPostId) return;
    if (DEMO_POSTS.some((p) => p.id === focusedPostId)) return;
    if (fetchedSharedRef.current === focusedPostId) return;
    fetchedSharedRef.current = focusedPostId;

    let active = true;
    fetchPostById(focusedPostId)
      .then((post) => {
        if (!active) return;
        if (post) {
          setFirestorePosts((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
        } else {
          setFocusedPostId(null);
          showToast(
            lang === 'vi'
              ? 'Bài viết được chia sẻ không tồn tại hoặc đã bị xóa.'
              : 'The shared post could not be found or was deleted.'
          );
        }
      })
      .catch(() => {
        if (!active) return;
        setFocusedPostId(null);
        showToast(
          lang === 'vi'
            ? 'Bài viết được chia sẻ không tồn tại hoặc đã bị xóa.'
            : 'The shared post could not be found or was deleted.'
        );
      });

    return () => {
      active = false;
    };
  }, [focusedPostId, lang, showToast]);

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

  const displayedFeedPosts = useMemo(() => {
    if (!focusedPostId) return visibleFeedPosts;
    const target = allPosts.find(
      (p) => p.id === focusedPostId && p.status === 'active' && !blockedSet.has(p.authorId)
    );
    if (!target) return visibleFeedPosts;
    if (visibleFeedPosts.some((p) => p.id === focusedPostId)) {
      return pinFocusedPost(visibleFeedPosts, focusedPostId);
    }
    return [target, ...visibleFeedPosts];
  }, [visibleFeedPosts, allPosts, focusedPostId, blockedSet]);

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
    try {
      const created = await addPostComment(post, currentUser, text);
      setCommentsByPost((prev) => ({
        ...prev,
        [post.id]: [...(prev[post.id] || []), created],
      }));
      setFirestorePosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, commentsCount: p.commentsCount + 1 } : p))
      );
    } catch {
      showToast(lang === 'vi' ? 'Không thể gửi bình luận lúc này.' : 'Unable to post comment right now.');
    }
  };

  const handleFollowToggle = async (authorId: string) => {
    if (!currentUser) {
      showToast(t.feed.signInToInteract);
      handleSignIn();
      return;
    }
    const currently = followingIds.has(authorId);
    try {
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
    } catch {
      showToast(lang === 'vi' ? 'Không thể cập nhật theo dõi lúc này.' : 'Unable to update follow status.');
    }
  };

  const handleDeletePost = async (post: PostItem) => {
    if (!currentUser || post.authorId !== currentUser.uid) return;
    try {
      await deleteOwnPost(post.id, currentUser);
      if (post.imageUrl.startsWith('/api/media/public/')) {
        void deletePublicMedia(post.imageUrl).catch(() => {});
      }
      if (post.originalImageUrl?.startsWith('/api/media/public/')) {
        void deletePublicMedia(post.originalImageUrl).catch(() => {});
      }
      if (focusedPostId === post.id) {
        clearFocusedPost();
      }
      setFirestorePosts((prev) => prev.filter((p) => p.id !== post.id));
      setCurrentUser((prev) =>
        prev ? { ...prev, postsCount: Math.max(0, prev.postsCount - 1) } : null
      );
      showToast(lang === 'vi' ? 'Đã xóa bài viết.' : 'Post deleted.');
    } catch {
      showToast(lang === 'vi' ? 'Không thể xóa bài viết lúc này.' : 'Unable to delete post right now.');
    }
  };

  const handleBlockUser = async (authorId: string, authorName: string) => {
    if (!currentUser) {
      handleSignIn();
      return;
    }
    if (blockedUserIds.includes(authorId)) return;
    const prev = blockedUserIds;
    const next = [...prev, authorId];
    setBlockedUserIds(next);
    try {
      await updateUserPrivatePrefs(currentUser.uid, { blockedUserIds: next });
      showToast(`${t.moderation.blockedToast} (${authorName})`);
    } catch {
      setBlockedUserIds(prev);
      showToast(lang === 'vi' ? 'Không thể chặn người dùng lúc này.' : 'Unable to block user right now.');
    }
  };

  const handleUnblockUser = async (targetId: string) => {
    if (!currentUser) return;
    const prev = blockedUserIds;
    const next = prev.filter((id) => id !== targetId);
    setBlockedUserIds(next);
    try {
      await updateUserPrivatePrefs(currentUser.uid, { blockedUserIds: next });
    } catch {
      setBlockedUserIds(prev);
      showToast(lang === 'vi' ? 'Không thể bỏ chặn lúc này.' : 'Unable to unblock user right now.');
    }
  };

  const handleReportSubmit = async (reason: ReportReason, details: string) => {
    if (!currentUser || !reportingPost) {
      handleSignIn();
      return;
    }
    try {
      await submitModerationReport({
        reporterId: currentUser.uid,
        targetType: 'post',
        targetId: reportingPost.id,
        reason,
        details,
      });
      showToast(t.moderation.submitted);
    } catch {
      showToast(lang === 'vi' ? 'Không thể gửi báo cáo lúc này.' : 'Unable to submit report right now.');
    }
  };

  const handleSharePost = (post: PostItem) => {
    const shareUrl = `${window.location.origin}/?post=${encodeURIComponent(post.id)}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shareUrl).catch(() => {});
    }
    showToast(t.actions.copied);
  };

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
      <MobileTopBar
        lang={lang}
        theme={theme}
        section={section}
        onSelectSection={setSection}
        onToggleLang={() => setLang((l) => (l === 'vi' ? 'en' : 'vi'))}
        onToggleTheme={() => setTheme((m) => (m === 'light' ? 'dark' : 'light'))}
      />

      {/* Desktop Shell */}
      <div className="max-w-[1400px] mx-auto px-4 lg:px-6 flex gap-6 xl:gap-8">
        <DesktopLeftSidebar
          lang={lang}
          theme={theme}
          section={section}
          currentUser={currentUser}
          authReady={authReady}
          onGoHome={() => {
            setSection('home');
            setActiveCharacterFilter(null);
          }}
          onSelectSection={setSection}
          onToggleLang={() => setLang((l) => (l === 'vi' ? 'en' : 'vi'))}
          onToggleTheme={() => setTheme((m) => (m === 'light' ? 'dark' : 'light'))}
          onSignIn={handleSignIn}
        />

        {/* Central Main Workspace */}
        <main className="flex-1 min-w-0 py-5 lg:py-6 pb-24 lg:pb-12">
          <Suspense
            fallback={
              <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-10 text-center text-sm text-zinc-500 dark:text-zinc-400 animate-pulse">
                {lang === 'vi' ? 'Đang tải...' : 'Loading...'}
              </div>
            }
          >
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

              {/* Shared Post Deep-Link Notice */}
              {focusedPostId && displayedFeedPosts.some((p) => p.id === focusedPostId) && (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-violet-50 dark:bg-violet-950/35 border border-violet-200 dark:border-violet-800/70 px-4 py-2.5 text-xs">
                  <span className="font-semibold text-violet-700 dark:text-violet-300">
                    {lang === 'vi' ? 'Đang ghim bài viết được chia sẻ' : 'Showing shared post'}
                  </span>
                  <button
                    type="button"
                    onClick={clearFocusedPost}
                    aria-label={t.actions.clearFilter}
                    className="p-1 rounded-lg text-violet-700 dark:text-violet-300 hover:bg-violet-200/60 dark:hover:bg-violet-900"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Feed Cards / Loading Skeletons / Empty States */}
              {postsLoading && displayedFeedPosts.length === 0 ? (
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
              ) : displayedFeedPosts.length === 0 ? (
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
                  {displayedFeedPosts.map((post) => (
                    <div
                      key={post.id}
                      className={
                        post.id === focusedPostId ? 'ring-2 ring-violet-500/40 rounded-2xl' : undefined
                      }
                    >
                      <PostCard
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
                    </div>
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
          </Suspense>
        </main>

        {/* Right Panel: Daily Challenge, Trending Multiverse & Top Today (Desktop Home Only) */}
        {section === 'home' && (
          <HomeRightSidebar
            lang={lang}
            dailyChallenge={dailyChallenge}
            topTodayMini={topTodayMini}
            onTryInCamera={handleTryInCamera}
            onOpenExplore={() => setSection('explore')}
            onOpenLeaderboard={() => setSection('leaderboard')}
          />
        )}
      </div>

      <MobileBottomNav lang={lang} section={section} onSelectSection={setSection} />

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
