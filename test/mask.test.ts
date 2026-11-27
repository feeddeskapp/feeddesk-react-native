import { maskCards, maskSecrets, maskText, maskValue, REDACTED } from '../src/capture/mask';
import { Telemetry } from '../src/capture/telemetry';
import { buildFeedbackRequest } from '../src/core/feedback';
import { ContextBuilder } from '../src/context/context';

describe('maskText', () => {
  it('redacts emails', () => {
    expect(maskText('contact ali.veli+test@example.com.tr now')).toBe(`contact ${REDACTED} now`);
  });

  it('redacts phone numbers in common formats', () => {
    expect(maskText('call +90 532 123 45 67')).toBe(`call ${REDACTED}`);
    expect(maskText('call 05321234567 today')).toBe(`call ${REDACTED} today`);
    expect(maskText('(555) 123-4567')).toBe(REDACTED);
  });

  it('keeps dates, versions, IPs, plain ids and short numbers', () => {
    const s = 'at 2026-11-24 10:30:00 v1.2.3 ip 192.168.100.200 id 1700000000000 code 123456';
    expect(maskText(s)).toBe(s);
  });

  it('redacts Luhn-valid card numbers and keeps invalid runs', () => {
    expect(maskText('card 4111 1111 1111 1111 ok')).toBe(`card ${REDACTED} ok`);
    expect(maskCards('order 1234567812345678')).toBe('order 1234567812345678');
  });

  it('redacts password-like pairs and bearer tokens', () => {
    expect(maskText('password=hunter2&user=ali')).toBe(`password=${REDACTED}&user=ali`);
    expect(maskText('{"newPassword":"s3cret!"}')).toBe(`{"newPassword":"${REDACTED}"}`);
    expect(maskText('header Bearer abc.def.ghi')).toBe(`header Bearer ${REDACTED}`);
  });

  it('masks query values of URLs embedded in stack traces', () => {
    const out = maskSecrets('at fn (http://localhost:5180/page?key=pk_live_abc&email=a@b.co:111:21)');
    expect(out).toContain('?key=[redacted]&email=[redacted]:111:21)');
  });
});

describe('maskValue', () => {
  it('redacts secret keys recursively and masks strings', () => {
    const out = maskValue({ password: 'x', nested: { token: 'y', note: 'mail a@b.co' }, list: ['+90 532 123 45 67'] }, true);
    expect(out).toEqual({ password: REDACTED, nested: { token: REDACTED, note: `mail ${REDACTED}` }, list: [REDACTED] });
  });

  it('keeps PII but strips secrets when PII masking is off', () => {
    expect(maskValue({ pwd: '1', email: 'a@b.co' }, false)).toEqual({ pwd: REDACTED, email: 'a@b.co' });
  });
});

describe('feedback payload masking', () => {
  it('masks only card numbers in message and title, everything in logs', () => {
    const telemetry = new Telemetry(() => new Date('2026-01-01T00:00:00Z'));
    telemetry.log('user a@b.co paid with 4111 1111 1111 1111');
    telemetry.breadcrumb('event', 'checkout', { email: 'a@b.co', password: 'p' });
    const body = buildFeedbackRequest(
      { type: 'bug', message: 'mail me a@b.co, card 4111111111111111', title: 'card 5555555555554444' },
      [],
      { sdk: { name: 'x', version: '1' } },
      telemetry.snapshot(true),
      true,
    );
    expect(body.message).toBe(`mail me a@b.co, card ${REDACTED}`);
    expect(body.title).toBe(`card ${REDACTED}`);
    expect(body.logs.console[0]!.message).toBe(`user ${REDACTED} paid with ${REDACTED}`);
    expect(body.logs.breadcrumbs[1]!.data).toEqual({ email: REDACTED, password: REDACTED });
  });

  it('keeps 50 breadcrumbs at most', () => {
    const telemetry = new Telemetry();
    for (let i = 0; i < 80; i++) telemetry.breadcrumb('event', `e${i}`);
    const crumbs = telemetry.snapshot(false).breadcrumbs;
    expect(crumbs).toHaveLength(50);
    expect(crumbs[0]!.message).toBe('e30');
  });

  it('masks the screen name and custom context', async () => {
    const builder = new ContextBuilder({
      device: { snapshot: async () => ({ os: 'iOS', osVersion: '18.1' }) },
      locale: () => 'tr-TR',
      timezone: () => 'Europe/Istanbul',
      screen: () => 'Profile ali@x.io',
      viewport: () => ({ width: 375, height: 667 }),
      widgetLanguage: () => 'tr',
      custom: () => ({ plan: 'pro', token: 'abc', contact: '+90 532 123 45 67' }),
    });
    const ctx = await builder.build(true);
    expect(ctx.screen).toBe(`Profile ${REDACTED}`);
    expect(ctx.custom).toEqual({ plan: 'pro', token: REDACTED, contact: REDACTED, widgetLanguage: 'tr' });
    expect(ctx.sdk.name).toBe('feeddesk-react-native');
    expect(ctx.os).toBe('iOS');
  });
});
