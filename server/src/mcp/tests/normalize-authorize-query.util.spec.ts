import { normalizeAuthorizeQuery } from '../utils/normalize-authorize-query.util';

describe('normalizeAuthorizeQuery', () => {
  const base =
    'response_type=code&client_id=abc&redirect_uri=https%3A%2F%2Fclaude.ai%2Fcb&code_challenge=x&code_challenge_method=S256&state=s1';

  it('forces the consent screen and keeps every other parameter', () => {
    const result = new URLSearchParams(normalizeAuthorizeQuery(base) ?? '');

    expect(result.get('prompt')).toBe('consent');
    expect(result.get('client_id')).toBe('abc');
    expect(result.get('redirect_uri')).toBe('https://claude.ai/cb');
    expect(result.get('state')).toBe('s1');
    expect(result.get('code_challenge')).toBe('x');
  });

  it('replaces another prompt value with consent', () => {
    const result = new URLSearchParams(
      normalizeAuthorizeQuery(`${base}&prompt=none`) ?? '',
    );

    expect(result.get('prompt')).toBe('consent');
  });

  it('adds offline_access and drops scopes the server does not know', () => {
    const result = new URLSearchParams(
      normalizeAuthorizeQuery(
        `${base}&prompt=consent&scope=openid%20mcp:tools`,
      ) ?? '',
    );

    expect(result.get('scope')).toBe('openid offline_access');
  });

  it('leaves a missing scope missing (the plugin default grants offline_access)', () => {
    const result = new URLSearchParams(normalizeAuthorizeQuery(base) ?? '');

    expect(result.has('scope')).toBe(false);
  });

  it('returns null when the query is already normalized', () => {
    expect(
      normalizeAuthorizeQuery(
        `${base}&prompt=consent&scope=openid%20offline_access`,
      ),
    ).toBeNull();
    expect(normalizeAuthorizeQuery(`${base}&prompt=consent`)).toBeNull();
  });
});
