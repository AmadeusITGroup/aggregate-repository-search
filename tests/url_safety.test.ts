import { isSafeRepoUrl } from '../src/lib/url-safety';

describe('isSafeRepoUrl', () => {
    test.each(['http://example.com/org/repo', 'https://github.com/org/repo'])(
        'accepts %s',
        url => {
            expect(isSafeRepoUrl(url)).toBe(true);
        }
    );

    test.each([
        'javascript:alert(1)',
        'javascript:a/b',
        'chrome://settings',
        'chrome-extension://abc/page.html',
        'file:///etc/passwd',
        'data:text/html,<script>alert(1)</script>',
        'not-a-url',
        '',
    ])('rejects %s', url => {
        expect(isSafeRepoUrl(url)).toBe(false);
    });
});
