export interface SavedCaseLink {
  reportId: string;
  caseReference: string;
  itemName: string;
  reportType: 'lost' | 'found';
  token: string;
  savedAt: string;
}

const STORAGE_KEY = 'lfd_saved_cases';

export function getSavedCases(): SavedCaseLink[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCaseLink(entry: Omit<SavedCaseLink, 'savedAt'>): void {
  const existing = getSavedCases().filter((c) => c.reportId !== entry.reportId);
  const updated: SavedCaseLink[] = [
    { ...entry, savedAt: new Date().toISOString() },
    ...existing
  ].slice(0, 20);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
}

export function getTokenForCase(reportId: string): string | null {
  const found = getSavedCases().find((c) => c.reportId === reportId);
  return found?.token ?? null;
}

export function extractTokenFromHash(): string | null {
  const hash = window.location.hash;
  if (!hash) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  return params.get('token');
}
