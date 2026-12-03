import React, { useMemo, useState } from 'react';
import {
  Check,
  EyeOff,
  Flame,
  Plus,
  ShieldCheck,
  Swords,
  Trophy,
} from 'lucide-react';
import type {
  Battle,
  BattleMode,
  Language,
  PostItem,
  UserProfile,
} from '../../types/iconify';
import { castBlindBattleVote, createCosplayBattle } from '../../lib/firestoreService';
import { computeBlindBattlePercentages } from '../../utils/iconifyLogic';
import { SafeImage } from '../../components/CharacterAvatar';

interface CosplayArenaViewProps {
  lang: Language;
  currentUser: UserProfile | null;
  battles: Battle[];
  eligibleOptInPosts: PostItem[];
  userBattleVotes: Record<string, 'A' | 'B'>;
  onRequireSignIn: () => void;
  onBattleCreated: (battle: Battle) => void;
  onBattleVoted: (battleId: string, choice: 'A' | 'B', counts: { votesA: number; votesB: number; totalVotes: number }) => void;
  onOpenCamera: () => void;
  onNotify: (msg: string) => void;
}

const BATTLE_MODES: { id: BattleMode; labelVi: string; labelEn: string }[] = [
  { id: 'same_character', labelVi: 'Cùng nhân vật', labelEn: 'Same Character' },
  { id: 'creative_fusion', labelVi: 'Fusion sáng tạo', labelEn: 'Creative Fusion' },
  { id: 'anime', labelVi: 'Anime Battle', labelEn: 'Anime Battle' },
  { id: 'historical', labelVi: 'Lịch sử', labelEn: 'Historical' },
  { id: 'original', labelVi: 'Nguyên bản (OC)', labelEn: 'Original (OC)' },
];

