import React from 'react';
import { Github, Download, ExternalLink, Archive } from 'lucide-react';
import { INSTALLER_URL, PORTABLE_URL, REPO_URL } from '../lib/cache';

export const Footer: React.FC = () => {
  return (
    <footer className="w-full bg-[#F5F5F5] py-14 px-4 border-t border-[#E5E5E5] text-xs font-sans text-[#595959]">
      <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
        <div>
          <div className="flex items-center space-x-2 text-[#000000] font-medium text-sm mb-2">
            <span>heyclicky for windows</span>
            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#EAEAEA] text-[#333333]">v1.2.0</span>
          </div>
          <p className="lowercase max-w-md leading-relaxed text-[#555555]">
            mit licensed &mdash; free open-source windows port inspired by{' '}
            <a
              href="https://github.com/farzaa/clicky"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-[#000000]"
            >
              farzaa/clicky
            </a>{' '}
            &amp;{' '}
            <a
              href="https://www.heyclicky.com/"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-[#000000]"
            >
              heyclicky.com
            </a>
            . all capabilities unlocked at $0 forever.
          </p>
          <div className="mt-3 font-mono text-[11px] text-[#595959]">
            made by <span className="text-[#000000] font-medium">dwij kansagara</span> &middot; rust + tauri v2 &middot; google gemini &middot; edge neural tts
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 font-mono text-xs">
          <a href={INSTALLER_URL} className="text-[#005EC4] font-medium hover:underline flex items-center">
            <Download className="w-3.5 h-3.5 mr-1" />
            installer (.exe)
          </a>
          <a href={PORTABLE_URL} className="text-[#000000] font-medium hover:underline flex items-center">
            <Archive className="w-3.5 h-3.5 mr-1" />
            portable (.zip)
          </a>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="hover:text-[#000000] flex items-center transition-colors"
          >
            <Github className="w-3.5 h-3.5 mr-1" />
            github
          </a>
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noreferrer"
            className="hover:text-[#000000] flex items-center transition-colors"
          >
            google ai studio <ExternalLink className="w-3 h-3 ml-1 opacity-70" />
          </a>
        </div>
      </div>
    </footer>
  );
};
