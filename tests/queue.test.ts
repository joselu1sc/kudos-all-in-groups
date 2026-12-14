import { describe, it, expect, vi } from 'vitest';
import { runKudosQueue, randomDelay, createLimiter, MIN_DELAY_MS, MAX_DELAY_MS } from '../src/queue';
import { HttpError } from '../src/strava';

const ids = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1));

describe('randomDelay', () => {
  it('stays within 1.5–3 s', () => {
    expect(randomDelay(() => 0)).toBe(MIN_DELAY_MS);
    expect(randomDelay(() => 0.999999)).toBe(MAX_DELAY_MS);
    for (let i = 0; i < 100; i++) {
      const d = randomDelay();
      expect(d).toBeGreaterThanOrEqual(1500);
      expect(d).toBeLessThanOrEqual(3000);
    }
  });
});

describe('runKudosQueue', () => {
  it('sends one at a time with a delay between people (not before the first)', async () => {
    const log: string[] = [];
    let inFlight = 0;
    const result = await runKudosQueue({
      items: ids(3),
      random: () => 0.5,
      sleep: async (ms) => void log.push(`sleep ${ms}`),
      give: async (id) => {
        inFlight++;
        expect(inFlight).toBe(1);
        log.push(`give ${id}`);
        await Promise.resolve();
        inFlight--;
      },
    });
    expect(result).toEqual({ sent: 3, reason: 'done' });
    expect(log).toEqual(['give 1', 'sleep 2250', 'give 2', 'sleep 2250', 'give 3']);
  });

  it('caps a run at 50', async () => {
    const give = vi.fn(async () => {});
    const result = await runKudosQueue({ items: ids(60), give, sleep: async () => {} });
    expect(give).toHaveBeenCalledTimes(50);
    expect(result).toEqual({ sent: 50, reason: 'done' });
  });

  it('stops when aborted during the delay, without sending more', async () => {
    const abort = new AbortController();
    const give = vi.fn(async () => {});
    const result = await runKudosQueue({
      items: ids(5),
      give,
      signal: abort.signal,
      sleep: async () => abort.abort(),
    });
    expect(give).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ sent: 1, reason: 'stopped' });
  });

  it('stops immediately on 429 and reports the status', async () => {
    const give = vi.fn(async (id: string) => {
      if (id === '2') throw new HttpError(429);
    });
    const phases: string[] = [];
    const result = await runKudosQueue({
      items: ids(5),
      give,
      sleep: async () => {},
      onProgress: (p) => phases.push(`${p.item}:${p.phase}`),
    });
    expect(give).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ sent: 1, reason: 'limited', status: 429 });
    expect(phases).toEqual(['1:sending', '1:sent', '2:sending', '2:failed']);
  });

  it('stops on any other failure too (network error = status 0)', async () => {
    const result = await runKudosQueue({
      items: ids(3),
      give: async () => {
        throw new TypeError('Failed to fetch');
      },
      sleep: async () => {},
    });
    expect(result).toEqual({ sent: 0, reason: 'limited', status: 0 });
  });

  it('reports progress as i of total', async () => {
    const seen: string[] = [];
    await runKudosQueue({
      items: ids(2),
      give: async () => {},
      sleep: async () => {},
      onProgress: (p) => p.phase === 'sending' && seen.push(`${p.index}/${p.total}`),
    });
    expect(seen).toEqual(['1/2', '2/2']);
  });
});

describe('createLimiter', () => {
  it('never runs more than the limit at once', async () => {
    const limit = createLimiter(2);
    let active = 0;
    let peak = 0;
    const task = () =>
      limit(async () => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 5));
        active--;
      });
    await Promise.all(Array.from({ length: 7 }, task));
    expect(peak).toBe(2);
  });
});
