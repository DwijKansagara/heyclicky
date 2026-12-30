import React, { useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { Play, Search } from 'lucide-react';

interface DemoTarget {
  id: string;
  prompt: string;
  caption: string;
  x: number; // percent 0..100
  y: number;
  label: string;
  shape: 'circle' | 'box' | 'arrow';
  followups: string[];
}

const DEMO_SCENARIOS: DemoTarget[] = [
  {
    id: 'export',
    prompt: 'where do i export this design?',
    caption: 'right up in the top right corner — hit export and pick png for a crisp transparent asset.',
    x: 84,
    y: 14,
    label: 'export button',
    shape: 'circle',
    followups: ['show shortcut key', 'explain 2x dpi'],
  },
  {
    id: 'layers',
    prompt: 'highlight the layers sidebar',
    caption: 'all your artboards and frames live right along the left sidebar. drag any layer to reorder.',
    x: 17,
    y: 44,
    label: 'layers panel',
    shape: 'box',
    followups: ['group selection', 'rename shortcut'],
  },
  {
    id: 'terminal',
    prompt: 'point at the terminal output',
    caption: 'your build passed down here in the bottom panel — zero warnings, ready to ship.',
    x: 52,
    y: 79,
    label: 'build terminal',
    shape: 'arrow',
    followups: ['run tests', 'check bundle size'],
  },
];

export const PlaygroundSection: React.FC = () => {
  const [active, setActive] = useState<DemoTarget>(DEMO_SCENARIOS[0]);
  const [animKey, setAnimKey] = useState(1);
  const [filterText, setFilterText] = useState('');
  const [debouncedFilter, setDebouncedFilter] = useState('');
  const debounceTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleFilterChange = (val: string) => {
    setFilterText(val);
    if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
    if (abortRef.current) abortRef.current.abort();

    const controller = new AbortController();
    abortRef.current = controller;

    debounceTimerRef.current = window.setTimeout(() => {
      if (!controller.signal.aborted) {
        setDebouncedFilter(val.trim().toLowerCase());
      }
    }, 350);
  };

  const visibleScenarios = debouncedFilter
    ? DEMO_SCENARIOS.filter(
        (s) =>
          s.prompt.toLowerCase().includes(debouncedFilter) ||
          s.label.toLowerCase().includes(debouncedFilter)
      )
    : DEMO_SCENARIOS;

  const triggerScenario = (sc: DemoTarget) => {
    setActive(sc);
    setAnimKey((k) => k + 1);
  };

  return (
    <section id="playground" className="w-full bg-[#F5F5F5] py-20 px-4 border-t border-[#E5E5E5]">
      <div className="max-w-5xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <div className="font-mono text-xs text-[#595959] lowercase mb-2">live interactive demo</div>
          <h2 className="font-sans font-medium text-3xl sm:text-4xl text-[#000000] lowercase tracking-tight">
            watch clicky point &amp; draw
          </h2>
          <p className="mt-3 text-sm text-[#595959] lowercase font-sans">
            tap any prompt below to watch the vibrant blue clicky cursor fly along a cubic bezier arc and annotate a mock windows screen.
          </p>
        </div>

        {/* Prompt filter (debounced 350ms + AbortController) */}
        <div className="max-w-md mx-auto mb-5 relative">
          <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={filterText}
            onChange={(e) => handleFilterChange(e.target.value)}
            placeholder="filter demo prompts..."
            aria-label="Filter demo prompts"
            className="w-full pl-9 pr-3 py-2 rounded-full bg-white border border-[#D5D5D5] text-xs font-mono text-[#000000] lowercase focus:outline-none focus:border-[#0F7FFF]"
          />
        </div>

        <div className="flex flex-wrap justify-center gap-2 mb-6">
          {visibleScenarios.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => triggerScenario(sc)}
              className={`px-4 py-2 rounded-full text-xs font-sans lowercase inline-flex items-center gap-1.5 border transition-colors ${
                active.id === sc.id
                  ? 'bg-[#0F7FFF] text-white border-[#005EC4]'
                  : 'bg-white text-[#000000] border-[#D5D5D5] hover:bg-[#EFEFEF]'
              }`}
            >
              <Play className="w-3 h-3 fill-current" />
              <span>{sc.prompt}</span>
            </button>
          ))}
        </div>

        {/* Mock OS Window Stage */}
        <div className="bg-white rounded-lg border border-[#D5D5D5] shadow-os-window overflow-hidden">
          <div className="os-titlebar h-7 px-3 flex items-center justify-between">
            <div className="flex items-center space-x-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF736A]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#FEBC2E]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#19C332]" />
            </div>
            <span className="font-mono text-[11px] text-[#595959] lowercase">workspace-preview.app</span>
            <span className="font-mono text-[10px] text-[#0F7FFF] lowercase">ctrl+alt ready</span>
          </div>

          <div className="relative h-[340px] sm:h-[380px] bg-[#141618] p-4 grid grid-cols-12 grid-rows-6 gap-3 overflow-hidden">
            {/* Mock Top Toolbar */}
            <div className="col-span-12 row-span-1 rounded-md bg-[#1F2327] border border-[#2C3137] px-4 flex items-center justify-between text-[11px] font-mono text-[#9BA3AC]">
              <span>file &nbsp; edit &nbsp; view &nbsp; insert</span>
              <span className="px-3 py-1 rounded bg-[#2563EB] text-white font-sans font-medium">export</span>
            </div>

            {/* Mock Left Sidebar */}
            <div className="col-span-3 row-span-5 rounded-md bg-[#1B1E22] border border-[#2C3137] p-3 space-y-2 text-[10px] font-mono text-[#8B939D]">
              <div className="text-white/90 font-medium">layers</div>
              <div className="p-1.5 rounded bg-[#2563EB]/25 text-sky-200">hero_frame</div>
              <div className="p-1.5 rounded bg-white/5">aqua_button</div>
              <div className="p-1.5 rounded bg-white/5">sticky_note</div>
            </div>

            {/* Mock Center Canvas */}
            <div className="col-span-9 row-span-3 rounded-md bg-[#20242A] border border-[#2C3137] flex items-center justify-center text-[#8B939D] font-mono text-xs">
              design canvas (1280 &times; 720)
            </div>

            {/* Mock Bottom Terminal */}
            <div className="col-span-9 row-span-2 rounded-md bg-[#0E1012] border border-[#2C3137] p-3 font-mono text-[10px] text-emerald-400 leading-relaxed">
              <div>$ cargo test --release</div>
              <div className="text-[#9BA3AC]">test result: ok. 6 passed; 0 failed</div>
            </div>

            {/* Animated SVG Drawing Overlay */}
            <svg
              key={`svg-${animKey}`}
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              {active.shape === 'circle' && (
                <motion.ellipse
                  cx={active.x}
                  cy={active.y}
                  rx={8}
                  ry={10}
                  fill="none"
                  stroke="#0F7FFF"
                  strokeWidth={0.9}
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.6, delay: 0.35 }}
                />
              )}
              {active.shape === 'box' && (
                <motion.rect
                  x={active.x - 13}
                  y={active.y - 22}
                  width={26}
                  height={44}
                  rx={2}
                  fill="rgba(15,127,255,0.14)"
                  stroke="#0F7FFF"
                  strokeWidth={0.9}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.45, delay: 0.35 }}
                />
              )}
              {active.shape === 'arrow' && (
                <motion.line
                  x1={active.x - 14}
                  y1={active.y - 20}
                  x2={active.x - 2}
                  y2={active.y - 3}
                  stroke="#0F7FFF"
                  strokeWidth={1.1}
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.5, delay: 0.3 }}
                />
              )}
            </svg>

            {/* Animated Blue Clicky Cursor Flying on Bezier Arc */}
            <motion.div
              key={`cur-${animKey}`}
              className="absolute pointer-events-none -translate-x-1/2 -translate-y-1/2"
              initial={{ left: '50%', top: '48%', scale: 1 }}
              animate={{
                left: ['50%', `${(50 + active.x) / 2}%`, `${active.x}%`],
                top: ['48%', `${Math.min(48, active.y) - 18}%`, `${active.y}%`],
                scale: [1, 1.32, 1],
              }}
              transition={{ duration: 0.72, ease: 'easeInOut' }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" className="drop-shadow-[0_0_10px_#0F7FFF] rotate-[-35deg]">
                <path d="M12 2 L21 20 L12 16 L3 20 Z" fill="#0F7FFF" stroke="#FFFFFF" strokeWidth="1.5" />
              </svg>
              <span className="ml-2 px-2 py-0.5 rounded bg-[#0F7FFF] text-white text-[10px] font-mono whitespace-nowrap shadow-md">
                {active.label}
              </span>
            </motion.div>

            {/* Streaming Caption & Follow-up Chips */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[92%] w-md rounded-xl bg-[#171918]/95 border border-[#373B39] px-4 py-2.5 text-white shadow-2xl">
              <p className="text-[11.5px] font-sans lowercase leading-snug text-[#ECEEED]">{active.caption}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {active.followups.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => triggerScenario(DEMO_SCENARIOS[(DEMO_SCENARIOS.indexOf(active) + 1) % DEMO_SCENARIOS.length])}
                    className="px-2 py-0.5 rounded-full bg-[#0F7FFF]/20 hover:bg-[#0F7FFF] border border-[#0F7FFF]/40 text-[10px] font-mono text-sky-200 hover:text-white transition-colors lowercase"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
