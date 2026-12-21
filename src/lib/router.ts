import { useCallback, useEffect, useState } from 'react';

export function normalizePath(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.replace(/\/+$/, '') || '/';
}

export function navigateTo(path: string, replace = false): void {
  const target = normalizePath(path);
  if (typeof window === 'undefined') return;
  if (normalizePath(window.location.pathname) === target && !replace) return;

  if (replace) {
    window.history.replaceState(null, '', target);
  } else {
    window.history.pushState(null, '', target);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function usePathname(): {
  pathname: string;
  navigate: (path: string, replace?: boolean) => void;
} {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window === 'undefined' ? '/' : normalizePath(window.location.pathname)
  );

  useEffect(() => {
    const handlePopState = () => {
      setPathname(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((path: string, replace = false) => {
    navigateTo(path, replace);
  }, []);

  return { pathname, navigate };
}
