import { describe, it, expect, vi } from 'vitest';
import { parseKudoState, giveKudo, fetchKudoState, HttpError } from '../src/strava';
import { fixture, propsPage } from './helpers';

describe('parseKudoState', () => {
  it('reads canKudo from entity-encoded props in a saved page', () => {
    expect(parseKudoState(fixture('activity-page.html'))).toBe('can-kudo');
  });

  it('canKudo false means already kudoed', () => {
    expect(parseKudoState(propsPage({ canKudo: false, ownedByCurrentAthlete: false }))).toBe('kudoed');
  });

  it("ownedByCurrentAthlete wins: it's the viewer's own activity", () => {
    expect(parseKudoState(propsPage({ canKudo: false, ownedByCurrentAthlete: true }))).toBe('own');
  });

  it('returns null when the element, attribute or field is missing or broken', () => {
    expect(parseKudoState('<html><body></body></html>')).toBeNull();
    expect(parseKudoState(propsPage({ kudosCount: 1 }))).toBeNull();
    expect(
      parseKudoState('<div data-react-class="ADPKudosAndComments" data-react-props="{not json"></div>'),
    ).toBeNull();
  });
});

describe('requests', () => {
  it('fetchKudoState does a same-origin GET with credentials', async () => {
    const f = vi.fn(async () => new Response(propsPage({ canKudo: true }), { status: 200 }));
    await expect(fetchKudoState('42', f)).resolves.toBe('can-kudo');
    expect(f).toHaveBeenCalledWith('/activities/42', expect.objectContaining({ credentials: 'include' }));
  });

  it('giveKudo POSTs like strava.com does', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 200 }));
    await giveKudo('42', f, 'tok');
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/feed/activity/42/kudo');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(init.body).toBeUndefined();
    expect(init.headers).toMatchObject({
      'X-CSRF-Token': 'tok',
      'X-Requested-With': 'XMLHttpRequest',
    });
  });

  it('giveKudo throws HttpError with the status on non-2xx', async () => {
    const f = vi.fn(async () => new Response('', { status: 429 }));
    await expect(giveKudo('42', f, 'tok')).rejects.toMatchObject({ status: 429 });
    await expect(giveKudo('42', f, 'tok')).rejects.toBeInstanceOf(HttpError);
  });

  it('giveKudo refuses without a CSRF token', async () => {
    const f = vi.fn();
    await expect(giveKudo('42', f, null)).rejects.toBeInstanceOf(HttpError);
    expect(f).not.toHaveBeenCalled();
  });
});
