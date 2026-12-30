import React, { useState, useRef, useEffect } from 'react';
import { Mic, Navigation, Edit3, Eye, Volume2, Layers, CheckCircle2, Play, Search, ExternalLink } from 'lucide-react';

interface FeatureCardProps {
  icon: React.ReactNode;
  tag: string;
  title: string;
  description: string;
  badge: string;
  bullets: string[];
}

const FeatureCard: React.FC<FeatureCardProps> = ({ icon, tag, title, description, badge, bullets }) => (
  <div className="bg-card rounded-lg p-6 border border-[#E0E0E0] shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between">
    <div>
      <div className="flex items-center justify-between mb-4">
        <div className="w-10 h-10 rounded-full bg-[#F5F5F5] border border-[#E0E0E0] flex items-center justify-center text-[#000000]">
          {icon}
        </div>
        <div className="flex items-center space-x-2">
          <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 border border-sky-200 lowercase">
            {badge}
          </span>
          <span className="font-mono text-[11px] text-[#595959]">{tag}</span>
        </div>
      </div>
      <h3 className="font-sans font-medium text-lg text-[#000000] lowercase mb-2">{title}</h3>
      <p className="font-sans text-sm text-[#555555] lowercase leading-relaxed mb-4">{description}</p>
    </div>
    <ul className="space-y-1.5 pt-4 border-t border-[#F0F0F0] font-sans text-xs text-[#444444] lowercase">
      {bullets.map((b) => (
        <li key={b} className="flex items-start">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#221898] mr-2 mt-0.5 shrink-0" />
          <span>{b}</span>
        </li>
      ))}
    </ul>
  </div>
);

const DEMO_VIDEOS = [
  { id: 'ER8TCqFjaYI', title: 'hi im clicky', tag: 'launch', author: 'farzatv' },
  { id: 'nT16HPxYX-s', title: 'we built an ai that draws on your screen', tag: 'drawing', author: 'heyclicky' },
  { id: 'YlW_-hdw7hs', title: 'introducing real-time graphics', tag: 'graphics', author: 'heyclicky' },
  { id: 'xOkfw1_ePhg', title: 'we shipped something new', tag: '3d', author: 'farzatv' },
  { id: 'bLnkvjw7j84', title: 'introducing spatial context', tag: 'vision', author: 'heyclicky' },
  { id: 'km54y7Xd_7g', title: 'introducing screen-aware dictation', tag: 'voice', author: 'heyclicky' },
  { id: 'qlFgqOVcfdg', title: 'introducing agent buddies', tag: 'agents', author: 'heyclicky' },
  { id: 'xd6zqghDDb0', title: 'heyclicky is now on windows', tag: 'windows', author: 'heyclicky' },
  { id: 'GRuNsFM_CBU', title: 'our new logo is a keyboard shortcut', tag: 'design', author: 'heyclicky' },
  { id: '46t-mCH-AQw', title: "the world's cutest ai interface", tag: 'ui', author: 'heyclicky' },
  { id: 'ZX9A31WoBEs', title: 'open source ai teacher walkthrough', tag: 'architecture', author: 'techwealth hub' },
  { id: 'X6XrWjWZeJ4', title: 'master any app in minutes', tag: 'walkthrough', author: 'scaler' },
];

const PAGE_SIZE = 6;

