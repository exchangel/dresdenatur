import { useEffect, useState } from 'preact/hooks';

// Hash routes work on GitHub Pages without a 404 trick: #/week, #/event/toad-migration, ...
export function parseHash(h = location.hash): { parts: string[]; query: URLSearchParams } {
  const [path, q] = h.replace(/^#\/?/, '').split('?');
  return {
    parts: path ? path.split('/').map(decodeURIComponent) : [],
    query: new URLSearchParams(q),
  };
}

export function useRoute() {
  const [r, setR] = useState(parseHash());
  useEffect(() => {
    const on = () => {
      setR(parseHash());
      window.scrollTo(0, 0);
    };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return r;
}

export const href = (...parts: string[]) => '#/' + parts.map(encodeURIComponent).join('/');

export function go(...parts: string[]) {
  location.hash = href(...parts);
}
