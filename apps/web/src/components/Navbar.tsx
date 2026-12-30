import React, { useState, useEffect } from 'react';
import { Music, X, Play, Pause } from 'lucide-react';
import { INSTALLER_URL, REPO_URL } from '../lib/cache';

export const Navbar: React.FC = () => {
  const [timeStr, setTimeStr] = useState('9:41 am');
  const [showIpod, setShowIpod] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTimeStr(
        now
          .toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
          })
          .toLowerCase()
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 10000);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      <header className="sticky top-0 z-50 w-full h-10 bg-[#F5F5F5]/95 backdrop-blur-sm border-b border-[#E5E5E5] px-4 text-xs font-mono select-none">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between text-[#000000]">
          {/* Left: Brand + Nav */}
          <div className="flex items-center space-x-6">
            <a href="#" className="font-sans font-medium text-sm text-[#000000] tracking-tight hover:opacity-75">
              heyclicky
            </a>
            <nav className="hidden md:flex items-center space-x-5 text-[#595959]">
              <a href="#playground" className="hover:text-[#000000] transition-colors">playground</a>
              <a href="#features" className="hover:text-[#000000] transition-colors">features</a>
              <a href="#open-source-free" className="hover:text-[#000000] transition-colors">free</a>
              <a href="#trust" className="hover:text-[#000000] transition-colors">trust</a>
              <a href="#changelog" className="hover:text-[#000000] transition-colors">changelog</a>
              <a
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="hover:text-[#000000] transition-colors"
              >
                open-source
              </a>
            </nav>
          </div>

          {/* Center: Winking Keyboard-Shortcut Mark */}
          <div className="flex items-center justify-center" title="ctrl + alt push-to-talk">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#000000"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="opacity-90"
              aria-label="heyclicky smiley mark"
            >
              <circle cx="12" cy="12" r="9.5" />
              <line x1="7.5" y1="10" x2="10.5" y2="10" />
              <circle cx="15.5" cy="10" r="1" fill="#000000" />
              <path d="M8 14.8a4.2 4.2 0 0 0 8 0" />
            </svg>
          </div>

          {/* Right: Clock, iPod Easter Egg & Download */}
          <div className="flex items-center space-x-4">
            <button
              type="button"
              onClick={() => setShowIpod(true)}
              title="Click for hidden iPod easter egg"
              className="p-1 hover:bg-[#E5E5E5] rounded transition-colors flex items-center space-x-1 text-[#595959] hover:text-[#000000]"
            >
              <Music className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">ipod touch</span>
            </button>
            <span className="text-[#595959] hidden sm:inline">{timeStr}</span>
            <a
              href={INSTALLER_URL}
              className="text-[#005EC4] font-sans font-medium hover:underline text-xs"
            >
              get heyclicky
            </a>
          </div>
        </div>
      </header>

      {/* Hidden iPod Touch Easter Egg Modal */}
      {showIpod && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
          onClick={() => setShowIpod(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-72 bg-[#1A1A1A] rounded-3xl p-5 border-4 border-[#333333] shadow-2xl text-white relative"
          >
            <button
              type="button"
              onClick={() => setShowIpod(false)}
              className="absolute top-3 right-3 text-gray-400 hover:text-white"
              aria-label="Close iPod Touch"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="text-center font-mono text-[10px] text-gray-400 mb-2">heyclicky classic ipod</div>
            <div className="w-full h-32 bg-sky-950/80 rounded-xl border border-sky-800/50 p-3 flex flex-col justify-between text-xs font-mono">
              <div>
                <div className="text-sky-300 font-sans font-medium">clicky theme — lofi</div>
                <div className="text-sky-400/80 text-[10px]">hold ctrl + alt to vibe</div>
              </div>
              <div className="space-y-1">
                <div className="w-full bg-sky-900 h-1.5 rounded-full overflow-hidden">
                  <div className={`bg-sky-400 h-full transition-all ${isPlaying ? 'w-2/3 animate-pulse' : 'w-1/4'}`} />
                </div>
                <div className="flex justify-between text-[9px] text-sky-400/70">
                  <span>{isPlaying ? '1:24' : '0:42'}</span>
                  <span>3:18</span>
                </div>
              </div>
            </div>

            <div className="mt-5 mx-auto w-36 h-36 rounded-full bg-[#2A2A2A] border border-[#3A3A3A] flex items-center justify-center relative shadow-inner">
              <span className="absolute top-2 text-[10px] text-gray-300 uppercase tracking-widest font-mono">menu</span>
              <span className="absolute bottom-2 text-[10px] text-gray-300 font-mono" aria-hidden="true">play/pause</span>
              <span className="absolute left-3 text-[10px] text-gray-300 font-mono" aria-hidden="true">&laquo;</span>
              <span className="absolute right-3 text-[10px] text-gray-300 font-mono" aria-hidden="true">&raquo;</span>
              <button
                type="button"
                onClick={() => setIsPlaying(!isPlaying)}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-14 h-14 rounded-full bg-[#1A1A1A] hover:bg-[#222222] border border-[#333333] flex items-center justify-center active:scale-95 transition-transform"
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 text-gray-200" />
                ) : (
                  <Play className="w-5 h-5 text-gray-200 translate-x-0.5" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
