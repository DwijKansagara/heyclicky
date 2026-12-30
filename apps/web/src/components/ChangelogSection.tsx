import React from 'react';

export const ChangelogSection: React.FC = () => {
  return (
    <section id="changelog" className="w-full bg-[#F5F5F5] py-20 px-4 border-t border-[#E5E5E5]">
      <div className="max-w-4xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <div className="font-mono text-xs text-[#595959] lowercase mb-2">release history</div>
          <h2 className="font-sans font-medium text-3xl sm:text-4xl text-[#000000] lowercase tracking-tight">
            changelog &amp; updates
          </h2>
          <p className="mt-3 text-sm text-[#595959] lowercase font-sans">
            native windows speed, active gemini free-tier models, and verified web performance.
          </p>
        </div>

        <div className="space-y-6">
          <div className="bg-card rounded-lg p-6 sm:p-8 border border-[#E0E0E0] shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#F0F0F0] gap-2">
              <div className="flex items-center space-x-3">
                <span className="font-mono text-xs px-2.5 py-1 rounded-md bg-[#0F7FFF]/15 text-[#005EC4] font-medium">
                  v1.2.0 (rust + tauri v2)
                </span>
                <span className="font-sans font-medium text-base text-[#000000] lowercase">
                  native windows rewrite &amp; performance overhaul
                </span>
              </div>
              <span className="font-mono text-xs text-[#595959]">december 2026</span>
            </div>

            <ul className="mt-5 space-y-3 font-sans text-xs text-[#444444] lowercase leading-relaxed">
              <li className="flex items-start space-x-2.5">
                <span className="font-mono text-[#0F7FFF] font-bold">&bull;</span>
                <span><strong className="text-[#000000]">rust + tauri v2 desktop app:</strong> replaced bloated electron shell with native win32 api tray popover, per-pixel click-through overlay (ws_ex_layered | ws_ex_transparent | ws_ex_noactivate), and wda_excludefromcapture screen exclusion.</span>
              </li>
              <li className="flex items-start space-x-2.5">
                <span className="font-mono text-[#0F7FFF] font-bold">&bull;</span>
                <span><strong className="text-[#000000]">native win32 wh_keyboard_ll hook:</strong> detects left/right ctrl+alt press &amp; release globally with instant barge-in and escape cancel — never blocks ctrl+alt+del.</span>
              </li>
              <li className="flex items-start space-x-2.5">
                <span className="font-mono text-[#0F7FFF] font-bold">&bull;</span>
                <span><strong className="text-[#000000]">active google gemini models + cloudflare worker:</strong> defaults to gemini-3.5-flash-lite with gemini-3.8-flash fallback, dynamic /v1beta/models discovery, and an edge-cached worker/src/index.ts proxy.</span>
              </li>
              <li className="flex items-start space-x-2.5">
                <span className="font-mono text-[#0F7FFF] font-bold">&bull;</span>
                <span><strong className="text-[#000000]">free microsoft edge neural tts:</strong> 8 curated natural voices with sentence-chunked streaming playback and windows sapi5 offline fallback (zero extra keys).</span>
              </li>
              <li className="flex items-start space-x-2.5">
                <span className="font-mono text-[#0F7FFF] font-bold">&bull;</span>
                <span><strong className="text-[#000000]">web speed &amp; parity fixes:</strong> real official youtube demo ids, webp lazy posters, verbatim farza founder note, debounced search + abortcontroller, pagination, immutable asset caching, and zero mojibake.</span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
};
