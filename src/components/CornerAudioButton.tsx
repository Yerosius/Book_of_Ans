interface CornerAudioButtonProps {
  musicEnabled: boolean;
  soundEnabled: boolean;
  onToggleAllAudio: () => void;
}

export function CornerAudioButton({
  musicEnabled,
  soundEnabled,
  onToggleAllAudio,
}: CornerAudioButtonProps) {
  const isAudioOn = musicEnabled || soundEnabled;

  return (
    <button
      type="button"
      data-testid="corner-audio-btn"
      data-audio-state={isAudioOn ? 'playing' : 'muted'}
      aria-pressed={isAudioOn}
      aria-label={isAudioOn ? '静音背景音乐与翻页音效' : '开启背景音乐与翻页音效'}
      title={isAudioOn ? '音乐与音效：开启（点击静音）' : '音乐与音效：已静音（点击开启）'}
      onClick={onToggleAllAudio}
      className={`fixed top-3 right-3 z-30 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border shadow-[0_6px_18px_rgba(0,0,0,0.45)] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0cf8b] sm:top-4 sm:right-5 [@media(max-height:540px)]:top-2 [@media(max-height:540px)]:right-2.5 [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7 ${
        isAudioOn
          ? 'border-[#cfa86a]/38 bg-[#141d2c]/95 text-[#ecd8b1] hover:border-[#cfa86a]/70 hover:bg-[#1a263a] hover:text-[#faf1dd]'
          : 'border-[#cfa86a]/20 bg-[#141d2c]/85 text-[#98a3b6] hover:border-[#cfa86a]/45 hover:bg-[#1a263a] hover:text-[#d5dce8]'
      }`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`h-4 w-4 ${isAudioOn ? 'audio-note-spinning text-[#d7b982]' : ''}`}
      >
        {/* Dual-beamed musical eighth note */}
        <path d="M9 17.2V6.6l9-1.7v10.6" />
        <circle cx="6.7" cy="17.2" r="2.3" />
        <circle cx="15.7" cy="15.5" r="2.3" />

        {/* Crisp diagonal mute slash when muted */}
        {!isAudioOn ? (
          <>
            <line
              x1="4.2"
              y1="4.2"
              x2="19.8"
              y2="19.8"
              stroke="#141d2c"
              strokeWidth="3.6"
            />
            <line
              x1="4.2"
              y1="4.2"
              x2="19.8"
              y2="19.8"
              stroke="currentColor"
              strokeWidth="1.9"
            />
          </>
        ) : null}
      </svg>
    </button>
  );
}
