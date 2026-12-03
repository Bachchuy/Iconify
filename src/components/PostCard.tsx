import React, { useState } from 'react';
import {
  Ban,
  Camera,
  Check,
  Flag,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Send,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { CommentItem, Language, PostItem, VoteOption } from '../types/iconify';
import { computeVoteDistribution } from '../utils/iconifyLogic';
import { getT } from '../utils/i18n';
import { SafeImage, UserAvatar } from './CharacterAvatar';
import { BeforeAfterSlider } from './BeforeAfterSlider';

interface PostCardProps {
  post: PostItem;
  lang: Language;
  currentUserId: string | null;
  userVote: VoteOption | null;
  userReacted: boolean;
  isFollowingAuthor: boolean;
  comments: CommentItem[];
  commentsLoaded: boolean;
  onLoadComments: (postId: string) => void;
  onVote: (post: PostItem, option: VoteOption) => void;
  onReact: (post: PostItem) => void;
  onAddComment: (post: PostItem, text: string) => Promise<void>;
  onFollowToggle: (authorId: string) => void;
  onTryFilter: (characterId: string) => void;
  onTryInCamera?: (characterId: string) => void;
  onFilterByCharacter: (characterId: string) => void;
  onReportPost: (post: PostItem) => void;
  onBlockUser: (authorId: string, authorName: string) => void;
  onDeletePost: (post: PostItem) => void;
  onShare: (post: PostItem) => void;
}

function formatRelativeTime(ms: number, lang: Language): string {
  const diffMin = Math.max(1, Math.floor((Date.now() - ms) / 60_000));
  if (diffMin < 60) return lang === 'vi' ? `${diffMin} phút trước` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return lang === 'vi' ? `${diffHr} giờ trước` : `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return lang === 'vi' ? `${diffDay} ngày trước` : `${diffDay}d ago`;
}

export function PostCard({
  post,
  lang,
  currentUserId,
  userVote,
  userReacted,
  isFollowingAuthor,
  comments,
  commentsLoaded,
  onLoadComments,
  onVote,
  onReact,
  onAddComment,
  onFollowToggle,
  onTryFilter,
  onTryInCamera,
  onFilterByCharacter,
  onReportPost,
  onBlockUser,
  onDeletePost,
  onShare,
}: PostCardProps) {
  const t = getT(lang);
  const [showComments, setShowComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const [copied, setCopied] = useState(false);

  const isOwnPost = Boolean(currentUserId && currentUserId === post.authorId);
  const dist = computeVoteDistribution(post.voteCounts);

  const handleToggleComments = () => {
    const next = !showComments;
    setShowComments(next);
    if (next && !commentsLoaded) {
      onLoadComments(post.id);
    }
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || postingComment) return;
    setPostingComment(true);
    try {
      await onAddComment(post, commentText);
      setCommentText('');
    } finally {
      setPostingComment(false);
    }
  };

  const handleShareClick = () => {
    onShare(post);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const componentSummary = post.components
    .map((c) => t.components[c] || c)
    .join(' + ');

  return (
    <article
      className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 overflow-hidden transition-colors"
      data-testid={`post-card-${post.id}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <UserAvatar src={post.authorAvatarUrl} name={post.authorDisplayName} size="md" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-zinc-950 dark:text-zinc-50 truncate">
                {post.authorDisplayName}
              </span>
              {post.isDemo && (
                <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400 shrink-0">
                  · {t.feed.demoBadge}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 truncate">
              <span>@{post.authorUsername}</span>
              <span aria-hidden="true">·</span>
              <span>{formatRelativeTime(post.createdAtMs, lang)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 relative">
          {!isOwnPost && !post.isDemo && (
            <button
              type="button"
              onClick={() => onFollowToggle(post.authorId)}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                isFollowingAuthor
                  ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200'
                  : 'bg-violet-600 hover:bg-violet-700 text-white'
              }`}
            >
              {isFollowingAuthor ? (
                <>
                  <UserCheck className="w-3.5 h-3.5" />
                  {t.actions.following}
                </>
              ) : (
                <>
                  <UserPlus className="w-3.5 h-3.5" />
                  {t.actions.follow}
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={lang === 'vi' ? 'Tùy chọn bài viết' : 'Post options'}
            aria-expanded={menuOpen}
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {menuOpen && (
            <div
              className="absolute right-0 top-11 z-30 w-52 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-lg py-1.5"
              onMouseLeave={() => setMenuOpen(false)}
            >
              {isOwnPost ? (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onDeletePost(post);
                  }}
                  className="w-full px-3.5 py-2.5 text-left text-sm text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5"
                >
                  <Trash2 className="w-4 h-4" />
                  {t.actions.delete}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onReportPost(post);
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5"
                  >
                    <Flag className="w-4 h-4 text-rose-500" />
                    {t.actions.report}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onBlockUser(post.authorId, post.authorDisplayName);
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-2.5"
                  >
                    <Ban className="w-4 h-4 text-zinc-500" />
                    {t.actions.block}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Media container */}
      <div className="px-4">
        <div className="relative rounded-2xl overflow-hidden bg-zinc-100 dark:bg-zinc-950">
          {showCompare && post.includeOriginal && post.originalImageUrl ? (
            <BeforeAfterSlider
              beforeUrl={post.originalImageUrl}
              afterUrl={post.imageUrl}
              beforeLabel={t.studio.beforeLabel}
              afterLabel={t.studio.afterLabel}
              alt={`${post.authorDisplayName} — ${post.characterName}`}
            />
          ) : (
            <div className="relative aspect-[3/4] max-h-[540px] w-full">
              <SafeImage
                src={post.imageUrl}
                alt={`${post.authorDisplayName} styled as ${post.characterName}`}
                fallbackLabel={post.characterName}
                className="w-full h-full object-cover"
              />
              {/* Measured contrast scrim for AI entertainment label */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent pt-10 pb-3 px-3.5 flex items-end justify-between gap-2">
                <div className="text-xs text-white/95 font-medium">
                  {post.postType === 'ar_photo' || !post.isAiGenerated
                    ? t.feed.arBadge
                    : t.feed.aiBadge}
                  {post.transformationLevel && post.transformationLevel > 1
                    ? ` · Lv.${post.transformationLevel}`
                    : ''}{' '}
                  · {post.characterName}
                </div>
                {post.includeOriginal && post.originalImageUrl && (
                  <button
                    type="button"
                    onClick={() => setShowCompare(true)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/90 hover:bg-white text-zinc-900 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    {t.actions.viewBeforeAfter}
                  </button>
                )}
              </div>
            </div>
          )}
          {showCompare && (
            <button
              type="button"
              onClick={() => setShowCompare(false)}
              className="absolute bottom-3 right-3 z-20 px-3 py-1.5 rounded-lg bg-black/75 text-white text-xs font-medium hover:bg-black transition-colors"
            >
              {lang === 'vi' ? 'Đóng so sánh' : 'Exit compare'}
            </button>
          )}
        </div>
      </div>

      {/* Caption & Filter Remix Row */}
      <div className="px-4 pt-3.5 pb-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 min-w-0">
            <button
              type="button"
              onClick={() => onFilterByCharacter(post.characterId)}
              className="font-semibold text-violet-700 dark:text-violet-400 hover:underline whitespace-nowrap shrink-0"
            >
              {post.characterName}
            </button>
            <span aria-hidden="true">·</span>
            <span className="truncate">{componentSummary}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap shrink-0">
              {t.intensities[post.intensity]?.label || post.intensity}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onTryInCamera && (
              <button
                type="button"
                onClick={() => onTryInCamera(post.characterId)}
                className="min-h-[36px] px-3 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5" />
                AR
              </button>
            )}
            <button
              type="button"
              onClick={() => onTryFilter(post.characterId)}
              className="min-h-[36px] px-3.5 rounded-xl bg-violet-600/10 hover:bg-violet-600/20 dark:bg-violet-500/15 dark:hover:bg-violet-500/25 text-violet-700 dark:text-violet-300 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {t.actions.tryFilter}
            </button>
          </div>
        </div>

        {post.caption && (
          <p className="text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-200">
            {post.caption}
          </p>
        )}

        {/* Community Poll */}
        <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              {t.poll.title}
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-tabular">
              {dist.total} {t.poll.votes}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {dist.entries.map((entry) => {
              const selected = userVote === entry.option;
              return (
                <button
                  key={entry.option}
                  type="button"
                  onClick={() => onVote(post, entry.option)}
                  aria-pressed={selected}
                  className={`relative overflow-hidden min-h-[42px] px-3 py-2 rounded-xl border text-left transition-colors ${
                    selected
                      ? 'border-violet-600 dark:border-violet-400 bg-violet-50/60 dark:bg-violet-950/35'
                      : 'border-zinc-200/90 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 hover:border-violet-400/70 dark:hover:border-violet-600/70'
                  }`}
                >
                  <div
                    className={`absolute inset-y-0 left-0 transition-transform duration-200 origin-left ${
                      selected
                        ? 'bg-violet-500/20 dark:bg-violet-500/25'
                        : 'bg-blue-500/10 dark:bg-blue-500/15'
                    }`}
                    style={{ width: `${entry.percentage}%` }}
                    aria-hidden="true"
                  />
                  <div className="relative flex items-center justify-between gap-2 text-xs">
                    <span
                      className={`font-medium flex items-center gap-1.5 ${
                        selected
                          ? 'text-violet-800 dark:text-violet-200 font-semibold'
                          : 'text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                      {t.poll.options[entry.option]}
                    </span>
                    <span className="font-mono-tabular font-semibold text-zinc-600 dark:text-zinc-300">
                      {entry.percentage}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
            {t.poll.disclaimer}
          </p>
        </div>

        {/* Action Row */}
        <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onReact(post)}
              aria-pressed={userReacted}
              aria-label={lang === 'vi' ? 'Thích bài viết' : 'Like post'}
              className={`min-h-[40px] px-3 rounded-xl flex items-center gap-2 text-sm font-medium transition-colors ${
                userReacted
                  ? 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Heart className={`w-4 h-4 ${userReacted ? 'fill-current' : ''}`} />
              <span className="font-mono-tabular text-xs">{post.reactionsCount}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleComments}
              aria-expanded={showComments}
              className="min-h-[40px] px-3 rounded-xl flex items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span className="font-mono-tabular text-xs">{post.commentsCount}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleShareClick}
            className="min-h-[40px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Share2 className="w-4 h-4" />}
            {copied ? t.actions.copied : t.actions.share}
          </button>
        </div>

        {/* Comments Drawer */}
        {showComments && (
          <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800/80 space-y-3">
            {comments.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{t.feed.noComments}</p>
            ) : (
              <ul className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {comments.map((cmt) => (
                  <li key={cmt.id} className="flex items-start gap-2.5">
                    <UserAvatar src={cmt.authorAvatarUrl} name={cmt.authorDisplayName} size="sm" />
                    <div className="min-w-0 flex-1 bg-zinc-50 dark:bg-zinc-950 rounded-xl px-3 py-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {cmt.authorDisplayName}
                        </span>
                        <span className="text-zinc-400">{formatRelativeTime(cmt.createdAtMs, lang)}</span>
                      </div>
                      <p className="text-sm text-zinc-700 dark:text-zinc-300 mt-0.5 break-words">
                        {cmt.text}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={handleCommentSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                maxLength={400}
                placeholder={t.feed.commentPlaceholder}
                aria-label={t.feed.commentPlaceholder}
                className="flex-1 min-h-[40px] rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
              <button
                type="submit"
                disabled={!commentText.trim() || postingComment}
                aria-label={t.actions.send}
                className="min-w-[44px] min-h-[40px] rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white flex items-center justify-center transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}
      </div>
    </article>
  );
}
