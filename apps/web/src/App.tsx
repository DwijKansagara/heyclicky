import React, { Suspense, lazy } from 'react';
import { Navbar } from './components/Navbar';
import { DesktopHero } from './components/DesktopHero';

// Lazy-load below-the-fold sections for minimal initial JS & instant LCP
const PlaygroundSection = lazy(() =>
  import('./components/PlaygroundSection').then((m) => ({ default: m.PlaygroundSection }))
);
const FeaturesSection = lazy(() =>
  import('./components/FeaturesSection').then((m) => ({ default: m.FeaturesSection }))
);
const FeedbackWall = lazy(() =>
  import('./components/FeedbackWall').then((m) => ({ default: m.FeedbackWall }))
);
const PricingSection = lazy(() =>
  import('./components/PricingSection').then((m) => ({ default: m.PricingSection }))
);
const TrustSection = lazy(() =>
  import('./components/TrustSection').then((m) => ({ default: m.TrustSection }))
);
const ChangelogSection = lazy(() =>
  import('./components/ChangelogSection').then((m) => ({ default: m.ChangelogSection }))
);
const FAQSection = lazy(() =>
  import('./components/FAQSection').then((m) => ({ default: m.FAQSection }))
);
const Footer = lazy(() =>
  import('./components/Footer').then((m) => ({ default: m.Footer }))
);

export default function App() {
  return (
    <div className="min-h-screen bg-[#F5F5F5] text-[#000000] flex flex-col font-sans selection:bg-[#6FB3F6]/30">
      <Navbar />
      <main className="flex-1">
        <DesktopHero />
        <Suspense fallback={<div className="h-32 bg-[#F5F5F5]" />}>
          <PlaygroundSection />
          <FeaturesSection />
          <FeedbackWall />
          <PricingSection />
          <TrustSection />
          <ChangelogSection />
          <FAQSection />
        </Suspense>
      </main>
      <Suspense fallback={<div className="h-24 bg-[#F5F5F5]" />}>
        <Footer />
      </Suspense>
    </div>
  );
}
