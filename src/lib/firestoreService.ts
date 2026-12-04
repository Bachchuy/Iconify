import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { applyVoteTransition, createEmptyVoteCounts, sanitizeUsername } from '../utils/iconifyLogic';
import { getCharacterById, CHARACTER_PRESETS } from '../features/character-library/registry';
import { sanitizeCharacterDna } from '../features/character-dna/dnaLogic';
import { wouldCreateCycle } from '../features/remix-tree/remixTreeLogic';
import type {
  Battle,
  BattleEntrySummary,
  BattleMode,
  CharacterCategory,
  CharacterDNA,
  CommentItem,
  CommunityPreset,
  FusionSource,
  Language,
  PostItem,
  PostType,
  PrivateGeneration,
  ReportReason,
  ThemeMode,
  TransformComponent,
  TransformIntensity,
  TransformationLevel,
  UserProfile,
  VoteOption,
} from '../types/iconify';

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function generateId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

export async function ensureUserProfile(
  firebaseUser: User,
  defaults: { language: Language; theme: ThemeMode }
): Promise<{ profile: UserProfile; blockedUserIds: string[] }> {
  const uid = firebaseUser.uid;
  const userPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/settings`;

  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);

    let profile: UserProfile;
    if (!snap.exists()) {
      const displayName = (firebaseUser.displayName || 'Iconify Creator').trim().slice(0, 64);
      const emailPrefix = (firebaseUser.email || '').split('@')[0] || displayName;
      const username = sanitizeUsername(emailPrefix);
      const avatarUrl = (firebaseUser.photoURL || '').slice(0, 512);

      const newProfile = {
        uid,
        username,
        displayName,
        avatarUrl,
        bio: '',
        followersCount: 0,
        followingCount: 0,
        postsCount: 0,
        totalReactions: 0,
        totalVotes: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, newProfile);
      profile = {
        ...newProfile,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
    } else {
      const d = snap.data();
      profile = {
        uid: d.uid,
        username: d.username,
        displayName: d.displayName,
        avatarUrl: d.avatarUrl || '',
        bio: d.bio || '',
        followersCount: d.followersCount ?? 0,
        followingCount: d.followingCount ?? 0,
        postsCount: d.postsCount ?? 0,
        totalReactions: d.totalReactions ?? 0,
        totalVotes: d.totalVotes ?? 0,
        createdAtMs: tsToMs(d.createdAt),
        updatedAtMs: tsToMs(d.updatedAt),
      };
    }

    const privRef = doc(db, 'users', uid, 'private', 'settings');
    const privSnap = await getDoc(privRef);
    let blockedUserIds: string[] = [];

    if (!privSnap.exists()) {
      await setDoc(privRef, {
        uid,
        email: (firebaseUser.email || '').slice(0, 254),
        blockedUserIds: [],
        language: defaults.language,
        theme: defaults.theme,
        updatedAt: serverTimestamp(),
      });
    } else {
      const pd = privSnap.data();
      blockedUserIds = Array.isArray(pd.blockedUserIds) ? pd.blockedUserIds : [];
    }

    return { profile, blockedUserIds };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${userPath} / ${privatePath}`);
  }
}

