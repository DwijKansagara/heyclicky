import React, { useEffect, useRef, useState, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-shell';
import {
  X,
  Mic,
  Volume2,
  Key,
  Sparkles,
  RefreshCw,
  ExternalLink,
  Search,
  Power,
  Eye,
  EyeOff,
  Check,
  Target,
  Play,
  Square,
} from 'lucide-react';

interface AppSettings {
  showClicky: boolean;
  hotkeyMode: 'hold' | 'toggle';
  hotkeyPreset: 'ctrl+alt' | 'ctrl+shift' | 'alt+space';
  model: string;
  fallbackModel: string;
  workerProxyUrl: string;
  useWorkerProxy: boolean;
  voiceId: string;
  speechRate: string;
  micDevice: string;
  launchOnStartup: boolean;
  cursorSkin: string;
  cursorColor: string;
  captionsEnabled: boolean;
  sttProvider: string;
}

interface ModelInfo {
  id: string;
  label: string;
  tier: string;
}

interface VoicePreset {
  id: string;
  name: string;
  tone: string;
  lang: string;
  sample: string;
}

interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  nextCursor: number | null;
}

const DEFAULT_SETTINGS: AppSettings = {
  showClicky: true,
  hotkeyMode: 'hold',
  hotkeyPreset: 'ctrl+alt',
  model: 'gemini-3.5-flash-lite',
  fallbackModel: 'gemini-3.8-flash',
  workerProxyUrl: '',
  useWorkerProxy: false,
  voiceId: 'en-US-AvaMultilingualNeural',
  speechRate: '+5%',
  micDevice: '',
  launchOnStartup: false,
  cursorSkin: 'triangle',
  cursorColor: '#0F7FFF',
  captionsEnabled: true,
  sttProvider: 'gemini',
};

const SKINS = [
  { id: 'triangle', label: 'Pointer', glyph: '▲' },
  { id: 'classic', label: 'Classic', glyph: '^ ω ^' },
  { id: 'happy', label: 'Happy', glyph: '{ ^-^ }' },
  { id: 'skeptic', label: 'Skeptic', glyph: '(¬_¬)' },
  { id: 'shrug', label: 'Shrug', glyph: '¯\\_(ツ)_/¯' },
];