export function CosplayArenaView({
  lang,
  currentUser,
  battles,
  eligibleOptInPosts,
  userBattleVotes,
  onRequireSignIn,
  onBattleCreated,
  onBattleVoted,
  onOpenCamera,
  onNotify,
}: CosplayArenaViewProps) {
  const [selectedMode, setSelectedMode] = useState<'all' | BattleMode>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [newMode, setNewMode] = useState<BattleMode>('same_character');
  const [newTitle, setNewTitle] = useState('');
  const [postAId, setPostAId] = useState<string>('');
  const [postBId, setPostBId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [votingBattleId, setVotingBattleId] = useState<string | null>(null);

  const visibleBattles = useMemo(
    () =>
      selectedMode === 'all'
        ? battles
        : battles.filter((b) => b.mode === selectedMode),
    [battles, selectedMode]
  );

  const handleVote = async (battle: Battle, choice: 'A' | 'B') => {
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    if (userBattleVotes[battle.id] || votingBattleId === battle.id) return;

    setVotingBattleId(battle.id);
    try {
      const updated = await castBlindBattleVote(battle, currentUser.uid, choice);
      onBattleVoted(battle.id, choice, updated);
      onNotify(
        lang === 'vi'
          ? 'Đã ghi nhận phiếu bầu ẩn danh của bạn!'
          : 'Your blind vote has been recorded!'
      );
    } catch {
      onNotify(
        lang === 'vi'
          ? 'Không thể lưu phiếu bầu lúc này (mỗi tài khoản chỉ bình chọn 1 lần).'
          : 'Could not save vote (limited to 1 vote per account).'
      );
    } finally {
      setVotingBattleId(null);
    }
  };

  const handleCreateBattle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    const pA = eligibleOptInPosts.find((p) => p.id === postAId);
    const pB = eligibleOptInPosts.find((p) => p.id === postBId);
    if (!pA || !pB || pA.id === pB.id || submitting) return;

    setSubmitting(true);
    try {
      const battle = await createCosplayBattle({
        creatorId: currentUser.uid,
        mode: newMode,
        title:
          newTitle.trim() || `${pA.characterName} vs ${pB.characterName}`,
        characterId: pA.characterId === pB.characterId ? pA.characterId : undefined,
        entryA: {
          postId: pA.id,
          authorId: pA.authorId,
          authorDisplayName: pA.authorDisplayName,
          authorUsername: pA.authorUsername,
          characterName: pA.characterName,
          imageUrl: pA.imageUrl,
          caption: pA.caption,
        },
        entryB: {
          postId: pB.id,
          authorId: pB.authorId,
          authorDisplayName: pB.authorDisplayName,
          authorUsername: pB.authorUsername,
          characterName: pB.characterName,
          imageUrl: pB.imageUrl,
          caption: pB.caption,
        },
      });

      onBattleCreated(battle);
      setCreateOpen(false);
      setNewTitle('');
      setPostAId('');
      setPostBId('');
      onNotify(
        lang === 'vi'
          ? 'Đã mở trận đấu Cosplay Arena mới!'
          : 'New Cosplay Arena battle launched!'
      );
    } catch {
      onNotify(
        lang === 'vi' ? 'Không thể tạo trận đấu lúc này.' : 'Unable to create battle right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-6" aria-labelledby="arena-heading">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1
            id="arena-heading"
            className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 flex items-center gap-2.5"
          >
            <Swords className="w-7 h-7 text-violet-600 dark:text-violet-400" />
            {lang === 'vi' ? 'Đấu trường Cosplay Arena' : 'Cosplay Arena'}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1 max-w-2xl">
            {lang === 'vi'
              ? 'Bình chọn mù công bằng (ẩn tên tác giả & tỉ số cho tới khi bạn chọn) — chỉ gồm bài đăng tự nguyện tham gia.'
              : 'Fair blind voting (identities and tallies hidden until you vote) featuring opt-in community cosplays only.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen((v) => !v)}
          className="min-h-[42px] px-4 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          {lang === 'vi' ? 'Mở trận đấu mới' : 'Start Opt-In Battle'}
        </button>
      </div>

      {/* Mode Filters */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedMode('all')}
          className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 ${
            selectedMode === 'all'
              ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
              : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300'
          }`}
        >
          {lang === 'vi' ? 'Tất cả chế độ' : 'All Modes'}
        </button>
        {BATTLE_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setSelectedMode(m.id)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 ${
              selectedMode === m.id
                ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300'
            }`}
          >
            {lang === 'vi' ? m.labelVi : m.labelEn}
          </button>
        ))}
      </div>

      {/* Create Opt-In Battle Panel */}
      {createOpen && (
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-violet-200 dark:border-violet-800/70 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-zinc-950 dark:text-zinc-50">
              {lang === 'vi'
                ? 'Ghép cặp trận đấu từ các bài đăng đã đồng ý tham gia Arena'
                : 'Pair Two Opt-In Community Posts'}
            </h2>
            <span className="text-xs font-mono-tabular text-zinc-500">
              {eligibleOptInPosts.length} {lang === 'vi' ? 'bài đủ điều kiện' : 'opt-in posts'}
            </span>
          </div>

          {eligibleOptInPosts.length < 2 ? (
            <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950 p-4 text-xs text-zinc-600 dark:text-zinc-400 space-y-3">
              <p>
                {lang === 'vi'
                  ? 'Cần tối thiểu 2 bài đăng thật của cộng đồng đã tích chọn "Cho phép tham gia Đấu trường Cosplay" khi đăng bài. Iconify tuyệt đối không tạo thí sinh ảo hay lượt bình chọn giả.'
                  : 'At least 2 real published posts with "Allow Cosplay Arena opt-in" enabled are needed. Iconify never creates fake contestants or synthetic votes.'}
              </p>
              <button
                type="button"
                onClick={onOpenCamera}
                className="px-4 py-2 rounded-xl bg-violet-600 text-white font-semibold"
              >
                {lang === 'vi' ? 'Chụp & đăng bài tham gia Arena' : 'Capture & Publish an Arena Entry'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleCreateBattle} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                    {lang === 'vi' ? 'Chế độ đấu' : 'Battle Mode'}
                  </span>
                  <select
                    value={newMode}
                    onChange={(e) => setNewMode(e.target.value as BattleMode)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  >
                    {BATTLE_MODES.map((m) => (
                      <option key={m.id} value={m.id}>
                        {lang === 'vi' ? m.labelVi : m.labelEn}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                    {lang === 'vi' ? 'Tiêu đề trận đấu' : 'Battle Title'}
                  </span>
                  <input
                    type="text"
                    maxLength={100}
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder={lang === 'vi' ? 'VD: Gojo Showdown #1' : 'e.g., Gojo Showdown #1'}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-semibold text-zinc-700 dark:text-zinc-300">Entry A</span>
                  <select
                    required
                    value={postAId}
                    onChange={(e) => setPostAId(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="">{lang === 'vi' ? 'Chọn bài A...' : 'Select post A...'}</option>
                    {eligibleOptInPosts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.characterName} · @{p.authorUsername}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="font-semibold text-zinc-700 dark:text-zinc-300">Entry B</span>
                  <select
                    required
                    value={postBId}
                    onChange={(e) => setPostBId(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="">{lang === 'vi' ? 'Chọn bài B...' : 'Select post B...'}</option>
                    {eligibleOptInPosts
                      .filter((p) => p.id !== postAId)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.characterName} · @{p.authorUsername}
                        </option>
                      ))}
                  </select>
                </label>
              </div>

              <button
                type="submit"
                disabled={!postAId || !postBId || submitting}
                className="min-h-[42px] px-5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-45 text-white font-bold"
              >
                {submitting
                  ? '...'
                  : lang === 'vi'
                  ? 'Khởi tạo trận đấu'
                  : 'Launch Battle'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Active Battles List */}
      {visibleBattles.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-10 text-center space-y-4">
          <Trophy className="w-9 h-9 mx-auto text-violet-600 dark:text-violet-400" />
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-base font-bold text-zinc-950 dark:text-zinc-50">
              {lang === 'vi'
                ? 'Chưa có trận đấu Cosplay Arena đang diễn ra'
                : 'No Active Cosplay Arena Battles Yet'}
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {lang === 'vi'
                ? 'Mọi trận đấu trong Cosplay Arena đều sử dụng ảnh thật được người dùng tự nguyện bật tùy chọn tham gia và phiếu bầu thực từ tài khoản đã đăng nhập.'
                : 'All Cosplay Arena battles feature real opt-in community creations and verified 1-vote-per-account blind voting.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onOpenCamera}
              className="min-h-[44px] px-5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Flame className="w-4 h-4" />
              {lang === 'vi' ? 'Chụp ảnh Cosplay tham gia' : 'Create Cosplay Entry'}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {visibleBattles.map((battle) => {
            const myVote = userBattleVotes[battle.id];
            const revealed = Boolean(myVote);
            const pct = computeBlindBattlePercentages(battle.votesA, battle.votesB);
            const modeMeta = BATTLE_MODES.find((m) => m.id === battle.mode);

            return (
              <article
                key={battle.id}
                className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800/80 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold text-violet-700 dark:text-violet-400">
                      {modeMeta ? (lang === 'vi' ? modeMeta.labelVi : modeMeta.labelEn) : battle.mode}
                    </div>
                    <h3 className="text-base font-bold text-zinc-950 dark:text-zinc-50">
                      {battle.title}
                    </h3>
                  </div>

                  <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                    {revealed ? (
                      <span className="font-mono-tabular font-semibold text-zinc-700 dark:text-zinc-200">
                        {battle.totalVotes} {lang === 'vi' ? 'phiếu bầu' : 'votes'}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold">
                        <EyeOff className="w-3.5 h-3.5" />
                        {lang === 'vi' ? 'Bình chọn mù · Ẩn kết quả' : 'Blind Vote · Results Hidden'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Side-by-side Entries */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {(['A', 'B'] as const).map((side) => {
                    const entry = side === 'A' ? battle.entryA : battle.entryB;
                    const sidePct = side === 'A' ? pct.pctA : pct.pctB;
                    const sideVotes = side === 'A' ? battle.votesA : battle.votesB;
                    const chosen = myVote === side;

                    return (
                      <div
                        key={side}
                        className={`rounded-2xl border overflow-hidden flex flex-col ${
                          chosen
                            ? 'border-violet-600 dark:border-violet-400'
                            : 'border-zinc-200/80 dark:border-zinc-800'
                        }`}
                      >
                        <div className="aspect-[3/4] max-h-[340px] bg-zinc-100 dark:bg-zinc-950 relative">
                          <SafeImage
                            src={entry.imageUrl}
                            alt={`${entry.characterName} — Entry ${side}`}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3.5 py-2.5 text-white">
                            <div className="text-xs font-bold">
                              {lang === 'vi' ? `Ứng viên ${side}` : `Entry ${side}`} · {entry.characterName}
                            </div>
                            <div className="text-[11px] text-white/80">
                              {revealed
                                ? `${entry.authorDisplayName} (@${entry.authorUsername})`
                                : lang === 'vi'
                                ? 'Ẩn danh cho tới khi bạn bình chọn'
                                : 'Creator hidden until you vote'}
                            </div>
                          </div>
                        </div>

                        <div className="p-3 bg-zinc-50 dark:bg-zinc-950">
                          {revealed ? (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-xs font-semibold">
                                <span className="flex items-center gap-1 text-zinc-900 dark:text-zinc-100">
                                  {chosen && <Check className="w-3.5 h-3.5 text-violet-600" />}
                                  {chosen
                                    ? lang === 'vi'
                                      ? 'Lựa chọn của bạn'
                                      : 'Your pick'
                                    : `${lang === 'vi' ? 'Ứng viên' : 'Entry'} ${side}`}
                                </span>
                                <span className="font-mono-tabular text-violet-700 dark:text-violet-300">
                                  {sidePct}% ({sideVotes})
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                                <div
                                  className={`h-full transition-all ${
                                    chosen ? 'bg-violet-600' : 'bg-blue-500/70'
                                  }`}
                                  style={{ width: `${sidePct}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleVote(battle, side)}
                              disabled={votingBattleId === battle.id}
                              className="w-full min-h-[42px] rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-bold transition-colors"
                            >
                              {lang === 'vi'
                                ? `Bình chọn Ứng viên ${side}`
                                : `Vote for Entry ${side}`}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <p className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  {lang === 'vi'
                    ? 'Mỗi tài khoản đã đăng nhập chỉ được bình chọn 1 lần cho mỗi trận đấu. Không xếp hạng ngoại hình thật.'
                    : 'Strictly 1 vote per authenticated account per battle. Creative cosplay craft only — never attractiveness ranking.'}
                </p>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
