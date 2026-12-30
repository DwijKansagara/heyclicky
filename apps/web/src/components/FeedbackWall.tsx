import React from 'react';
import { ExternalLink } from 'lucide-react';

interface Reaction {
  name: string;
  handle: string;
  date: string;
  quote: string;
  url: string;
  initials: string;
}

const OFFICIAL_REACTIONS: Reaction[] = [
  {
    name: 'Greg Brockman',
    handle: '@gdb',
    date: '5/30/26',
    quote: 'GPT Realtime 2 unlocks some real magic',
    url: 'https://x.com/gdb/status/2060955146952077653',
    initials: 'GB',
  },
  {
    name: 'Josh Pigford',
    handle: '@Shpigford',
    date: '4/27/26',
    quote: "dear lord baby jesus please hide this from all the ai grifters so they don't ruin it.",
    url: 'https://x.com/Shpigford/status/2048709008836420092',
    initials: 'JP',
  },
];

export const FeedbackWall: React.FC = () => {
  return (
    <section className="w-full bg-[#F5F5F5] py-20 px-4 border-t border-[#E5E5E5]">
      <div className="max-w-5xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <div className="font-mono text-xs text-[#595959] lowercase mb-2">feedback</div>
          <h2 className="font-sans font-medium text-3xl sm:text-4xl text-[#000000] lowercase tracking-tight">
            they use it everyday
          </h2>
          <p className="mt-3 text-sm text-[#595959] lowercase font-sans">
            public reactions from heyclicky.com community posts (this repo is the free open-source windows port by dwij kansagara).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {OFFICIAL_REACTIONS.map((item) => (
            <a
              key={item.handle}
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className="bg-white rounded-lg border border-[#D5D5D5] shadow-os-window overflow-hidden hover:-translate-y-0.5 transition-transform block"
            >
              <div className="os-titlebar h-7 px-3 flex items-center justify-between">
                <div className="flex items-center space-x-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#FF736A]" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#FEBC2E]" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#19C332]" />
                </div>
                <span className="font-mono text-[10px] text-[#595959] flex items-center gap-1">
                  x.com {item.handle} <ExternalLink className="w-2.5 h-2.5" />
                </span>
              </div>
              <div className="p-6">
                <p className="font-sans text-sm text-[#000000] leading-relaxed mb-5">
                  &ldquo;{item.quote}&rdquo;
                </p>
                <div className="flex items-center justify-between pt-4 border-t border-[#F0F0F0]">
                  <div className="flex items-center space-x-3">
                    <div className="w-8 h-8 rounded-full bg-[#EAEAEA] text-[#000000] font-mono text-xs flex items-center justify-center font-medium">
                      {item.initials}
                    </div>
                    <div>
                      <div className="font-sans font-medium text-xs text-[#000000]">{item.name}</div>
                      <div className="font-mono text-[10px] text-[#595959]">{item.handle} · {item.date}</div>
                    </div>
                  </div>
                  <span className="font-mono text-[10px] text-[#005EC4]">view post</span>
                </div>
              </div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
};
