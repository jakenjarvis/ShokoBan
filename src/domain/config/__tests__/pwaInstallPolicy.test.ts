import { describe, expect, it } from 'vitest';
import { pwaInstallPolicy } from '../pwaInstallPolicy';
import type { PwaEnvironmentSnapshot } from '../pwaInstallPolicy.contract';

const ANDROID_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const ANDROID_EDGE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 EdgA/126.0.2592.61';
const ANDROID_SAMSUNG_UA =
  'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36';
const ANDROID_FIREFOX_UA = 'Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0';
const ANDROID_WV_PAREN_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36';
const ANDROID_WV_SEMICOLON_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv; Build/UQ1A) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36';
const ANDROID_LINE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 Line/14.5.0';

const IPHONE_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.108 Mobile/15E148 Safari/604.1';
const IPHONE_LINE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.5.0';
const IPHONE_WKWEBVIEW_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

const IPAD_EXPLICIT_UA =
  'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPADOS_DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';

const DESKTOP_CHROME_WIN_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const DESKTOP_SAFARI_MAC_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const WINDOWS_PHONE_COMPAT_UA =
  'Mozilla/5.0 (Mobile; Windows Phone 8.1; Android 4.0; ARM; Trident/7.0; Touch; rv:11.0; IEMobile/11.0; NOKIA; Lumia 635) like iPhone OS 7_0_3 Mac OS X AppleWebKit/537 (KHTML, like Gecko) Mobile Safari/537';