const COLORS = ['#0F7FFF', '#2563EB', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6'];

export default function PanelApp() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [voiceState, setVoiceState] = useState<string>('idle');
  const [hotkeyActive, setHotkeyActive] = useState(false);
  const [hasKey, setHasKey] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [keySaved, setKeySaved] = useState(false);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [mics, setMics] = useState<string[]>([]);
  const [voices, setVoices] = useState<VoicePreset[]>([]);
  const [voiceQuery, setVoiceQuery] = useState('');
  const [voiceNextCursor, setVoiceNextCursor] = useState<number | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [tab, setTab] = useState<'main' | 'voice' | 'api'>('main');
  const [loadingModels, setLoadingModels] = useState(false);
  const [previewingId, setPreviewingId] = useState<string | null>(null);

  const searchAbortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<number | null>(null);

  // Run independent startup IPC calls in parallel (zero waterfall)
  useEffect(() => {
    let active = true;
    Promise.all([
      invoke<AppSettings>('get_settings'),
      invoke<{ voiceState: string; hotkeyActive: boolean; hasApiKey: boolean }>('get_status'),
      invoke<ModelInfo[]>('list_models', { forceRefresh: false }),
      invoke<string[]>('list_microphones'),
      invoke<PaginatedResult<VoicePreset>>('list_voices', { q: '', page: 1, limit: 6 }),
    ])
      .then(([s, st, ms, mList, vPage]) => {
        if (!active) return;
        setSettings(s);
        setVoiceState(st.voiceState);
        setHotkeyActive(st.hotkeyActive);
        setHasKey(st.hasApiKey);
        setModels(ms);
        setMics(mList);
        setVoices(vPage.items);
        setVoiceNextCursor(vPage.nextCursor);
      })
      .catch(() => {});

    const unlisteners: Array<() => void> = [];
    Promise.all([
      listen<string>('voice-state', (e) => setVoiceState(e.payload)),
      listen<boolean>('hotkey-status', (e) => setHotkeyActive(e.payload)),
      listen<number>('audio-level', (e) => setMicLevel(e.payload)),
    ]).then((fns) => unlisteners.push(...fns));

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        invoke('hide_panel').catch(() => {});
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      active = false;
      unlisteners.forEach((u) => u());
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const persist = useCallback(async (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      invoke('update_settings', { settings: next }).catch(() => {});
      return next;
    });
  }, []);

  // Debounced (350ms) voice search with AbortController cancellation
  const handleVoiceSearch = (q: string) => {
    setVoiceQuery(q);
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    if (searchAbortRef.current) searchAbortRef.current.abort();

    const controller = new AbortController();
    searchAbortRef.current = controller;

    debounceRef.current = window.setTimeout(async () => {
      try {
        const res = await invoke<PaginatedResult<VoicePreset>>('list_voices', {
          q,
          page: 1,
          limit: 6,
        });
        if (!controller.signal.aborted) {
          setVoices(res.items);
          setVoiceNextCursor(res.nextCursor);
        }
      } catch {
        // aborted or failed
      }
    }, 350);
  };

  const loadMoreVoices = async () => {
    if (!voiceNextCursor) return;
    const res = await invoke<PaginatedResult<VoicePreset>>('list_voices', {
      q: voiceQuery,
      page: voiceNextCursor,
      limit: 6,
    });
    setVoices((prev) => [...prev, ...res.items]);
    setVoiceNextCursor(res.nextCursor);
  };

  const refreshModels = async () => {
    setLoadingModels(true);
    try {
      const ms = await invoke<ModelInfo[]>('list_models', { forceRefresh: true });
      setModels(ms);
    } finally {
      setLoadingModels(false);
    }
  };

  const handleSaveKey = async () => {
    await invoke('save_gemini_key', { key: apiKeyInput.trim() });
    setHasKey(apiKeyInput.trim().length > 0);
    setKeySaved(true);
    setApiKeyInput('');
    setTimeout(() => setKeySaved(false), 1800);
    refreshModels();
  };

  const handlePreviewVoice = async (voiceId: string) => {
    if (previewingId === voiceId) {
      await invoke('stop_speaking');
      setPreviewingId(null);
      return;
    }
    setPreviewingId(voiceId);
    await invoke('preview_voice', { voiceId });
    setTimeout(() => setPreviewingId((cur) => (cur === voiceId ? null : cur)), 4500);
  };

  const dotColor =
    voiceState === 'listening'
      ? 'bg-sky-400 shadow-[0_0_8px_#38bdf8]'
      : voiceState === 'processing'
        ? 'bg-violet-400 shadow-[0_0_8px_#a78bfa]'
        : voiceState === 'responding'
          ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
          : hotkeyActive
            ? 'bg-emerald-400'
            : 'bg-amber-400';

  const hotkeyLabel =
    settings.hotkeyPreset === 'ctrl+shift'
      ? 'Ctrl + Shift'
      : settings.hotkeyPreset === 'alt+space'
        ? 'Alt + Space'
        : 'Ctrl + Alt';

  return (
    <div className="w-screen h-screen p-1.5 bg-transparent font-sans text-[#ECEEED]">
      <div className="w-full h-full rounded-2xl bg-[#171918]/96 border border-[#323634] shadow-[0_18px_48px_rgba(0,0,0,0.6)] flex flex-col overflow-hidden">
        {/* Header (matches CompanionPanelView.swift) */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#272A29]">
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full transition-all ${dotColor}`} />
            <span className="text-[14px] font-semibold tracking-tight lowercase">heyclicky</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-[#0F7FFF]/15 text-[#60a5fa] border border-[#0F7FFF]/30 lowercase">
              free
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-[#7E8783] lowercase">{voiceState}</span>
            <button
              onClick={() => invoke('hide_panel')}
              className="w-5 h-5 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-3 h-3 text-[#ADB5B2]" />
            </button>
          </div>
        </div>

        {/* Sub-nav */}
        <div className="grid grid-cols-3 gap-1 px-3 py-2 border-b border-[#232625] bg-[#131514]">
          {([
            ['main', 'buddy'],
            ['voice', 'voices'],
            ['api', 'gemini'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`py-1.5 rounded-lg text-[11px] font-medium lowercase transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-[#8C9490] hover:text-white hover:bg-[#202322]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-xs">
          {tab === 'main' && (
            <>
              <div className="p-2.5 rounded-xl bg-[#202221] border border-[#2F3331] flex items-center justify-between">
                <div>
                  <div className="font-medium lowercase text-[12px]">
                    {settings.hotkeyMode === 'hold' ? `hold ${hotkeyLabel} to talk` : `press ${hotkeyLabel} to toggle`}
                  </div>
                  <div className="text-[10px] font-mono text-[#7E8783] lowercase mt-0.5">
                    hook: {hotkeyActive ? 'win32 ll active' : 'starting...'} · esc cancels
                  </div>
                </div>
                <button
                  onClick={() =>
                    persist({ hotkeyMode: settings.hotkeyMode === 'hold' ? 'toggle' : 'hold' })
                  }
                  className="px-2 py-1 rounded-md bg-[#2A2D2C] hover:bg-[#343837] text-[10px] font-mono lowercase cursor-pointer"
                >
                  {settings.hotkeyMode}
                </button>
              </div>

              {/* Hotkey preset selector */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase tracking-wider text-[#7E8783]">
                  global hotkey
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    ['ctrl+alt', 'Ctrl+Alt'],
                    ['ctrl+shift', 'Ctrl+Shift'],
                    ['alt+space', 'Alt+Space'],
                  ] as const).map(([val, lbl]) => (
                    <button
                      key={val}
                      onClick={() => persist({ hotkeyPreset: val })}
                      className={`py-1.5 rounded-lg text-[11px] font-mono border cursor-pointer transition-colors ${
                        settings.hotkeyPreset === val
                          ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-[#93c5fd]'
                          : 'border-[#2E3230] bg-[#1C1E1D] text-[#9AA39F] hover:bg-[#242726]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Show Clicky / Transient Mode */}
              <button
                onClick={() => persist({ showClicky: !settings.showClicky })}
                className="w-full p-2.5 rounded-xl bg-[#202221] hover:bg-[#262928] border border-[#2F3331] flex items-center justify-between cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-2 text-left">
                  {settings.showClicky ? (
                    <Eye className="w-3.5 h-3.5 text-[#60a5fa]" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 text-[#7E8783]" />
                  )}
                  <div>
                    <div className="text-[12px] font-medium lowercase">show clicky cursor</div>
                    <div className="text-[10px] text-[#7E8783] lowercase">
                      {settings.showClicky ? 'always beside your mouse' : 'transient: fades in on hotkey'}
                    </div>
                  </div>
                </div>
                <span
                  className={`w-8 h-4 rounded-full p-0.5 transition-colors flex ${
                    settings.showClicky ? 'bg-[#2563EB] justify-end' : 'bg-[#373B39] justify-start'
                  }`}
                >
                  <span className="w-3 h-3 rounded-full bg-white" />
                </span>
              </button>

              {/* Cursor Skin & Color */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase tracking-wider text-[#7E8783]">
                  cursor style & color
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {SKINS.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => persist({ cursorSkin: s.id })}
                      className={`px-2 py-1 rounded-lg text-[10px] font-mono border cursor-pointer transition-colors ${
                        settings.cursorSkin === s.id
                          ? 'border-[#3b82f6] bg-[#3b82f6]/15 text-white'
                          : 'border-[#2E3230] bg-[#1C1E1D] text-[#9AA39F]'
                      }`}
                    >
                      {s.glyph}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  {COLORS.map((hex) => (
                    <button
                      key={hex}
                      onClick={() => persist({ cursorColor: hex })}
                      className="w-5 h-5 rounded-full cursor-pointer transition-transform hover:scale-110 flex items-center justify-center"
                      style={{
                        backgroundColor: hex,
                        boxShadow: settings.cursorColor === hex ? `0 0 10px ${hex}` : undefined,
                      }}
                    >
                      {settings.cursorColor === hex && (
                        <span className="w-1.5 h-1.5 rounded-full bg-white" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Test Point & Draw */}
              <button
                onClick={() =>
                  invoke('trigger_demo_point_draw', {
                    x: 520,
                    y: 300,
                    label: 'right here!',
                    shape: 'circle',
                  })
                }
                className="w-full py-2 rounded-xl bg-[#2563EB] hover:bg-[#1d4ed8] text-white font-medium text-[12px] lowercase flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Target className="w-3.5 h-3.5" />
                test bezier point &amp; draw
              </button>

              {/* Autostart */}
              <label className="flex items-center justify-between px-1 py-0.5 text-[11px] text-[#ADB5B2] cursor-pointer lowercase">
                <span>launch on windows startup</span>
                <input
                  type="checkbox"
                  checked={settings.launchOnStartup}
                  onChange={(e) => persist({ launchOnStartup: e.target.checked })}
                  className="accent-[#2563EB] w-3.5 h-3.5"
                />
              </label>
            </>
          )}

          {tab === 'voice' && (
            <>
              {/* Mic Selector + Live RMS Meter */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-mono uppercase tracking-wider text-[#7E8783] flex items-center gap-1">
                    <Mic className="w-3 h-3" /> microphone
                  </label>
                  <button
                    onClick={() => invoke('open_mic_privacy_settings')}
                    className="text-[10px] text-[#60a5fa] hover:underline lowercase cursor-pointer"
                  >
                    windows mic settings
                  </button>
                </div>
                <select
                  value={settings.micDevice}
                  onChange={(e) => persist({ micDevice: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#202221] border border-[#323634] text-[11px] focus:outline-none"
                >
                  <option value="">System Default</option>
                  {mics.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <div className="w-full h-1.5 rounded-full bg-[#242726] overflow-hidden">
                  <div
                    className="h-full bg-[#38bdf8] transition-all duration-75"
                    style={{ width: `${Math.round(micLevel * 100)}%` }}
                  />
                </div>
              </div>

              {/* Debounced Voice Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#7E8783] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={voiceQuery}
                  onChange={(e) => handleVoiceSearch(e.target.value)}
                  placeholder="search free edge neural voices..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#202221] border border-[#323634] text-[11px] focus:border-[#3b82f6] focus:outline-none lowercase"
                />
              </div>

              {/* Paginated Voice Presets */}
              <div className="space-y-1.5">
                {voices.map((v) => {
                  const selected = settings.voiceId === v.id;
                  const playing = previewingId === v.id;
                  return (
                    <div
                      key={v.id}
                      onClick={() => persist({ voiceId: v.id })}
                      className={`p-2 rounded-xl border flex items-center justify-between cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[#2563EB]/15 border-[#3b82f6]'
                          : 'bg-[#1D1F1E] border-[#2C302E] hover:bg-[#232625]'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="text-[12px] font-medium flex items-center gap-1.5 lowercase">
                          <Volume2 className="w-3 h-3 text-[#60a5fa] shrink-0" />
                          <span>{v.name}</span>
                          <span className="text-[9px] font-mono text-[#7E8783]">{v.lang}</span>
                        </div>
                        <div className="text-[10px] text-[#8C9490] truncate lowercase">{v.tone}</div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePreviewVoice(v.id);
                        }}
                        className="w-7 h-7 rounded-full bg-white/10 hover:bg-[#2563EB] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                        title="Preview voice"
                      >
                        {playing ? (
                          <Square className="w-2.5 h-2.5 fill-white" />
                        ) : (
                          <Play className="w-3 h-3 fill-white translate-x-0.5" />
                        )}
                      </button>
                    </div>
                  );
                })}
                {voiceNextCursor && (
                  <button
                    onClick={loadMoreVoices}
                    className="w-full py-1.5 rounded-lg bg-[#202221] hover:bg-[#2A2D2C] text-[10px] font-mono text-[#93c5fd] lowercase cursor-pointer"
                  >
                    load more voices
                  </button>
                )}
              </div>

              <label className="flex items-center justify-between px-1 text-[11px] text-[#ADB5B2] cursor-pointer lowercase">
                <span>show streaming captions</span>
                <input
                  type="checkbox"
                  checked={settings.captionsEnabled}
                  onChange={(e) => persist({ captionsEnabled: e.target.checked })}
                  className="accent-[#2563EB] w-3.5 h-3.5"
                />
              </label>
            </>
          )}

          {tab === 'api' && (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-mono uppercase tracking-wider text-[#7E8783] flex items-center gap-1">
                    <Key className="w-3 h-3" /> free gemini api key
                  </label>
                  <button
                    onClick={() => open('https://aistudio.google.com/apikey')}
                    className="text-[10px] text-[#60a5fa] hover:underline flex items-center gap-1 lowercase cursor-pointer"
                  >
                    get free key <ExternalLink className="w-2.5 h-2.5" />
                  </button>
                </div>
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={hasKey ? '•••••••••••• (stored in credential manager)' : 'paste AIzaSy... key'}
                  className="w-full px-3 py-2 rounded-lg bg-[#202221] border border-[#323634] font-mono text-[11px] focus:border-[#3b82f6] focus:outline-none"
                />
                <button
                  onClick={handleSaveKey}
                  className="w-full py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1d4ed8] text-white text-[11px] font-medium lowercase flex items-center justify-center gap-1 cursor-pointer"
                >
                  {keySaved ? <Check className="w-3.5 h-3.5" /> : <Key className="w-3 h-3" />}
                  {keySaved ? 'saved to windows credential manager' : 'save key securely'}
                </button>
                <div className="text-[10px] text-[#7E8783] lowercase">
                  stored only in windows credential manager — never written to plaintext files.
                </div>
              </div>

              {/* Active Gemini Model Picker */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-mono uppercase tracking-wider text-[#7E8783] flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> gemini model
                  </label>
                  <button
                    onClick={refreshModels}
                    className="text-[10px] text-[#60a5fa] hover:underline flex items-center gap-1 lowercase cursor-pointer"
                  >
                    <RefreshCw className={`w-2.5 h-2.5 ${loadingModels ? 'animate-spin' : ''}`} />
                    refresh
                  </button>
                </div>
                <select
                  value={settings.model}
                  onChange={(e) => persist({ model: e.target.value })}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#202221] border border-[#323634] text-[11px] font-mono focus:outline-none"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id} — {m.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Optional Cloudflare Worker Proxy */}
              <div className="p-2.5 rounded-xl bg-[#202221] border border-[#2F3331] space-y-2">
                <label className="flex items-center justify-between text-[11px] font-medium lowercase cursor-pointer">
                  <span>use cloudflare worker proxy</span>
                  <input
                    type="checkbox"
                    checked={settings.useWorkerProxy}
                    onChange={(e) => persist({ useWorkerProxy: e.target.checked })}
                    className="accent-[#2563EB] w-3.5 h-3.5"
                  />
                </label>
                {settings.useWorkerProxy && (
                  <input
                    type="url"
                    value={settings.workerProxyUrl}
                    onChange={(e) => persist({ workerProxyUrl: e.target.value })}
                    placeholder="https://your-proxy.workers.dev"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#141615] border border-[#323634] font-mono text-[10px] focus:outline-none focus:border-[#3b82f6]"
                  />
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-[#272A29] bg-[#131514] flex items-center justify-between text-[10px] font-mono text-[#7E8783]">
          <span className="lowercase">made by dwij kansagara · mit</span>
          <button
            onClick={() => invoke('quit_app')}
            className="flex items-center gap-1 text-[#ADB5B2] hover:text-rose-400 cursor-pointer lowercase transition-colors"
          >
            <Power className="w-3 h-3" /> quit
          </button>
        </div>
      </div>
    </div>
  );
}
