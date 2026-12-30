import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Download, Play, X, ExternalLink, Archive } from 'lucide-react';
import { Keyboard } from '@lucasmarkes/hairline/react';
import { INSTALLER_URL, PORTABLE_URL } from '../lib/cache';

interface MovWindow {
  id: string;
  filename: string;
  title: string;
  youtubeId: string;
  initialX: number;
  initialY: number;
  width: number;
  rotation: number;
  isLcp?: boolean;
}

// Verified official HeyClicky YouTube demo videos (checked via YouTube oEmbed)
const MOV_WINDOWS: MovWindow[] = [
  {
    id: 'hello',
    filename: 'hello.mov',
    title: 'hi im clicky',
    youtubeId: 'ER8TCqFjaYI',
    initialX: 30,
    initialY: 10,
    width: 310,
    rotation: -1.5,
    isLcp: true,
  },
  {
    id: 'draw',
    filename: 'heyclicky-draw.mov',
    title: 'we built an ai that draws on your screen',
    youtubeId: 'nT16HPxYX-s',
    initialX: 900,
    initialY: 20,
    width: 310,
    rotation: 1.5,
  },
  {
    id: 'realtime',
    filename: 'it-draws-too-omg.mov',
    title: 'introducing real-time graphics',
    youtubeId: 'YlW_-hdw7hs',
    initialX: 50,
    initialY: 320,
    width: 310,
    rotation: 1,
  },
  {
    id: 'agents',
    filename: 'usecase.mov',
    title: 'introducing agent buddies',
    youtubeId: 'qlFgqOVcfdg',
    initialX: 890,
    initialY: 320,
    width: 310,
    rotation: -1.2,
  },
  {
    id: 'windows',
    filename: 'windows.mov',
    title: 'heyclicky is now on windows',
    youtubeId: 'xd6zqghDDb0',
    initialX: 465,
    initialY: 390,
    width: 310,
    rotation: 0.4,
  },
];

