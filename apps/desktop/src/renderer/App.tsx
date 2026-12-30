import React, { useEffect, useState } from 'react';
import PanelApp from './PanelApp';
import OverlayApp from './OverlayApp';

export default function App() {
  const [hash, setHash] = useState(window.location.hash || '#panel');

  useEffect(() => {
    const onHash = () => setHash(window.location.hash || '#panel');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (hash.startsWith('#overlay')) {
    return <OverlayApp />;
  }
  return <PanelApp />;
}
