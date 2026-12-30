import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Send, CheckCircle2 } from 'lucide-react';

interface PointEvent {
  x: number;
  y: number;
  label: string;
  screenIndex: number;
}

interface DrawEvent {
  id: string;
  shape: 'circle' | 'arrow' | 'box' | 'highlight';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label: string;
}

interface AppSettings {
  showClicky: boolean;
  cursorSkin: string;
  cursorColor: string;
  captionsEnabled: boolean;
}

const SKIN_GLYPHS: Record<string, string> = {
  classic: '^ ω ^',
  happy: '{ ^-^ }',
  skeptic: '(¬_¬)',
  shrug: '¯\\_(ツ)_/¯',
};

function cubicBezier(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const mt = 1 - t;
  return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3;
}

export default function OverlayApp() {
  const [settings, setSettings] = useState<AppSettings>({
    showClicky: true,
    cursorSkin: 'triangle',
    cursorColor: '#0F7FFF',
    captionsEnabled: true,
  });
  const [voiceState, setVoiceState] = useState<string>('idle');
  const [audioLevel, setAudioLevel] = useState(0);
  const [caption, setCaption] = useState('');
  const [draws, setDraws] = useState<DrawEvent[]>([]);
  const [steps, setSteps] = useState<string[]>([]);
  const [doneSteps, setDoneSteps] = useState<number[]>([]);
  const [followups, setFollowups] = useState<string[]>([]);
  const [replyText, setReplyText] = useState('');
  const [pointBubble, setPointBubble] = useState<{ x: number; y: number; label: string } | null>(null);
  const [visible, setVisible] = useState(true);

  const mouseRef = useRef({ x: 320, y: 240 });
  const posRef = useRef({ x: 350, y: 265 });
  const velRef = useRef({ x: 0, y: 0 });
  const [renderPos, setRenderPos] = useState({ x: 350, y: 265 });
  const [flightScale, setFlightScale] = useState(1);
  const [rotationDeg, setRotationDeg] = useState(-35);
  const navigatingRef = useRef(false);
  const transientTimerRef = useRef<number | null>(null);
  const captionTimerRef = useRef<number | null>(null);

  useEffect(() => {
    invoke<AppSettings>('get_settings')
      .then((s) => {
        setSettings(s);
        setVisible(s.showClicky);
      })
      .catch(() => {});

    const unsubs: Array<() => void> = [];
    Promise.all([
      listen<AppSettings>('settings-changed', (e) => {
        setSettings(e.payload);
        if (e.payload.showClicky) {
          setVisible(true);
        } else if (voiceState === 'idle') {
          setVisible(false);
        }
      }),
      listen<{ x: number; y: number }>('cursor-move', (e) => {
        mouseRef.current = e.payload;
      }),
      listen<string>('voice-state', (e) => {
        const next = e.payload;
        setVoiceState(next);
        if (transientTimerRef.current) {
          window.clearTimeout(transientTimerRef.current);
          transientTimerRef.current = null;
        }
        if (next !== 'idle') {
          setVisible(true);
        } else {
          // Transient Cursor Mode: fade out 1 second after interaction completes
          setSettings((cur) => {
            if (!cur.showClicky) {
              transientTimerRef.current = window.setTimeout(() => {
                if (!navigatingRef.current) setVisible(false);
              }, 1000);
            }
            return cur;
          });
        }
      }),
      listen<number>('audio-level', (e) => setAudioLevel(e.payload)),
      listen<string>('overlay-caption', (e) => {
        setCaption(e.payload);
        if (captionTimerRef.current) window.clearTimeout(captionTimerRef.current);
        captionTimerRef.current = window.setTimeout(() => setCaption(''), 8000);
      }),
      listen<PointEvent>('overlay-point', (e) => {
        setVisible(true);
        flyBezierTo(e.payload.x, e.payload.y, e.payload.label);
      }),
      listen<Omit<DrawEvent, 'id'>>('overlay-draw', (e) => {
        setVisible(true);
        const item: DrawEvent = { ...e.payload, id: `${Date.now()}-${Math.random()}` };
        setDraws((prev) => [...prev.slice(-8), item]);
      }),
      listen<string[]>('overlay-steps', (e) => {
        setSteps(e.payload);
        setDoneSteps([]);
      }),
      listen<string[]>('overlay-followups', (e) => setFollowups(e.payload)),
      listen('overlay-clear', () => {
        setDraws([]);
        setPointBubble(null);
        setCaption('');
        setSteps([]);
        setFollowups([]);
        invoke('set_overlay_interactive', { interactive: false }).catch(() => {});
      }),
    ]).then((fns) => unsubs.push(...fns));

    return () => {
      unsubs.forEach((f) => f());
      if (transientTimerRef.current) window.clearTimeout(transientTimerRef.current);
      if (captionTimerRef.current) window.clearTimeout(captionTimerRef.current);
    };
  }, []);

  // Spring cursor follow loop (~0.2s response, 0.6 damping)
  useEffect(() => {
    let raf = 0;
    const step = () => {
      if (!navigatingRef.current) {
        const tx = mouseRef.current.x + 28;
        const ty = mouseRef.current.y + 22;
        const k = 0.24;
        const d = 0.62;
        velRef.current.x = (velRef.current.x + (tx - posRef.current.x) * k) * d;
        velRef.current.y = (velRef.current.y + (ty - posRef.current.y) * k) * d;
        posRef.current.x += velRef.current.x;
        posRef.current.y += velRef.current.y;
        setRenderPos({ x: posRef.current.x, y: posRef.current.y });
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Cubic bezier flight arc with ~1.3x mid-flight scale pulse
  const flyBezierTo = (tx: number, ty: number, label: string) => {
    navigatingRef.current = true;
    const sx = posRef.current.x;
    const sy = posRef.current.y;
    const dx = tx - sx;
    const dy = ty - sy;
    const dist = Math.hypot(dx, dy);
    const arcLift = Math.min(140, Math.max(40, dist * 0.28));
    const c1x = sx + dx * 0.3;
    const c1y = sy - arcLift;
    const c2x = sx + dx * 0.72;
    const c2y = ty - arcLift * 0.6;
    const duration = 680;
    const start = performance.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const ease = 1 - Math.pow(1 - t, 3);
      const nx = cubicBezier(sx, c1x, c2x, tx, ease);
      const ny = cubicBezier(sy, c1y, c2y, ty, ease);
      const prevX = posRef.current.x;
      const prevY = posRef.current.y;
      posRef.current = { x: nx, y: ny };
      setRenderPos({ x: nx, y: ny });
      setFlightScale(1 + Math.sin(t * Math.PI) * 0.34);
      if (Math.hypot(nx - prevX, ny - prevY) > 0.5) {
        setRotationDeg((Math.atan2(ny - prevY, nx - prevX) * 180) / Math.PI + 90);
      }

      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        setFlightScale(1);
        setRotationDeg(-35);
        setPointBubble({ x: tx, y: ty, label });
        window.setTimeout(() => {
          setPointBubble(null);
          navigatingRef.current = false;
          setSettings((cur) => {
            if (!cur.showClicky && voiceState === 'idle') {
              transientTimerRef.current = window.setTimeout(() => setVisible(false), 1000);
            }
            return cur;
          });
        }, 3200);
      }
    };
    requestAnimationFrame(tick);
  };

  const setInteractive = (flag: boolean) => {
    invoke('set_overlay_interactive', { interactive: flag }).catch(() => {});
  };

  const clearAll = () => {
    setDraws([]);
    setPointBubble(null);
    setCaption('');
    setSteps([]);
    setFollowups([]);
    invoke('stop_speaking').catch(() => {});
    setInteractive(false);
  };

  const sendFollowup = (prompt: string) => {
    if (!prompt.trim()) return;
    setReplyText('');
    setFollowups([]);
    invoke('ask_text', { prompt: prompt.trim(), includeScreen: true }).catch(() => {});
    setInteractive(false);
  };

  const color = settings.cursorColor || '#0F7FFF';
  const showInteractiveHud = Boolean(caption || steps.length > 0 || followups.length > 0 || draws.length > 0);
  const bubbleFlipLeft = renderPos.x > window.innerWidth - 320;
  const clampedBubbleX = bubbleFlipLeft
    ? Math.max(12, renderPos.x - 280)
    : Math.min(window.innerWidth - 280, renderPos.x + 26);
  const clampedBubbleY = Math.min(window.innerHeight - 160, Math.max(12, renderPos.y + 18));

  return (
    <div
      className="fixed inset-0 w-screen h-screen overflow-hidden pointer-events-none select-none transition-opacity duration-300"
      style={{ opacity: visible ? 1 : 0 }}
    >
      {/* Animated SVG On-Screen Drawing Layer ([DRAW:...]) */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none">
        {draws.map((d) => {
          const cx = (d.x1 + d.x2) / 2;
          const cy = (d.y1 + d.y2) / 2;
          const rx = Math.max(18, Math.abs(d.x2 - d.x1) / 2);
          const ry = Math.max(18, Math.abs(d.y2 - d.y1) / 2);
          const w = Math.max(24, Math.abs(d.x2 - d.x1));
          const h = Math.max(24, Math.abs(d.y2 - d.y1));
          const minX = Math.min(d.x1, d.x2);
          const minY = Math.min(d.y1, d.y2);

          if (d.shape === 'circle') {
            return (
              <g key={d.id}>
                <motion.ellipse
                  cx={cx}
                  cy={cy}
                  rx={rx}
                  ry={ry}
                  fill="none"
                  stroke={color}
                  strokeWidth={3.5}
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 0.95 }}
                  transition={{ duration: 0.55, ease: 'easeOut' }}
                  style={{ filter: `drop-shadow(0 0 8px ${color})` }}
                />
                {d.label && (
                  <text
                    x={cx}
                    y={cy - ry - 10}
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize={12}
                    fontWeight={600}
                    style={{ textShadow: '0 2px 8px rgba(0,0,0,0.85)' }}
                  >
                    {d.label}
                  </text>
                )}
              </g>
            );
          }

          if (d.shape === 'arrow') {
            const ang = Math.atan2(d.y2 - d.y1, d.x2 - d.x1);
            const hl = 14;
            const ax1 = d.x2 - hl * Math.cos(ang - Math.PI / 6);
            const ay1 = d.y2 - hl * Math.sin(ang - Math.PI / 6);
            const ax2 = d.x2 - hl * Math.cos(ang + Math.PI / 6);
            const ay2 = d.y2 - hl * Math.sin(ang + Math.PI / 6);
            return (
              <g key={d.id} style={{ filter: `drop-shadow(0 0 8px ${color})` }}>
                <motion.line
                  x1={d.x1}
                  y1={d.y1}
                  x2={d.x2}
                  y2={d.y2}
                  stroke={color}
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.45 }}
                />
                <path
                  d={`M ${ax1} ${ay1} L ${d.x2} ${d.y2} L ${ax2} ${ay2}`}
                  fill="none"
                  stroke={color}
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          }

          return (
            <motion.rect
              key={d.id}
              x={minX}
              y={minY}
              width={w}
              height={h}
              rx={10}
              fill={d.shape === 'highlight' ? `${color}38` : 'none'}
              stroke={color}
              strokeWidth={d.shape === 'highlight' ? 1.5 : 3}
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.35 }}
              style={{ filter: `drop-shadow(0 0 10px ${color}80)` }}
            />
          );
        })}

        {/* Target ripple when pointing */}
        {pointBubble && (
          <motion.circle
            cx={pointBubble.x}
            cy={pointBubble.y}
            r={12}
            fill="none"
            stroke={color}
            strokeWidth={3}
            initial={{ r: 8, opacity: 1 }}
            animate={{ r: 36, opacity: 0 }}
            transition={{ repeat: Infinity, duration: 1.1, ease: 'easeOut' }}
          />
        )}
      </svg>

      {/* Vibrant Blue Clicky Cursor Buddy (matches OverlayWindow.swift) */}
      <div
        className="absolute pointer-events-none"
        style={{
          left: renderPos.x,
          top: renderPos.y,
          transform: `translate(-50%, -50%) scale(${flightScale})`,
        }}
      >
        {voiceState === 'listening' ? (
          // Live audio waveform while holding Ctrl+Alt
          <div
            className="px-2.5 py-2 rounded-full flex items-center gap-1 shadow-xl"
            style={{
              backgroundColor: color,
              boxShadow: `0 0 18px ${color}cc`,
            }}
          >
            {[0, 1, 2, 3, 4].map((i) => {
              const boost = Math.max(4, Math.min(18, 4 + audioLevel * 22 * (i === 2 ? 1 : 0.72)));
              return (
                <motion.span
                  key={i}
                  animate={{ height: [4, boost, 4] }}
                  transition={{ repeat: Infinity, duration: 0.45, delay: i * 0.08 }}
                  className="w-1 bg-white rounded-full"
                />
              );
            })}
          </div>
        ) : voiceState === 'processing' ? (
          // Shimmering thinking spinner
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center shadow-xl"
            style={{ backgroundColor: color, boxShadow: `0 0 18px ${color}cc` }}
          >
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 0.75, ease: 'linear' }}
              className="w-4 h-4 border-2 border-white border-t-transparent rounded-full"
            />
          </div>
        ) : settings.cursorSkin === 'triangle' ? (
          // Signature farzaa/clicky blue triangle cursor tilted -35deg
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            style={{
              transform: `rotate(${rotationDeg}deg)`,
              filter: `drop-shadow(0 0 10px ${color})`,
            }}
          >
            <path d="M12 2 L21 20 L12 16 L3 20 Z" fill={color} stroke="#ffffff" strokeWidth="1.2" />
          </svg>
        ) : (
          <div
            className="px-2 py-1 rounded-full text-white font-mono text-[10px] font-medium whitespace-nowrap shadow-xl border border-white/30"
            style={{ backgroundColor: color, boxShadow: `0 0 16px ${color}b0` }}
          >
            {SKIN_GLYPHS[settings.cursorSkin] || '^ ω ^'}
          </div>
        )}
      </div>

      {/* Pointing label pill */}
      <AnimatePresence>
        {pointBubble && (
          <motion.div
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            className="absolute px-2.5 py-1 rounded-md text-[11px] font-medium text-white lowercase pointer-events-none shadow-lg"
            style={{
              left: Math.min(window.innerWidth - 180, pointBubble.x + 14),
              top: Math.max(12, pointBubble.y + 14),
              backgroundColor: color,
              boxShadow: `0 0 14px ${color}99`,
            }}
          >
            {pointBubble.label}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Streaming caption near cursor (non-interactive) */}
      <AnimatePresence>
        {settings.captionsEnabled && caption && !followups.length && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            className="absolute max-w-[300px] px-3.5 py-2 rounded-xl bg-[#171918]/92 border border-[#373B39]/70 text-[#ECEEED] text-[12.5px] leading-relaxed shadow-2xl pointer-events-none lowercase"
            style={{ left: clampedBubbleX, top: clampedBubbleY }}
          >
            {caption}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Interactive Bottom Card: Walkthrough Steps, Follow-up Chips, Quick Reply & Clear */}
      <AnimatePresence>
        {showInteractiveHud && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            onMouseEnter={() => setInteractive(true)}
            onMouseLeave={() => setInteractive(false)}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 max-w-lg w-[92vw] rounded-2xl bg-[#171918]/94 border border-[#373B39] p-3 shadow-[0_18px_48px_rgba(0,0,0,0.55)] pointer-events-auto text-[#ECEEED] space-y-2.5"
          >
            {caption && (
              <div className="flex items-start justify-between gap-3">
                <p className="text-[12.5px] leading-snug lowercase text-[#ECEEED]">{caption}</p>
                <button
                  onClick={clearAll}
                  className="p-1 rounded-full bg-white/10 hover:bg-white/20 shrink-0 cursor-pointer"
                  title="Dismiss (Esc)"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {steps.length > 0 && (
              <div className="flex flex-col gap-1 pt-1 border-t border-white/10">
                {steps.map((st, idx) => {
                  const done = doneSteps.includes(idx);
                  return (
                    <button
                      key={idx}
                      onClick={() =>
                        setDoneSteps((prev) =>
                          prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
                        )
                      }
                      className="flex items-center gap-2 text-left text-[11px] lowercase cursor-pointer hover:text-white"
                    >
                      <CheckCircle2
                        className={`w-3.5 h-3.5 shrink-0 ${done ? 'text-emerald-400' : 'text-[#6B736F]'}`}
                      />
                      <span className={done ? 'line-through text-[#6B736F]' : 'text-[#CBD3CF]'}>
                        {st}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {followups.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {followups.map((chip, i) => (
                  <button
                    key={i}
                    onClick={() => sendFollowup(chip)}
                    className="px-2.5 py-1 rounded-full bg-[#2563EB]/20 hover:bg-[#2563EB] text-[#93c5fd] hover:text-white border border-[#3b82f6]/40 text-[11px] lowercase cursor-pointer transition-colors"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendFollowup(replyText);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="ask a follow-up..."
                className="flex-1 px-3 py-1.5 rounded-lg bg-[#101211] border border-[#323634] text-[11px] lowercase focus:outline-none focus:border-[#3b82f6]"
              />
              <button
                type="submit"
                className="px-2.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1d4ed8] text-white cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
              {draws.length > 0 && !caption && (
                <button
                  type="button"
                  onClick={clearAll}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 text-[11px] lowercase cursor-pointer"
                >
                  clear
                </button>
              )}
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