export const DesktopHero: React.FC = () => {
  const shouldReduceMotion = useReducedMotion();
  const [activeZIndex, setActiveZIndex] = useState<Record<string, number>>({});
  const [activeVideo, setActiveVideo] = useState<{ id: string; title: string; filename: string } | null>(null);
  const [fallbackIds, setFallbackIds] = useState<Record<string, boolean>>({});

  const bringToFront = (id: string) => {
    const highest = Math.max(10, ...Object.values(activeZIndex)) + 1;
    setActiveZIndex((prev) => ({ ...prev, [id]: highest }));
  };

  return (
    <section className="relative w-full min-h-[780px] bg-desktop-dots pt-14 pb-20 px-4 overflow-hidden select-none">
      {/* Centered Main Stage */}
      <div className="relative z-10 max-w-4xl mx-auto text-center flex flex-col items-center">
        <div className="mb-3 font-mono text-xs text-[#595959] tracking-widest" aria-hidden="true">
          ^ &omega; ^ &nbsp;&middot;&nbsp; {'{ ^-^ }'} &nbsp;&middot;&nbsp; (&not;_&not;)
        </div>

        <motion.h1
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="font-sans font-medium text-6xl sm:text-7xl md:text-[88px] leading-none tracking-tight text-[#000000] lowercase"
        >
          heyclicky
        </motion.h1>

        <motion.p
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.08 }}
          className="mt-4 text-base sm:text-lg text-[#333333] max-w-xl font-sans lowercase leading-relaxed"
        >
          an ai buddy that lives next to your windows cursor. talks, points, draws, and teaches you any app — 100% free &amp; open source.
        </motion.p>

        {/* Primary Aqua Glass CTA + Portable ZIP */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.3, delay: 0.14 }}
          className="mt-7 flex flex-col items-center"
        >
          <div className="flex flex-wrap items-center justify-center gap-3">
            <a
              href={INSTALLER_URL}
              className="btn-aqua-glass px-8 py-3.5 text-base sm:text-[18px] font-medium shadow-aqua-glass group"
            >
              <Download className="w-5 h-5 mr-2.5 text-[#000000] group-hover:translate-y-0.5 transition-transform" />
              <span>download for windows (.exe)</span>
            </a>
            <a
              href={PORTABLE_URL}
              className="px-5 py-3 rounded-full bg-white hover:bg-[#EFEFEF] border border-[#CCCCCC] text-sm font-medium text-[#000000] lowercase inline-flex items-center transition-colors shadow-sm"
            >
              <Archive className="w-4 h-4 mr-2" />
              portable (.zip)
            </a>
          </div>

          <div className="mt-4 text-xs font-mono text-[#595959] max-w-xl text-center lowercase leading-relaxed">
            windows 10/11 &middot; made by <span className="text-[#000000] font-medium">dwij kansagara</span> &middot; mit licensed port of farzaa/clicky &middot; google gemini + edge neural tts
          </div>

          {/* Interactive Isometric Hairline Keyboard */}
          <div
            aria-hidden="true"
            className="mt-7 inline-flex items-center gap-4 px-5 py-3 rounded-xl bg-white/95 border border-[#D5D5D5] shadow-sm"
          >
            <Keyboard
              theme="light"
              play={!shouldReduceMotion}
              intensity={0.7}
              className="w-24 h-16 text-[#221898]"
            />
            <div className="text-left font-mono text-[11px] leading-snug text-[#444444] lowercase">
              <div className="text-[#000000] font-medium">ctrl + alt push-to-talk</div>
              <div>win32 hook &middot; zero paywalls &middot; free forever</div>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Draggable Desktop .mov Windows (WebP posters, zero collisions) */}
      <div className="hidden lg:block relative max-w-[1240px] mx-auto h-[600px] -mt-10 pointer-events-none">
        {MOV_WINDOWS.map((win) => {
          const z = activeZIndex[win.id] || 10;
          const imgSrc = fallbackIds[win.id]
            ? `https://i.ytimg.com/vi/${win.youtubeId}/hqdefault.jpg`
            : `https://i.ytimg.com/vi_webp/${win.youtubeId}/mqdefault.webp`;

          return (
            <motion.div
              key={win.id}
              drag
              dragMomentum={false}
              onMouseDown={() => bringToFront(win.id)}
              style={{
                zIndex: z,
                left: win.initialX,
                top: win.initialY,
                width: win.width,
              }}
              initial={{ opacity: 0, scale: 0.94, rotate: win.rotation }}
              animate={{ opacity: 1, scale: 1, rotate: win.rotation }}
              transition={{ duration: 0.35 }}
              whileDrag={{ scale: 1.03, rotate: 0 }}
              className="absolute pointer-events-auto"
            >
              <div className="bg-white rounded-lg shadow-os-window border border-[#D5D5D5] overflow-hidden cursor-grab active:cursor-grabbing">
                <div className="os-titlebar h-6 px-2.5 flex items-center justify-between">
                  <div className="flex items-center space-x-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#FF736A]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#FEBC2E]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#19C332]" />
                  </div>
                  <span className="text-[10px] text-[#777777] font-mono">&times;</span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setActiveVideo({ id: win.youtubeId, title: win.title, filename: win.filename })
                  }
                  className="relative block w-full bg-[#1A1A1A] aspect-video overflow-hidden group cursor-pointer"
                  aria-label={`Play ${win.title}`}
                >
                  <img
                    src={imgSrc}
                    alt={win.title}
                    width={310}
                    height={174}
                    loading={win.isLcp ? 'eager' : 'lazy'}
                    decoding={win.isLcp ? 'sync' : 'async'}
                    fetchPriority={win.isLcp ? 'high' : 'low'}
                    onError={() => setFallbackIds((prev) => ({ ...prev, [win.id]: true }))}
                    className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-black/25 group-hover:bg-black/15 transition-colors flex items-center justify-center">
                    <span className="w-11 h-11 rounded-full bg-white/90 text-[#000000] flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                      <Play className="w-5 h-5 fill-current translate-x-0.5" />
                    </span>
                  </div>
                </button>
              </div>
              <div className="mt-2 text-center font-mono text-[12px] text-[#444444] lowercase">
                {win.filename}
              </div>
            </motion.div>
          );
        })}

        {/* Verbatim Farza Founder's Note Yellow Sticky */}
        <motion.div
          drag
          dragMomentum={false}
          style={{ zIndex: 25, left: 455, top: 65 }}
          className="absolute pointer-events-auto w-[330px] bg-[#FEEA3D] rounded-sm p-5 shadow-sticky-note border border-[#E5D220] -rotate-1 cursor-grab active:cursor-grabbing text-[12px] text-[#1A1A1A] leading-relaxed"
        >
          <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-16 h-4 bg-white/65 border border-white/50 rotate-1" />
          <p className="font-sans lowercase">
            &ldquo;we all have access to the same ai models, yet very few of us unlock their full power! we just believe it&apos;s an interface problem. we wanna take the same frontier models everyone else is using, and make it so this technology can break out of uninspired chat interfaces and clunky terminals. we&apos;re trying to figure out the ai interface the next billion people will use. it&apos;s early! try out what we have today and lmk what you think. | farza, founder&rdquo;
          </p>
          <div className="mt-3 pt-2 border-t border-black/10 font-mono text-[10px] text-[#333333] lowercase">
            mit licensed open-source windows port &middot; made by <strong>dwij kansagara</strong>
          </div>
        </motion.div>
      </div>

      {/* Video Lightbox (Lazy YouTube-nocookie iframe with external fallback) */}
      {activeVideo && (
        <div
          onClick={() => setActiveVideo(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl bg-white rounded-lg shadow-2xl border border-[#D5D5D5] overflow-hidden"
          >
            <div className="os-titlebar h-8 px-4 flex items-center justify-between">
              <span className="font-mono text-xs text-[#444444] lowercase truncate">
                {activeVideo.filename} &mdash; {activeVideo.title}
              </span>
              <div className="flex items-center gap-3">
                <a
                  href={`https://www.youtube.com/watch?v=${activeVideo.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] font-mono text-[#005EC4] hover:underline flex items-center gap-1"
                >
                  youtube <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setActiveVideo(null)}
                  className="text-[#595959] hover:text-[#000000] p-1"
                  aria-label="Close video"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="bg-[#1A1A1A] aspect-video w-full">
              <iframe
                title={activeVideo.title}
                src={`https://www.youtube-nocookie.com/embed/${activeVideo.id}?autoplay=1&rel=0`}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
