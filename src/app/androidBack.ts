export interface BackActions {
  home(): void;
  hint(): void;
  exit(): void;
}

// Returns false only when the navigator should close a pushed screen or modal itself.
export function handleAndroidBack(pathname: string, canGoBack: boolean, now: number, lastHomeBack: { current: number }, actions: BackActions): boolean {
  if (pathname !== '/' && !['/documents', '/notes', '/spaces'].includes(pathname)) {
    if (canGoBack) return false;
    actions.home();
    return true;
  }
  if (pathname !== '/') {
    lastHomeBack.current = 0;
    actions.home();
    return true;
  }
  if (now - lastHomeBack.current <= 2000) {
    actions.exit();
  } else {
    lastHomeBack.current = now;
    actions.hint();
  }
  return true;
}
