import React, { useState, useRef } from 'react';
import { ChevronDown, Search } from 'lucide-react';

interface FAQItem {
  q: string;
  a: string;
}

const FAQS: FAQItem[] = [
  {
    q: 'how is this completely free with zero paywalls?',
    a: 'this is a free, open-source windows port inspired by farzaa/clicky and heyclicky.com, maintained by dwij kansagara under the mit license. it uses your own free google ai studio gemini api key plus free microsoft edge neural tts — zero subscriptions.',
  },
  {
    q: 'where do i get a free google gemini api key?',
    a: 'visit aistudio.google.com/apikey, sign in with google, and click create api key. paste it once into the heyclicky tray panel — it is saved inside windows credential manager (never plaintext disk files).',
  },
  {
    q: 'which gemini models does heyclicky use?',
    a: 'it defaults to active free-tier gemini-3.5-flash-lite with automatic fallback to gemini-3.8-flash and dynamic model discovery straight from google api so model ids never go stale.',
  },
  {
    q: 'how does the ctrl+alt hotkey work on windows 10/11?',
    a: 'heyclicky installs a native rust win32 low-level keyboard hook (wh_keyboard_ll) that detects bare ctrl+alt press and release globally across browsers, editors, and fullscreen apps, without ever blocking ctrl+alt+del.',
  },
  {
    q: 'does heyclicky record my screen continuously?',
    a: 'no. a jpeg snapshot is taken only when you press ctrl+alt or send a follow-up question. clicky excludes its own overlay from capture, and screenshots are never saved to disk.',
  },
  {
    q: 'can i self-host the cloudflare worker proxy?',
    a: 'yes. the repo includes worker/src/index.ts with cors, sse streaming, cloudflare cache api, wrangler.toml, and .dev.vars.example so you can keep your gemini api key off desktop binaries.',
  },
];

export const FAQSection: React.FC = () => {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const timerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleSearch = (val: string) => {
    setQuery(val);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (abortRef.current) abortRef.current.abort();

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    timerRef.current = window.setTimeout(() => {
      if (!ctrl.signal.aborted) {
        setDebouncedQuery(val.trim().toLowerCase());
      }
    }, 350);
  };

  const filtered = debouncedQuery
    ? FAQS.filter(
        (f) => f.q.toLowerCase().includes(debouncedQuery) || f.a.toLowerCase().includes(debouncedQuery)
      )
    : FAQS;

  return (
    <section className="w-full bg-[#F5F5F5] py-20 px-4 border-t border-[#E5E5E5]">
      <div className="max-w-3xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <div className="font-mono text-xs text-[#595959] lowercase mb-2">frequently asked questions</div>
          <h2 className="font-sans font-medium text-3xl sm:text-4xl text-[#000000] lowercase tracking-tight">
            everything you need to know
          </h2>
        </div>

        <div className="relative mb-6">
          <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="search questions (api key, hotkey, privacy...)"
            aria-label="Search FAQ"
            className="w-full pl-9 pr-4 py-2.5 rounded-full bg-white border border-[#D5D5D5] text-xs font-mono lowercase focus:outline-none focus:border-[#0F7FFF]"
          />
        </div>

        <div className="space-y-3">
          {filtered.map((faq, idx) => {
            const isOpen = openIdx === idx;
            return (
              <div key={faq.q} className="bg-card rounded-lg border border-[#E0E0E0] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                  className="w-full px-5 py-4 text-left flex items-center justify-between text-sm font-sans font-medium text-[#000000] lowercase hover:bg-[#FAFAFA]"
                >
                  <span>{faq.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#595959] transition-transform duration-200 shrink-0 ml-4 ${
                      isOpen ? 'rotate-180 text-[#000000]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-5 pt-1 text-xs font-sans text-[#555555] lowercase leading-relaxed border-t border-[#F0F0F0]">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="text-center text-xs font-mono text-[#595959] py-6 lowercase">
              no matching questions found.
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