export const FeaturesSection: React.FC = () => {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [fallbackIds, setFallbackIds] = useState<Record<string, boolean>>({});
  const debounceRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const handleSearch = (val: string) => {
    setQuery(val);
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    if (abortRef.current) abortRef.current.abort();

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    debounceRef.current = window.setTimeout(() => {
      if (!ctrl.signal.aborted) {
        setDebouncedQuery(val.trim().toLowerCase());
        setVisibleCount(PAGE_SIZE);
      }
    }, 350);
  };

  const filteredVideos = debouncedQuery
    ? DEMO_VIDEOS.filter(
        (v) =>
          v.title.toLowerCase().includes(debouncedQuery) ||
          v.tag.toLowerCase().includes(debouncedQuery) ||
          v.author.toLowerCase().includes(debouncedQuery)
      )
    : DEMO_VIDEOS;

  const pageVideos = filteredVideos.slice(0, visibleCount);
  const hasMore = visibleCount < filteredVideos.length;

  // Incremental loading via IntersectionObserver
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((c) => Math.min(filteredVideos.length, c + PAGE_SIZE));
        }
      },
      { rootMargin: '120px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, filteredVideos.length]);

  return (
    <section id="features" className="w-full bg-[#F5F5F5] py-20 px-4 border-t border-[#E5E5E5]">
      <div className="max-w-6xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <div className="font-mono text-xs text-[#595959] lowercase mb-2">windows 10/11 native</div>
          <h2 className="font-sans font-medium text-3xl sm:text-4xl text-[#000000] lowercase tracking-tight">
            built in rust + tauri v2
          </h2>
          <p className="mt-3 text-sm text-[#595959] lowercase font-sans">
            tiny native binary, zero console flash, per-pixel click-through overlay, and zero paywalls.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <FeatureCard
            icon={<Mic className="w-5 h-5 text-black" />}
            tag="01"
            title="ctrl+alt voice hook"
            badge="wh_keyboard_ll"
            description="native win32 low-level keyboard hook catches bare ctrl+alt press and release globally across fullscreen apps."
            bullets={[
              'instant barge-in when interrupting speech',
              'escape cancels cleanly with zero stuck keys',
              'hold-to-talk or tap-to-toggle modes',
            ]}
          />
          <FeatureCard
            icon={<Eye className="w-5 h-5 text-black" />}
            tag="02"
            title="multi-monitor vision"
            badge="dpi aware v2"
            description="captures the active monitor at hotkey press, excludes clicky itself from capture, and maps dpi scaling accurately."
            bullets={[
              'supports 100%, 125%, 150%, 200% scaling',
              'handles negative multi-monitor origins',
              'never stores screenshots to disk',
            ]}
          />
          <FeatureCard
            icon={<Navigation className="w-5 h-5 text-black" />}
            tag="03"
            title="bezier arc pointing"
            badge="[point:...]"
            description="vibrant blue clicky cursor flies along a cubic bezier curve to the exact ui element with a glowing ripple pill."
            bullets={[
              'spring follow physics (~0.2s response)',
              'kaomoji mood skins & color picker',
              'transient mode fades out 1s after reply',
            ]}
          />
          <FeatureCard
            icon={<Edit3 className="w-5 h-5 text-black" />}
            tag="04"
            title="on-screen drawing"
            badge="[draw:...]"
            description="draws smooth animated circles, arrows, bounding boxes, and highlights directly over any windows app."
            bullets={[
              'per-pixel click-through everywhere else',
              'tappable follow-up chips on hover',
              'interactive walkthrough checklists',
            ]}
          />
          <FeatureCard
            icon={<Volume2 className="w-5 h-5 text-black" />}
            tag="05"
            title="free edge neural tts"
            badge="zero api key"
            description="speaks naturally using 8 curated microsoft edge neural voices with sentence-chunked streaming playback."
            bullets={[
              'starts talking on the first sentence',
              'instant cancel on ctrl+alt barge-in',
              'windows sapi5 offline fallback',
            ]}
          />
          <FeatureCard
            icon={<Layers className="w-5 h-5 text-black" />}
            tag="06"
            title="gemini + worker proxy"
            badge="free tier"
            description="wired to active google gemini free-tier models (gemini-3.5-flash-lite & 3.8-flash) with optional cloudflare proxy."
            bullets={[
              'live model discovery & validation',
              'windows credential manager key storage',
              'optional edge-cached worker/src/index.ts',
            ]}
          />
        </div>

        {/* Paginated, Searchable Official Video Gallery */}
        <div className="mt-20 pt-14 border-t border-[#E5E5E5]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
            <div>
              <h3 className="font-sans font-medium text-2xl text-[#000000] lowercase">demo reel</h3>
              <p className="text-xs font-mono text-[#595959] lowercase mt-1">
                showing {pageVideos.length} of {filteredVideos.length} verified heyclicky videos
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="search demos (drawing, voice...)"
                aria-label="Search demo videos"
                className="w-full pl-9 pr-3 py-2 rounded-full bg-white border border-[#D5D5D5] text-xs font-mono lowercase focus:outline-none focus:border-[#0F7FFF]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {pageVideos.map((vid) => {
              const src = fallbackIds[vid.id]
                ? `https://i.ytimg.com/vi/${vid.id}/hqdefault.jpg`
                : `https://i.ytimg.com/vi_webp/${vid.id}/mqdefault.webp`;
              return (
                <a
                  key={vid.id}
                  href={`https://www.youtube.com/watch?v=${vid.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="bg-white rounded-lg border border-[#D5D5D5] shadow-sm overflow-hidden hover:-translate-y-0.5 transition-transform group"
                >
                  <div className="relative bg-[#1A1A1A] aspect-video overflow-hidden">
                    <img
                      src={src}
                      alt={vid.title}
                      width={320}
                      height={180}
                      loading="lazy"
                      decoding="async"
                      onError={() => setFallbackIds((prev) => ({ ...prev, [vid.id]: true }))}
                      className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                      <span className="w-9 h-9 rounded-full bg-white/90 text-[#000000] flex items-center justify-center shadow">
                        <Play className="w-4 h-4 fill-current translate-x-0.5" />
                      </span>
                    </div>
                  </div>
                  <div className="p-3.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-sans text-xs font-medium text-[#000000] lowercase truncate">
                        {vid.title}
                      </div>
                      <div className="font-mono text-[10px] text-[#595959] lowercase mt-0.5">
                        {vid.author} &middot; {vid.tag}
                      </div>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-[#595959] shrink-0" />
                  </div>
                </a>
              );
            })}
          </div>

          {hasMore && (
            <div ref={sentinelRef} className="mt-8 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => Math.min(filteredVideos.length, c + PAGE_SIZE))}
                className="px-6 py-2 rounded-full bg-white hover:bg-[#EFEFEF] border border-[#CCCCCC] text-xs font-mono text-[#000000] lowercase"
              >
                load more demos ({filteredVideos.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
