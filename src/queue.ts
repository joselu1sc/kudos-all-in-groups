import { HttpError } from './strava';

export const MAX_PER_RUN = 50;
export const MIN_DELAY_MS = 1500;
export const MAX_DELAY_MS = 3000;

export type StopReason = 'done' | 'stopped' | 'limited';

export interface QueueResult {
  sent: number;
  reason: StopReason;
  /** HTTP status that stopped the run (0 = network error), when reason is 'limited'. */
  status?: number;
}

export interface QueueProgress<T> {
  item: T;
  /** 1-based position in this run. */
  index: number;
  total: number;
  phase: 'sending' | 'sent' | 'failed';
}

export interface QueueOptions<T> {
  items: readonly T[];
  give: (item: T) => Promise<void>;
  signal?: AbortSignal;
  onProgress?: (p: QueueProgress<T>) => void;
  cap?: number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
}

export function randomDelay(random: () => number = Math.random): number {
  return Math.round(MIN_DELAY_MS + random() * (MAX_DELAY_MS - MIN_DELAY_MS));
}

/** Resolves after ms, or early (without throwing) when the signal aborts. */
export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const t = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
    function done() {
      clearTimeout(t);
      signal?.removeEventListener('abort', done);
      resolve();
    }
  });
}

/**
 * Gives kudos one at a time, with a random 1.5–3 s pause between people,
 * at most `cap` per run. Stops at the first failed request.
 */
export async function runKudosQueue<T>(opts: QueueOptions<T>): Promise<QueueResult> {
  const {
    items,
    give,
    signal,
    onProgress,
    cap = MAX_PER_RUN,
    sleep = abortableSleep,
    random = Math.random,
  } = opts;
  const batch = items.slice(0, Math.max(0, cap));
  const total = batch.length;
  let sent = 0;

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) return { sent, reason: 'stopped' };
    if (i > 0) {
      await sleep(randomDelay(random), signal);
      if (signal?.aborted) return { sent, reason: 'stopped' };
    }
    const item = batch[i];
    onProgress?.({ item, index: i + 1, total, phase: 'sending' });
    try {
      await give(item);
    } catch (e) {
      onProgress?.({ item, index: i + 1, total, phase: 'failed' });
      return { sent, reason: 'limited', status: e instanceof HttpError ? e.status : 0 };
    }
    sent++;
    onProgress?.({ item, index: i + 1, total, phase: 'sent' });
  }
  return { sent, reason: 'done' };
}

/** Runs async tasks with at most `limit` in flight. */
export function createLimiter(limit: number) {
  let active = 0;
  const waiting: Array<() => void> = [];
  return async function run<R>(task: () => Promise<R>): Promise<R> {
    // A finishing task hands its slot straight to the next waiter.
    if (active >= limit) await new Promise<void>((r) => waiting.push(r));
    else active++;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}