describe('D-32 PwaInstallPolicy', () => {
  describe('Confirmation: OS・ブラウザ分類と案内ステータス解決', () => {
    it.each([
      ['Android Chrome', ANDROID_CHROME_UA],
      ['Android Edge', ANDROID_EDGE_UA],
      ['Android Samsung Internet', ANDROID_SAMSUNG_UA],
    ])(
      'D32-C01: %s でネイティブプロンプト利用可能時に native-prompt とフォールバック手順を返す',
      (_label, userAgent) => {
        // Arrange
        const snapshot: PwaEnvironmentSnapshot = {
          userAgent,
          maxTouchPoints: 5,
          isStandalone: false,
          hasNativeInstallPrompt: true,
        };

        // Act
        const result = pwaInstallPolicy.resolveInstallGuidance(snapshot);

        // Assert
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.status).toBe('native-prompt');
        if (result.value.status !== 'native-prompt') return;
        expect(result.value.platform).toBe('android');
        expect(result.value.browser).toBe('chromium');
        expect(result.value.buttonLabel.trim().length).toBeGreaterThan(0);
        expect(result.value.guideTitle.trim().length).toBeGreaterThan(0);
        expect(result.value.steps.length).toBeGreaterThanOrEqual(2);
        expect(result.value.steps.every((step) => step.trim().length > 0)).toBe(true);
        expect(result.value.note.trim().length).toBeGreaterThan(0);
      },
    );

    it.each([
      ['Android Chrome (prompt未発火)', ANDROID_CHROME_UA, 'chromium', 'メニュー'],
      ['Android Firefox', ANDROID_FIREFOX_UA, 'firefox', 'Firefox'],
      ['Android WebView (; wv)', ANDROID_WV_PAREN_UA, 'in-app-webview', 'Chrome'],
      ['Android LINE WebView', ANDROID_LINE_UA, 'in-app-webview', 'Chrome'],
    ])(
      'D32-C02: %s でネイティブプロンプト未取得時に Android 固有 manual-guide を返す',
      (_label, userAgent, expectedBrowser, expectedKeyword) => {
        // Arrange
        const snapshot: PwaEnvironmentSnapshot = {
          userAgent,
          maxTouchPoints: 5,
          isStandalone: false,
          hasNativeInstallPrompt: false,
        };

        // Act
        const result = pwaInstallPolicy.resolveInstallGuidance(snapshot);

        // Assert
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.status).toBe('manual-guide');
        if (result.value.status !== 'manual-guide') return;
        expect(result.value.platform).toBe('android');
        expect(result.value.browser).toBe(expectedBrowser);
        expect(result.value.steps.length).toBeGreaterThanOrEqual(2);
        const combinedText = `${result.value.guideTitle} ${result.value.steps.join(' ')} ${result.value.note}`;
        expect(combinedText).toContain(expectedKeyword);
      },
    );

    it.each([
      ['iPhone Safari (like Mac OS X + touch=5)', IPHONE_SAFARI_UA, 'safari', 'ホーム画面に追加'],
      ['iPhone Chrome (CriOS)', IPHONE_CHROME_UA, 'chromium', 'Safari'],
      ['iPhone LINE WebView', IPHONE_LINE_UA, 'in-app-webview', 'Safari'],
    ])(
      'D32-C03: %s を iPadOS へ誤分類せず ios + manual-guide として解決する',
      (_label, userAgent, expectedBrowser, expectedKeyword) => {
        // Arrange
        const snapshot: PwaEnvironmentSnapshot = {
          userAgent,
          maxTouchPoints: 5,
          isStandalone: false,
          hasNativeInstallPrompt: false,
        };

        // Act
        const result = pwaInstallPolicy.resolveInstallGuidance(snapshot);

        // Assert
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.status).toBe('manual-guide');
        if (result.value.status !== 'manual-guide') return;
        expect(result.value.platform).toBe('ios');
        expect(result.value.browser).toBe(expectedBrowser);
        expect(result.value.steps.length).toBeGreaterThanOrEqual(2);
        const combinedText = `${result.value.guideTitle} ${result.value.steps.join(' ')} ${result.value.note}`;
        expect(combinedText).toContain(expectedKeyword);
      },
    );

    it.each([
      ['iPad 明示 UA', IPAD_EXPLICIT_UA, 5],
      ['iPadOS 13+ デスクトップモード UA (Macintosh + touch=5)', IPADOS_DESKTOP_UA, 5],
    ])(
      'D32-C04: %s を ipados + manual-guide として解決する',
      (_label, userAgent, maxTouchPoints) => {
        // Arrange
        const snapshot: PwaEnvironmentSnapshot = {
          userAgent,
          maxTouchPoints,
          isStandalone: false,
          hasNativeInstallPrompt: false,
        };

        // Act
        const result = pwaInstallPolicy.resolveInstallGuidance(snapshot);

        // Assert
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.status).toBe('manual-guide');
        if (result.value.status !== 'manual-guide') return;
        expect(result.value.platform).toBe('ipados');
        expect(result.value.steps.length).toBeGreaterThanOrEqual(2);
      },
    );

    it('D32-C05: デスクトップ Chrome はプロンプト有無で native-prompt / unavailable を切り替え、macOS Safari は unavailable を返す', () => {
      // Arrange
      const desktopPromptReady: PwaEnvironmentSnapshot = {
        userAgent: DESKTOP_CHROME_WIN_UA,
        maxTouchPoints: 0,
        isStandalone: false,
        hasNativeInstallPrompt: true,
      };
      const desktopSafari: PwaEnvironmentSnapshot = {
        userAgent: DESKTOP_SAFARI_MAC_UA,
        maxTouchPoints: 0,
        isStandalone: false,
        hasNativeInstallPrompt: false,
      };

      // Act
      const promptResult = pwaInstallPolicy.resolveInstallGuidance(desktopPromptReady);
      const safariResult = pwaInstallPolicy.resolveInstallGuidance(desktopSafari);

      // Assert
      expect(promptResult.ok).toBe(true);
      if (promptResult.ok) {
        expect(promptResult.value.status).toBe('native-prompt');
        if (promptResult.value.status === 'native-prompt') {
          expect(promptResult.value.platform).toBe('desktop');
          expect(promptResult.value.steps.length).toBeGreaterThanOrEqual(2);
        }
      }
      expect(safariResult.ok).toBe(true);
      if (safariResult.ok) {
        expect(safariResult.value).toEqual({
          status: 'unavailable',
          platform: 'desktop',
          browser: 'safari',
        });
      }
    });

    it.each([
      ['Android', ANDROID_CHROME_UA, 5, 'android'],
      ['iOS', IPHONE_SAFARI_UA, 5, 'ios'],
      ['iPadOS', IPADOS_DESKTOP_UA, 5, 'ipados'],
      ['Desktop', DESKTOP_CHROME_WIN_UA, 0, 'desktop'],
    ])(
      'D32-C06: %s で isStandalone=true のとき status=installed を返す',
      (_label, userAgent, maxTouchPoints, expectedPlatform) => {
        // Arrange
        const snapshot: PwaEnvironmentSnapshot = {
          userAgent,
          maxTouchPoints,
          isStandalone: true,
          hasNativeInstallPrompt: false,
        };

        // Act
        const result = pwaInstallPolicy.resolveInstallGuidance(snapshot);

        // Assert
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value).toEqual({
          status: 'installed',
          platform: expectedPlatform,
        });
      },
    );
  });

  describe('Falsification: 境界値・異常入力・競合・UA偽装パターン', () => {
    it.each([
      ['userAgent が null', null as unknown as string, 0, 'userAgent'],
      ['userAgent が数値', 123 as unknown as string, 0, 'userAgent'],
      ['maxTouchPoints が負数', ANDROID_CHROME_UA, -1, 'maxTouchPoints'],
      ['maxTouchPoints が小数', ANDROID_CHROME_UA, 1.5, 'maxTouchPoints'],
      ['maxTouchPoints が NaN', ANDROID_CHROME_UA, Number.NaN, 'maxTouchPoints'],
      ['maxTouchPoints が Infinity', ANDROID_CHROME_UA, Number.POSITIVE_INFINITY, 'maxTouchPoints'],
    ])(
      'D32-F01: classifyEnvironment が不正入力 (%s) を INVALID_INPUT で拒否する',
      (_label, userAgent, maxTouchPoints, expectedField) => {
        // Act
        const result = pwaInstallPolicy.classifyEnvironment(userAgent, maxTouchPoints);

        // Assert
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error.code).toBe('INVALID_INPUT');
        expect(result.error.field).toBe(expectedField);
      },
    );

    it.each([
      ['snapshot が null', null as unknown as PwaEnvironmentSnapshot, 'snapshot'],
      [
        'isStandalone が非真偽値',
        {
          userAgent: ANDROID_CHROME_UA,
          maxTouchPoints: 5,
          isStandalone: 'true' as unknown as boolean,
          hasNativeInstallPrompt: false,
        },
        'isStandalone',
      ],
      [
        'hasNativeInstallPrompt が非真偽値',
        {
          userAgent: ANDROID_CHROME_UA,
          maxTouchPoints: 5,
          isStandalone: false,
          hasNativeInstallPrompt: 1 as unknown as boolean,
        },
        'hasNativeInstallPrompt',
      ],
    ])(
      'D32-F02: resolveInstallGuidance が不正入力 (%s) を INVALID_INPUT で拒否する',
      (_label, snapshot, expectedField) => {
        // Act
        const result = pwaInstallPolicy.resolveInstallGuidance(snapshot);

        // Assert
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error.code).toBe('INVALID_INPUT');
        expect(result.error.field).toBe(expectedField);
      },
    );

    it('D32-F03: Windows Phone 互換 UA・空 UA は unknown、Macintosh + maxTouchPoints=1 は desktop として境界厳密分類する', () => {
      // Act
      const wpResult = pwaInstallPolicy.classifyEnvironment(WINDOWS_PHONE_COMPAT_UA, 5);
      const emptyResult = pwaInstallPolicy.classifyEnvironment('', 0);
      const macTouchOneResult = pwaInstallPolicy.classifyEnvironment(DESKTOP_SAFARI_MAC_UA, 1);

      // Assert
      expect(wpResult.ok).toBe(true);
      if (wpResult.ok) {
        expect(wpResult.value.platform).toBe('unknown');
      }
      expect(emptyResult.ok).toBe(true);
      if (emptyResult.ok) {
        expect(emptyResult.value).toEqual({ platform: 'unknown', browser: 'other' });
      }
      expect(macTouchOneResult.ok).toBe(true);
      if (macTouchOneResult.ok) {
        expect(macTouchOneResult.value).toEqual({ platform: 'desktop', browser: 'safari' });
      }
    });

    it('D32-F04: isStandalone=true と hasNativeInstallPrompt=true が競合しても必ず installed を最優先する', () => {
      // Arrange
      const conflictingSnapshot: PwaEnvironmentSnapshot = {
        userAgent: ANDROID_CHROME_UA,
        maxTouchPoints: 5,
        isStandalone: true,
        hasNativeInstallPrompt: true,
      };

      // Act
      const result = pwaInstallPolicy.resolveInstallGuidance(conflictingSnapshot);

      // Assert
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toEqual({
        status: 'installed',
        platform: 'android',
      });
    });

    it('D32-F05: Android WebView の ; wv; 終端および iOS WKWebView を in-app-webview と厳密分類する', () => {
      // Act
      const androidWv = pwaInstallPolicy.classifyEnvironment(ANDROID_WV_SEMICOLON_UA, 5);
      const iosWkWv = pwaInstallPolicy.classifyEnvironment(IPHONE_WKWEBVIEW_UA, 5);

      // Assert
      expect(androidWv.ok).toBe(true);
      if (androidWv.ok) {
        expect(androidWv.value).toEqual({ platform: 'android', browser: 'in-app-webview' });
      }
      expect(iosWkWv.ok).toBe(true);
      if (iosWkWv.ok) {
        expect(iosWkWv.value).toEqual({ platform: 'ios', browser: 'in-app-webview' });
      }
    });
  });
});
