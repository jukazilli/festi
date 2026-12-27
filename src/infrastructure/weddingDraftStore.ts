import { createEmptyWeddingPlan, type WeddingPlanData } from '../domain/wedding';

const STORAGE_KEY = 'festi.wedding.v1';

export function loadLocalWeddingDraft(): WeddingPlanData {
  if (typeof window === 'undefined') return createEmptyWeddingPlan();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyWeddingPlan();
    const parsed = JSON.parse(raw) as Partial<WeddingPlanData>;
    if (!parsed || typeof parsed !== 'object') return createEmptyWeddingPlan();
    return {
      ...createEmptyWeddingPlan(),
      ...parsed,
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : createEmptyWeddingPlan().tasks,
      vendors: Array.isArray(parsed.vendors) ? parsed.vendors : [],
    };
  } catch {
    return createEmptyWeddingPlan();
  }
}

export function saveLocalWeddingDraft(data: WeddingPlanData): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
