import React from 'react';
import { Check, Download, Key, Archive } from 'lucide-react';
import { INSTALLER_URL, PORTABLE_URL, REPO_URL } from '../lib/cache';

const UNLOCKED_FEATURES = [
  'global ctrl+alt push-to-talk (native win32 wh_keyboard_ll hook)',
  'multi-monitor dpi-aware screen capture (excludes clicky overlay)',
  'google gemini free-tier vision + audio (gemini-3.5-flash-lite & 3.8-flash)',
  'microsoft edge neural tts — 8 natural voices, zero api key',
  'vibrant blue cursor buddy with cubic bezier arc pointing',
  'animated on-screen circles, arrows, boxes & highlights',
  'interactive walkthrough checklists & tappable follow-up chips',
  'transient cursor mode (fades in on hotkey, out 1s after)',
  'optional cloudflare worker proxy to keep api keys server-side',
  'windows credential manager encrypted key storage',
];

export const PricingSection: React.FC = () => {
  return (
    <section id="open-source-free" className="w-full bg-[#F5F5F5] py-20 px-4 border-t border-[#E5E5E5]">
      <div className="max-w-4xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <div className="font-mono text-xs text-[#595959] lowercase mb-2">100% free &amp; open source</div>
          <h2 className="font-sans font-medium text-3xl sm:text-4xl text-[#000000] lowercase tracking-tight">
            no paywalls. no tiers. everything unlocked.
          </h2>
          <p className="mt-3 text-sm text-[#595959] lowercase font-sans">
            this community windows port unlocks every feature — free, pro, and max capabilities — at $0 forever under the mit license.
          </p>
        </div>

        <div className="bg-white rounded-lg border border-[#D5D5D5] shadow-os-window overflow-hidden">
          <div className="os-titlebar h-7 px-3 flex items-center justify-between">
            <div className="flex items-center space-x-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF736A]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#FEBC2E]" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#19C332]" />
            </div>
            <span className="font-mono text-[11px] text-[#595959] lowercase">heyclicky-windows-free.txt</span>
            <span className="font-mono text-[10px] text-[#221898]">mit</span>
          </div>

          <div className="p-6 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#EFEFEF]">
              <div>
                <div className="font-sans font-medium text-4xl text-[#000000] lowercase">$0 forever</div>
                <p className="mt-1 text-xs font-mono text-[#595959] lowercase">
                  powered by google ai studio free tier + free microsoft edge neural tts
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <a href={INSTALLER_URL} className="btn-aqua-glass px-5 py-2.5 text-xs font-medium">
                  <Download className="w-3.5 h-3.5 mr-2" />
                  installer (.exe)
                </a>
                <a
                  href={PORTABLE_URL}
                  className="px-4 py-2.5 rounded-full border border-[#CCCCCC] bg-[#F7F7F7] hover:bg-[#EAEAEA] text-xs font-medium text-[#000000] lowercase inline-flex items-center transition-colors"
                >
                  <Archive className="w-3.5 h-3.5 mr-2" />
                  portable (.zip)
                </a>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-sans text-[#333333] lowercase">
              {UNLOCKED_FEATURES.map((feat) => (
                <div key={feat} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#221898] mt-0.5 shrink-0" />
                  <span>{feat}</span>
                </div>
              ))}
            </div>

            <div className="mt-8 p-4 rounded-lg bg-[#F5F5F5] border border-[#E5E5E5] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start space-x-3">
                <Key className="w-4 h-4 text-[#221898] mt-0.5 shrink-0" />
                <div className="text-xs lowercase text-[#444444] leading-relaxed">
                  <strong className="text-[#000000] font-medium">2-step quick start:</strong> grab a free gemini key from{' '}
                  <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="text-[#005EC4] hover:underline">
                    aistudio.google.com/apikey
                  </a>
                  , paste it in the tray panel, and hold <code className="font-mono bg-white px-1 py-0.5 rounded border border-[#E0E0E0]">ctrl+alt</code>. or deploy the included cloudflare worker proxy from{' '}
                  <a href={REPO_URL} target="_blank" rel="noreferrer" className="text-[#005EC4] hover:underline">
                    github
                  </a>
                  .
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
