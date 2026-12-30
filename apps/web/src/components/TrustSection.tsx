import React from 'react';
import { Shield, EyeOff, Lock, Cpu } from 'lucide-react';

export const TrustSection: React.FC = () => {
  return (
    <section id="trust" className="w-full bg-[#F5F5F5] py-20 px-4 border-t border-[#E5E5E5]">
      <div className="max-w-6xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <div className="font-mono text-xs text-[#595959] lowercase mb-2">the fine print</div>
          <h2 className="font-sans font-medium text-3xl sm:text-4xl text-[#000000] lowercase tracking-tight">
            what happens to your data
          </h2>
          <p className="mt-3 text-sm text-[#595959] lowercase font-sans">
            honest, auditable open-source privacy. your desktop belongs to you.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-card rounded-lg p-6 border border-[#E0E0E0] shadow-sm flex space-x-4">
            <div className="w-10 h-10 rounded-full bg-[#F5F5F5] border border-[#E0E0E0] flex items-center justify-center shrink-0">
              <EyeOff className="w-5 h-5 text-black" />
            </div>
            <div>
              <h3 className="font-sans font-medium text-base text-[#000000] lowercase mb-1">
                screen only captured on hotkey
              </h3>
              <p className="font-sans text-xs text-[#555555] lowercase leading-relaxed">
                heyclicky never records your screen in the background. a jpeg snapshot is taken only when you hold ctrl+alt or ask a question, clicky&apos;s own overlay is excluded from capture, and screenshots are never saved to disk.
              </p>
            </div>
          </div>

          <div className="bg-card rounded-lg p-6 border border-[#E0E0E0] shadow-sm flex space-x-4">
            <div className="w-10 h-10 rounded-full bg-[#F5F5F5] border border-[#E0E0E0] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 text-black" />
            </div>
            <div>
              <h3 className="font-sans font-medium text-base text-[#000000] lowercase mb-1">
                windows credential manager storage
              </h3>
              <p className="font-sans text-xs text-[#555555] lowercase leading-relaxed">
                your google gemini api key is stored directly in windows credential manager (never plaintext files or app bundles). you can also route traffic through the included cloudflare worker proxy so keys stay off client machines.
              </p>
            </div>
          </div>

          <div className="bg-card rounded-lg p-6 border border-[#E0E0E0] shadow-sm flex space-x-4">
            <div className="w-10 h-10 rounded-full bg-[#F5F5F5] border border-[#E0E0E0] flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5 text-black" />
            </div>
            <div>
              <h3 className="font-sans font-medium text-base text-[#000000] lowercase mb-1">
                listen-only global hotkey hook
              </h3>
              <p className="font-sans text-xs text-[#555555] lowercase leading-relaxed">
                our native rust win32 wh_keyboard_ll hook only checks for your push-to-talk modifier combo and escape. it never logs keystrokes and never blocks windows shortcuts like ctrl+alt+del.
              </p>
            </div>
          </div>

          <div className="bg-card rounded-lg p-6 border border-[#E0E0E0] shadow-sm flex space-x-4">
            <div className="w-10 h-10 rounded-full bg-[#F5F5F5] border border-[#E0E0E0] flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-black" />
            </div>
            <div>
              <h3 className="font-sans font-medium text-base text-[#000000] lowercase mb-1">
                zero telemetry &amp; mit open source
              </h3>
              <p className="font-sans text-xs text-[#555555] lowercase leading-relaxed">
                unlike commercial builds, this port strips all third-party analytics. requests go straight from your pc to google gemini (note: google&apos;s free tier policies apply) and microsoft edge neural tts.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
