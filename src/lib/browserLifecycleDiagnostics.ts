type LifecycleRecord = {
  at: number;
  documentId: string;
  event: string;
  visibility: DocumentVisibilityState;
  navigationType?: string;
  persisted?: boolean;
};

const STORAGE_KEY = "ihlink.browser-lifecycle-diagnostics.v1";
const MAX_RECORDS = 40;

/**
 * Records browser lifecycle transitions without collecting account, school,
 * student, URL, form, or application data. The session-scoped log survives a
 * document reload so support can distinguish a reload from a normal tab switch.
 */
export function installBrowserLifecycleDiagnostics() {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  const documentId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const navigationType = navigation?.type;

  const read = (): LifecycleRecord[] => {
    try {
      const parsed = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(parsed) ? parsed as LifecycleRecord[] : [];
    } catch {
      return [];
    }
  };

  const record = (event: string, details: Pick<LifecycleRecord, "persisted"> = {}) => {
    const next: LifecycleRecord = {
      at: Date.now(),
      documentId,
      event,
      visibility: document.visibilityState,
      ...(navigationType ? { navigationType } : {}),
      ...details,
    };
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...read(), next].slice(-MAX_RECORDS)));
    } catch {
      // Diagnostics are best-effort and must never affect application startup.
    }
    console.info("[IHLink lifecycle]", next);
  };

  const onVisibility = () => record("visibilitychange");
  const onPageHide = (event: PageTransitionEvent) => record("pagehide", { persisted: event.persisted });
  const onPageShow = (event: PageTransitionEvent) => record("pageshow", { persisted: event.persisted });
  const onBeforeUnload = () => record("beforeunload");

  window.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("pageshow", onPageShow);
  window.addEventListener("beforeunload", onBeforeUnload);

  record("document-start");

  (window as Window & { __IHLINK_LIFECYCLE_DIAGNOSTICS__?: () => LifecycleRecord[] })
    .__IHLINK_LIFECYCLE_DIAGNOSTICS__ = read;
}