export async function updateUserProfileInfo(
  uid: string,
  updates: { displayName: string; username: string; bio: string }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const cleanName = updates.displayName.trim().slice(0, 64) || 'Iconify Creator';
    const cleanUsername = sanitizeUsername(updates.username);
    const cleanBio = updates.bio.trim().slice(0, 240);
    await updateDoc(doc(db, 'users', uid), {
      displayName: cleanName,
      username: cleanUsername,
      bio: cleanBio,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserPrivatePrefs(
  uid: string,
  updates: { blockedUserIds?: string[]; language?: Language; theme?: ThemeMode }
): Promise<void> {
  const path = `users/${uid}/private/settings`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.blockedUserIds) {
      payload.blockedUserIds = updates.blockedUserIds.slice(0, 200);
    }
    if (updates.language) payload.language = updates.language;
    if (updates.theme) payload.theme = updates.theme;
    await updateDoc(doc(db, 'users', uid, 'private', 'settings'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function mapPostDoc(docId: string, d: DocumentData): PostItem {
  return {
    id: d.id || docId,
    authorId: d.authorId,
    authorUsername: d.authorUsername,
    authorDisplayName: d.authorDisplayName,
    authorAvatarUrl: d.authorAvatarUrl || '',
    characterId: d.characterId,
    characterName: d.characterName,
    postType: d.postType,
    category: d.category,
    transformationLevel: d.transformationLevel,
    fandomId: d.fandomId,
    presetId: d.presetId,
    arenaOptIn: Boolean(d.arenaOptIn),
    components: Array.isArray(d.components) ? d.components : ['full_style'],
    intensity: d.intensity || 'iconic',
    caption: d.caption || '',
    imageUrl: d.imageUrl,
    originalImageUrl: d.originalImageUrl || '',
    includeOriginal: Boolean(d.includeOriginal),
    isAiGenerated: Boolean(d.isAiGenerated),
    isDemo: false,
    status: d.status || 'active',
    reactionsCount: d.reactionsCount ?? 0,
    commentsCount: d.commentsCount ?? 0,
    votesTotal: d.votesTotal ?? 0,
    voteCounts: d.voteCounts || createEmptyVoteCounts(),
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt),
  };
}

export async function fetchPostById(postId: string): Promise<PostItem | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(postId)) {
    return null;
  }
  const path = `posts/${postId}`;
  try {
    const snap = await getDoc(doc(db, 'posts', postId));
    if (!snap.exists()) return null;
    const mapped = mapPostDoc(snap.id, snap.data());
    return mapped.status === 'active' ? mapped : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchPublicPostsPage(
  pageSize = 20,
  cursor?: QueryDocumentSnapshot<DocumentData> | null
): Promise<{
  posts: PostItem[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  const path = 'posts';
  try {
    const baseConstraints = [
      where('status', '==', 'active'),
      orderBy('createdAt', 'desc'),
      limit(pageSize),
    ];
    const q = cursor
      ? query(collection(db, 'posts'), ...baseConstraints, startAfter(cursor))
      : query(collection(db, 'posts'), ...baseConstraints);

    const snap = await getDocs(q);
    const posts: PostItem[] = snap.docs.map((docSnap) => mapPostDoc(docSnap.id, docSnap.data()));

    const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return { posts, lastDoc, hasMore: snap.docs.length === pageSize };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function publishTransformationPost(params: {
  author: UserProfile;
  characterId: string;
  characterName: string;
  postType?: PostType;
  category?: CharacterCategory;
  transformationLevel?: TransformationLevel;
  fandomId?: string;
  presetId?: string;
  arenaOptIn?: boolean;
  components: TransformComponent[];
  intensity: TransformIntensity;
  caption: string;
  imageUrl: string;
  originalImageUrl?: string;
  includeOriginal: boolean;
  isAiGenerated?: boolean;
}): Promise<PostItem> {
  const postId = generateId('post');
  const path = `posts/${postId}`;
  try {
    const postRef = doc(db, 'posts', postId);
    const userRef = doc(db, 'users', params.author.uid);

    const cleanCaption = params.caption.trim().slice(0, 300);
    const isAi = params.isAiGenerated ?? true;
    const payload: Record<string, unknown> = {
      id: postId,
      authorId: params.author.uid,
      authorUsername: params.author.username,
      authorDisplayName: params.author.displayName,
      authorAvatarUrl: params.author.avatarUrl || '',
      characterId: params.characterId,
      characterName: params.characterName.slice(0, 80),
      components: params.components.slice(0, 5),
      intensity: params.intensity,
      caption: cleanCaption,
      imageUrl: params.imageUrl.slice(0, 512),
      includeOriginal: params.includeOriginal,
      isAiGenerated: isAi,
      status: 'active',
      reactionsCount: 0,
      commentsCount: 0,
      votesTotal: 0,
      voteCounts: createEmptyVoteCounts(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (params.postType) payload.postType = params.postType;
    if (params.category) payload.category = params.category;
    if (params.transformationLevel) payload.transformationLevel = params.transformationLevel;
    if (params.fandomId) payload.fandomId = params.fandomId.slice(0, 60);
    if (params.presetId) payload.presetId = params.presetId.slice(0, 60);
    if (typeof params.arenaOptIn === 'boolean') payload.arenaOptIn = params.arenaOptIn;

    if (params.includeOriginal && params.originalImageUrl) {
      payload.originalImageUrl = params.originalImageUrl.slice(0, 512);
    }

    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      const currentPostsCount = userSnap.exists()
        ? Math.max(0, Number(userSnap.data().postsCount ?? 0))
        : params.author.postsCount;
      tx.set(postRef, payload);
      tx.update(userRef, {
        postsCount: currentPostsCount + 1,
        updatedAt: serverTimestamp(),
      });
    });

    return {
      id: postId,
      authorId: params.author.uid,
      authorUsername: params.author.username,
      authorDisplayName: params.author.displayName,
      authorAvatarUrl: params.author.avatarUrl || '',
      characterId: params.characterId,
      characterName: params.characterName,
      postType: params.postType,
      category: params.category,
      transformationLevel: params.transformationLevel,
      fandomId: params.fandomId,
      presetId: params.presetId,
      arenaOptIn: params.arenaOptIn,
      components: params.components,
      intensity: params.intensity,
      caption: cleanCaption,
      imageUrl: params.imageUrl,
      originalImageUrl: params.includeOriginal ? params.originalImageUrl : undefined,
      includeOriginal: params.includeOriginal,
      isAiGenerated: isAi,
      isDemo: false,
      status: 'active',
      reactionsCount: 0,
      commentsCount: 0,
      votesTotal: 0,
      voteCounts: createEmptyVoteCounts(),
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteOwnPost(postId: string, author: UserProfile): Promise<void> {
  const path = `posts/${postId}`;
  try {
    const postRef = doc(db, 'posts', postId);
    const userRef = doc(db, 'users', author.uid);
    await runTransaction(db, async (tx) => {
      const userSnap = await tx.get(userRef);
      const currentPostsCount = userSnap.exists()
        ? Math.max(0, Number(userSnap.data().postsCount ?? 0))
        : author.postsCount;
      tx.delete(postRef);
      if (currentPostsCount > 0) {
        tx.update(userRef, {
          postsCount: currentPostsCount - 1,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function savePrivateGenerationRecord(params: {
  userId: string;
  characterId: string;
  characterName: string;
  components: TransformComponent[];
  intensity: TransformIntensity;
  imageUrl: string;
}): Promise<PrivateGeneration> {
  const genId = generateId('gen');
  const path = `generations/${genId}`;
  try {
    await setDoc(doc(db, 'generations', genId), {
      id: genId,
      userId: params.userId,
      characterId: params.characterId,
      characterName: params.characterName.slice(0, 80),
      components: params.components.slice(0, 5),
      intensity: params.intensity,
      imageUrl: params.imageUrl.slice(0, 512),
      isPrivate: true,
      isAiGenerated: true,
      createdAt: serverTimestamp(),
    });
    return {
      id: genId,
      userId: params.userId,
      characterId: params.characterId,
      characterName: params.characterName,
      components: params.components,
      intensity: params.intensity,
      imageUrl: params.imageUrl,
      isPrivate: true,
      isAiGenerated: true,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchUserPrivateGenerations(userId: string): Promise<PrivateGeneration[]> {
  const path = 'generations';
  try {
    const q = query(
      collection(db, 'generations'),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: d.id || docSnap.id,
        userId: d.userId,
        characterId: d.characterId,
        characterName: d.characterName,
        components: d.components || ['full_style'],
        intensity: d.intensity || 'iconic',
        imageUrl: d.imageUrl,
        isPrivate: true,
        isAiGenerated: true,
        createdAtMs: tsToMs(d.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deletePrivateGenerationRecord(genId: string): Promise<void> {
  const path = `generations/${genId}`;
  try {
    await deleteDoc(doc(db, 'generations', genId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserSocialState(userId: string): Promise<{
  votesByPost: Record<string, VoteOption>;
  reactedPostIds: Set<string>;
  followingIds: Set<string>;
  battleVotesById: Record<string, 'A' | 'B'>;
}> {
  try {
    const [votesSnap, reactionsSnap, followsSnap, battleVotesSnap] = await Promise.all([
      getDocs(query(collection(db, 'votes'), where('userId', '==', userId))),
      getDocs(query(collection(db, 'reactions'), where('userId', '==', userId))),
      getDocs(query(collection(db, 'follows'), where('followerId', '==', userId))),
      getDocs(query(collection(db, 'battle_votes'), where('userId', '==', userId))),
    ]);

    const votesByPost: Record<string, VoteOption> = {};
    votesSnap.forEach((s) => {
      const d = s.data();
      if (d.postId && d.option) votesByPost[d.postId] = d.option as VoteOption;
    });

    const reactedPostIds = new Set<string>();
    reactionsSnap.forEach((s) => {
      const d = s.data();
      if (d.postId) reactedPostIds.add(d.postId);
    });

    const followingIds = new Set<string>();
    followsSnap.forEach((s) => {
      const d = s.data();
      if (d.followingId) followingIds.add(d.followingId);
    });

    const battleVotesById: Record<string, 'A' | 'B'> = {};
    battleVotesSnap.forEach((s) => {
      const d = s.data();
      if (d.battleId && (d.choice === 'A' || d.choice === 'B')) {
        battleVotesById[d.battleId] = d.choice;
      }
    });

    return { votesByPost, reactedPostIds, followingIds, battleVotesById };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'votes/reactions/follows/battle_votes');
  }
}

export async function castOrUpdatePostVote(
  post: PostItem,
  userId: string,
  _previousOption: VoteOption | null,
  nextOption: VoteOption
): Promise<{ voteCounts: PostItem['voteCounts']; votesTotal: number } | null> {
  const voteId = `${post.id}_${userId}`;
  const path = `votes/${voteId}`;

  try {
    const voteRef = doc(db, 'votes', voteId);
    const postRef = doc(db, 'posts', post.id);

    return await runTransaction(db, async (tx) => {
      const [postSnap, voteSnap] = await Promise.all([tx.get(postRef), tx.get(voteRef)]);
      if (!postSnap.exists()) return null;

      const postData = postSnap.data();
      const serverVoteCounts =
        (postData.voteCounts as PostItem['voteCounts']) || createEmptyVoteCounts();
      const serverPrevOption = voteSnap.exists() ? (voteSnap.data().option as VoteOption) : null;

      const transition = applyVoteTransition(serverVoteCounts, serverPrevOption, nextOption);
      if (!transition.changed) return null;

      if (serverPrevOption) {
        tx.update(voteRef, {
          option: nextOption,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(voteRef, {
          postId: post.id,
          userId,
          option: nextOption,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(postRef, {
        voteCounts: transition.voteCounts,
        votesTotal: transition.votesTotal,
        updatedAt: serverTimestamp(),
      });

      return { voteCounts: transition.voteCounts, votesTotal: transition.votesTotal };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function togglePostReaction(
  post: PostItem,
  userId: string,
  _currentlyReacted: boolean
): Promise<number> {
  const reactionId = `${post.id}_${userId}`;
  const path = `reactions/${reactionId}`;

  try {
    const reactionRef = doc(db, 'reactions', reactionId);
    const postRef = doc(db, 'posts', post.id);

    return await runTransaction(db, async (tx) => {
      const [postSnap, reactionSnap] = await Promise.all([tx.get(postRef), tx.get(reactionRef)]);
      if (!postSnap.exists()) return post.reactionsCount;

      const serverCount = Math.max(0, Number(postSnap.data().reactionsCount ?? 0));
      const serverReacted = reactionSnap.exists();
      const nextCount = serverReacted ? Math.max(0, serverCount - 1) : serverCount + 1;

      if (serverReacted) {
        tx.delete(reactionRef);
      } else {
        tx.set(reactionRef, {
          postId: post.id,
          userId,
          type: 'like',
          createdAt: serverTimestamp(),
        });
      }

      tx.update(postRef, {
        reactionsCount: nextCount,
        updatedAt: serverTimestamp(),
      });

      return nextCount;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchPostComments(postId: string): Promise<CommentItem[]> {
  const path = 'comments';
  try {
    const q = query(
      collection(db, 'comments'),
      where('postId', '==', postId),
      orderBy('createdAt', 'asc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((s) => {
      const d = s.data();
      return {
        id: d.id || s.id,
        postId: d.postId,
        authorId: d.authorId,
        authorUsername: d.authorUsername,
        authorDisplayName: d.authorDisplayName,
        authorAvatarUrl: d.authorAvatarUrl || '',
        text: d.text,
        createdAtMs: tsToMs(d.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addPostComment(
  post: PostItem,
  author: UserProfile,
  text: string
): Promise<CommentItem> {
  const commentId = generateId('cmt');
  const path = `comments/${commentId}`;
  const cleanText = text.trim().slice(0, 400);

  try {
    const postRef = doc(db, 'posts', post.id);
    const commentRef = doc(db, 'comments', commentId);

    await runTransaction(db, async (tx) => {
      const postSnap = await tx.get(postRef);
      const serverCommentsCount = postSnap.exists()
        ? Math.max(0, Number(postSnap.data().commentsCount ?? 0))
        : post.commentsCount;

      tx.set(commentRef, {
        id: commentId,
        postId: post.id,
        authorId: author.uid,
        authorUsername: author.username,
        authorDisplayName: author.displayName,
        authorAvatarUrl: author.avatarUrl || '',
        text: cleanText,
        createdAt: serverTimestamp(),
      });

      tx.update(postRef, {
        commentsCount: serverCommentsCount + 1,
        updatedAt: serverTimestamp(),
      });
    });

    return {
      id: commentId,
      postId: post.id,
      authorId: author.uid,
      authorUsername: author.username,
      authorDisplayName: author.displayName,
      authorAvatarUrl: author.avatarUrl || '',
      text: cleanText,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleFollowUser(
  currentUser: UserProfile,
  targetUserId: string,
  currentlyFollowing: boolean
): Promise<boolean> {
  const followId = `${currentUser.uid}_${targetUserId}`;
  const path = `follows/${followId}`;

  try {
    const targetRef = doc(db, 'users', targetUserId);
    const selfRef = doc(db, 'users', currentUser.uid);
    const followRef = doc(db, 'follows', followId);

    return await runTransaction(db, async (tx) => {
      const [targetSnap, selfSnap, followSnap] = await Promise.all([
        tx.get(targetRef),
        tx.get(selfRef),
        tx.get(followRef),
      ]);
      if (!targetSnap.exists()) {
        return currentlyFollowing;
      }

      const serverFollowing = followSnap.exists();
      const targetFollowers = Math.max(0, Number(targetSnap.data().followersCount ?? 0));
      const selfFollowing = selfSnap.exists()
        ? Math.max(0, Number(selfSnap.data().followingCount ?? 0))
        : currentUser.followingCount;

      if (serverFollowing) {
        tx.delete(followRef);
        if (targetFollowers > 0) {
          tx.update(targetRef, {
            followersCount: targetFollowers - 1,
            updatedAt: serverTimestamp(),
          });
        }
        if (selfFollowing > 0) {
          tx.update(selfRef, {
            followingCount: selfFollowing - 1,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        tx.set(followRef, {
          followerId: currentUser.uid,
          followingId: targetUserId,
          createdAt: serverTimestamp(),
        });
        tx.update(targetRef, {
          followersCount: targetFollowers + 1,
          updatedAt: serverTimestamp(),
        });
        tx.update(selfRef, {
          followingCount: selfFollowing + 1,
          updatedAt: serverTimestamp(),
        });
      }

      return !serverFollowing;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitModerationReport(params: {
  reporterId: string;
  targetType: 'post' | 'comment' | 'user' | 'preset' | 'battle';
  targetId: string;
  reason: ReportReason;
  details: string;
}): Promise<void> {
  const reportId = generateId('rep');
  const path = `reports/${reportId}`;
  try {
    await setDoc(doc(db, 'reports', reportId), {
      reporterId: params.reporterId,
      targetType: params.targetType,
      targetId: params.targetId,
      reason: params.reason,
      details: params.details.trim().slice(0, 500),
      status: 'open',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ===================== COMMUNITY WORKSHOP PRESETS & REMIX TREE =====================

export async function fetchCommunityPresets(maxItems = 40): Promise<CommunityPreset[]> {
  const path = 'presets';
  try {
    const q = query(
      collection(db, 'presets'),
      where('status', '==', 'active'),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const basePreset = getCharacterById(d.baseCharacterId) || CHARACTER_PRESETS[0];
      return {
        id: d.id || docSnap.id,
        authorId: d.authorId,
        authorUsername: d.authorUsername,
        authorDisplayName: d.authorDisplayName,
        name: d.name,
        description: d.description || '',
        category: d.category || 'fantasy_original',
        baseCharacterId: d.baseCharacterId || basePreset.id,
        parentPresetId: d.parentPresetId || null,
        rootPresetId: d.rootPresetId || null,
        version: typeof d.version === 'number' ? d.version : 1,
        dnaConfig: sanitizeCharacterDna(d.dnaConfig, basePreset),
        arAssetIds: Array.isArray(d.arAssetIds) ? d.arAssetIds : basePreset.arAssetIds,
        fusionSources: Array.isArray(d.fusionSources) ? d.fusionSources : [],
        tags: Array.isArray(d.tags) ? d.tags : [],
        isOfficial: false,
        usageCount: d.usageCount ?? 0,
        remixCount: d.remixCount ?? 0,
        status: d.status || 'active',
        createdAtMs: tsToMs(d.createdAt),
        updatedAtMs: tsToMs(d.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCommunityPreset(params: {
  author: UserProfile;
  name: string;
  description: string;
  category: CharacterCategory;
  baseCharacterId: string;
  dnaConfig: CharacterDNA;
  arAssetIds: string[];
  fusionSources: FusionSource[];
  tags: string[];
  parentPreset?: CommunityPreset | null;
  existingPresets?: CommunityPreset[];
}): Promise<CommunityPreset> {
  const presetId = generateId('preset');
  const path = `presets/${presetId}`;
  const basePreset = getCharacterById(params.baseCharacterId) || CHARACTER_PRESETS[0];
  const cleanDna = sanitizeCharacterDna(params.dnaConfig, basePreset);

  let parentPresetId: string | null = params.parentPreset?.id || null;
  let rootPresetId: string | null = params.parentPreset
    ? params.parentPreset.rootPresetId || params.parentPreset.id
    : null;

  if (
    parentPresetId &&
    params.existingPresets &&
    wouldCreateCycle(params.existingPresets, parentPresetId, presetId)
  ) {
    parentPresetId = null;
    rootPresetId = null;
  }

  const cleanName = params.name.trim().slice(0, 64) || 'Original Look';
  const cleanDesc = params.description.trim().slice(0, 280);
  const cleanTags = params.tags
    .map((t) => t.trim().slice(0, 28))
    .filter(Boolean)
    .slice(0, 8);

  try {
    const payload: Record<string, unknown> = {
      id: presetId,
      authorId: params.author.uid,
      authorUsername: params.author.username,
      authorDisplayName: params.author.displayName,
      name: cleanName,
      description: cleanDesc,
      category: params.category,
      baseCharacterId: basePreset.id,
      version: 1,
      dnaConfig: cleanDna,
      arAssetIds: params.arAssetIds.slice(0, 8),
      fusionSources: params.fusionSources.slice(0, 5),
      tags: cleanTags,
      isOfficial: false,
      usageCount: 0,
      remixCount: 0,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (parentPresetId) payload.parentPresetId = parentPresetId;
    if (rootPresetId) payload.rootPresetId = rootPresetId;

    const presetRef = doc(db, 'presets', presetId);
    if (params.parentPreset) {
      const parentRef = doc(db, 'presets', params.parentPreset.id);
      const fallbackRemixCount = params.parentPreset.remixCount ?? 0;
      await runTransaction(db, async (tx) => {
        const parentSnap = await tx.get(parentRef);
        const serverRemixCount = parentSnap.exists()
          ? Math.max(0, Number(parentSnap.data().remixCount ?? 0))
          : fallbackRemixCount;
        tx.set(presetRef, payload);
        tx.update(parentRef, {
          remixCount: serverRemixCount + 1,
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      await setDoc(presetRef, payload);
    }

    return {
      id: presetId,
      authorId: params.author.uid,
      authorUsername: params.author.username,
      authorDisplayName: params.author.displayName,
      name: cleanName,
      description: cleanDesc,
      category: params.category,
      baseCharacterId: basePreset.id,
      parentPresetId,
      rootPresetId,
      version: 1,
      dnaConfig: cleanDna,
      arAssetIds: params.arAssetIds.slice(0, 8),
      fusionSources: params.fusionSources.slice(0, 5),
      tags: cleanTags,
      isOfficial: false,
      usageCount: 0,
      remixCount: 0,
      status: 'active',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function incrementPresetUsage(preset: CommunityPreset): Promise<void> {
  try {
    const presetRef = doc(db, 'presets', preset.id);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(presetRef);
      if (!snap.exists()) return;
      const serverUsageCount = Math.max(0, Number(snap.data().usageCount ?? 0));
      tx.update(presetRef, {
        usageCount: serverUsageCount + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch {
    // Non-blocking analytics increment
  }
}

// ===================== COSPLAY ARENA (BATTLES & BLIND VOTING) =====================

export async function fetchActiveBattles(maxItems = 30): Promise<Battle[]> {
  const path = 'battles';
  try {
    const q = query(
      collection(db, 'battles'),
      where('status', '==', 'active'),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: d.id || docSnap.id,
        mode: d.mode as BattleMode,
        title: d.title,
        characterId: d.characterId,
        creatorId: d.creatorId,
        entryA: d.entryA as BattleEntrySummary,
        entryB: d.entryB as BattleEntrySummary,
        votesA: d.votesA ?? 0,
        votesB: d.votesB ?? 0,
        totalVotes: d.totalVotes ?? 0,
        status: d.status || 'active',
        createdAtMs: tsToMs(d.createdAt),
        updatedAtMs: tsToMs(d.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCosplayBattle(params: {
  creatorId: string;
  mode: BattleMode;
  title: string;
  characterId?: string;
  entryA: BattleEntrySummary;
  entryB: BattleEntrySummary;
}): Promise<Battle> {
  const battleId = generateId('battle');
  const path = `battles/${battleId}`;
  const cleanTitle = params.title.trim().slice(0, 120) || 'Cosplay Showdown';

  try {
    const payload: Record<string, unknown> = {
      id: battleId,
      mode: params.mode,
      title: cleanTitle,
      postAId: params.entryA.postId,
      postBId: params.entryB.postId,
      creatorId: params.creatorId,
      entryA: params.entryA,
      entryB: params.entryB,
      votesA: 0,
      votesB: 0,
      totalVotes: 0,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.characterId) payload.characterId = params.characterId;

    await setDoc(doc(db, 'battles', battleId), payload);

    return {
      id: battleId,
      mode: params.mode,
      title: cleanTitle,
      characterId: params.characterId,
      creatorId: params.creatorId,
      entryA: params.entryA,
      entryB: params.entryB,
      votesA: 0,
      votesB: 0,
      totalVotes: 0,
      status: 'active',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Atomic 1-vote-per-authenticated-account blind vote for Cosplay Arena.
 * Document ID is `${battle.id}_${userId}` enforced by Firestore rules.
 */
export async function castBlindBattleVote(
  battle: Battle,
  userId: string,
  choice: 'A' | 'B'
): Promise<{ votesA: number; votesB: number; totalVotes: number }> {
  const voteId = `${battle.id}_${userId}`;
  const path = `battle_votes/${voteId}`;

  try {
    const battleRef = doc(db, 'battles', battle.id);
    const voteRef = doc(db, 'battle_votes', voteId);

    return await runTransaction(db, async (tx) => {
      const [battleSnap, voteSnap] = await Promise.all([tx.get(battleRef), tx.get(voteRef)]);
      if (!battleSnap.exists()) {
        throw new Error('Battle not found');
      }
      if (voteSnap.exists()) {
        throw new Error('Already voted');
      }

      const bData = battleSnap.data();
      const curA = Math.max(0, Number(bData.votesA ?? 0));
      const curB = Math.max(0, Number(bData.votesB ?? 0));
      const nextVotesA = choice === 'A' ? curA + 1 : curA;
      const nextVotesB = choice === 'B' ? curB + 1 : curB;
      const nextTotal = nextVotesA + nextVotesB;

      tx.set(voteRef, {
        battleId: battle.id,
        userId,
        choice,
        createdAt: serverTimestamp(),
      });
      tx.update(battleRef, {
        votesA: nextVotesA,
        votesB: nextVotesB,
        totalVotes: nextTotal,
        updatedAt: serverTimestamp(),
      });

      return { votesA: nextVotesA, votesB: nextVotesB, totalVotes: nextTotal };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
