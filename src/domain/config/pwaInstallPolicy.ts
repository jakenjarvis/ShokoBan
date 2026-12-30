/**
 * 実装 D-32: PwaInstallPolicy
 * 参照IF定義書: docs/interfaces/D32-pwa-install-policy.md
 * 所属抽象層: pure-logic-boundary (domain-config)
 */
import type { Result } from '../common/contracts';
import type {
  PwaBrowserKind,
  PwaEnvironmentClassification,
  PwaEnvironmentSnapshot,
  PwaInstallGuidance,
  PwaInstallPolicy,
  PwaPlatformKind,
} from './pwaInstallPolicy.contract';

const WINDOWS_PHONE_RE = /windows phone/i;
const ANDROID_RE = /android/i;
const IOS_HANDHELD_RE = /iphone|ipod/i;
const IPAD_RE = /ipad/i;
const MACINTOSH_RE = /macintosh/i;
const DESKTOP_OS_RE = /windows nt|macintosh|mac os x|linux|cros/i;

const IN_APP_WEBVIEW_RE =
  /(?:line\/|fban|fbav|instagram|micromessenger|twitter|slack|tiktok|;\s*wv[;)])/i;
const IOS_KNOWN_BROWSER_RE = /safari\/|crios\/|fxios\/|edgios\/|opios\//i;
const FIREFOX_RE = /(?:firefox\/|fxios\/)/i;
const SEAMONKEY_RE = /seamonkey\//i;
const CHROMIUM_RE =
  /(?:chrome\/|crios\/|edg\/|edga\/|edgios\/|samsungbrowser\/|opr\/|opios\/|brave)/i;
const SAFARI_RE = /safari\//i;

interface GuideCopy {
  readonly buttonLabel: string;
  readonly guideTitle: string;
  readonly steps: readonly string[];
  readonly note: string;
}

function invalidInput<T>(field: string, message: string): Result<T> {
  return {
    ok: false,
    error: {
      code: 'INVALID_INPUT',
      field,
      message,
    },
  };
}

function detectPlatform(userAgent: string, maxTouchPoints: number): PwaPlatformKind {
  if (WINDOWS_PHONE_RE.test(userAgent)) {
    return 'unknown';
  }
  if (ANDROID_RE.test(userAgent)) {
    return 'android';
  }
  if (IOS_HANDHELD_RE.test(userAgent)) {
    return 'ios';
  }
  if (IPAD_RE.test(userAgent) || (MACINTOSH_RE.test(userAgent) && maxTouchPoints > 1)) {
    return 'ipados';
  }
  if (DESKTOP_OS_RE.test(userAgent)) {
    return 'desktop';
  }
  return 'unknown';
}

function detectBrowser(userAgent: string, platform: PwaPlatformKind): PwaBrowserKind {
  if (IN_APP_WEBVIEW_RE.test(userAgent)) {
    return 'in-app-webview';
  }
  if (
    (platform === 'ios' || platform === 'ipados') &&
    /applewebkit/i.test(userAgent) &&
    !IOS_KNOWN_BROWSER_RE.test(userAgent)
  ) {
    return 'in-app-webview';
  }
  if (FIREFOX_RE.test(userAgent) && !SEAMONKEY_RE.test(userAgent)) {
    return 'firefox';
  }
  if (CHROMIUM_RE.test(userAgent)) {
    return 'chromium';
  }
  if (SAFARI_RE.test(userAgent)) {
    return 'safari';
  }
  return 'other';
}

function resolveManualGuideCopy(
  platform: 'android' | 'ios' | 'ipados',
  browser: PwaBrowserKind,
): GuideCopy {
  if (platform === 'android') {
    if (browser === 'firefox') {
      return {
        buttonLabel: 'Androidにアプリ追加',
        guideTitle: 'Android（Firefox）でホーム画面に追加する手順',
        steps: [
          'Firefox のアドレスバー横にあるメニュー（⋮）をタップします。',
          '「インストール」または「ホーム画面に追加」を選択します。',
          '確認ダイアログで「追加」をタップすると、アプリアイコンがホーム画面に作成されます。',
        ],
        note: 'オフライン起動や全画面表示で安定利用するには、追加したホーム画面のアイコンから起動してください。',
      };
    }
    if (browser === 'in-app-webview' || browser === 'other') {
      return {
        buttonLabel: 'Androidにアプリ追加',
        guideTitle: 'Android で証拠番をアプリとしてインストールする手順',
        steps: [
          '現在ご利用中のアプリ内ブラウザのメニューから「Chrome で開く」（または標準ブラウザで開く）を選択します。',
          'Chrome で証拠番が開いたら、右上のメニュー（⋮）をタップします。',
          '「アプリをインストール」または「ホーム画面に追加」をタップして完了します。',
        ],
        note: 'アプリ内ブラウザ（LINE・SNS等）では PWA の直接インストールが制限されるため、Chrome / Edge / Samsung Internet で開き直してください。',
      };
    }
    return {
      buttonLabel: 'Androidにアプリ追加',
      guideTitle: 'Android（Chrome / Edge / Samsung）でアプリを追加する手順',
      steps: [
        'ブラウザ右上（または右下）のメニュー（⋮ または ≡）をタップします。',
        '「アプリをインストール」または「ホーム画面に追加」を選択します。',
        '表示された確認画面で「インストール」をタップするとホーム画面に追加されます。',
      ],
      note: 'すでに端末へ追加済みの場合や直前にダイアログを閉じた場合は、ブラウザのメニューからいつでもインストールできます。',
    };
  }

  const deviceName = platform === 'ipados' ? 'iPad' : 'iPhone';
  const shortButton = platform === 'ipados' ? 'iPadに追加' : 'iPhoneに追加';

  if (browser === 'safari') {
    return {
      buttonLabel: shortButton,
      guideTitle: `${deviceName}（Safari）でホーム画面に追加する手順`,
      steps: [
        'Safari の画面下部（iPad は上部）にある共有ボタン（□に上矢印）をタップします。',
        'メニューを下にスクロールして「ホーム画面に追加」をタップします。',
        '名称（証拠番）を確認し、右上の「追加」をタップするとアプリとして起動できます。',
      ],
      note: 'ホーム画面から起動するとアドレスバーが消え、オフライン対応の専用アプリ画面で利用できます。',
    };
  }

  return {
    buttonLabel: shortButton,
    guideTitle: `${deviceName} でホーム画面に追加する手順（Safari 推奨）`,
    steps: [
      '現在のブラウザまたはアプリ内ブラウザのメニューから「Safari で開く」を選択します（Chrome / Edge の共有メニューからも追加できる場合があります）。',
      'Safari の共有ボタン（□に上矢印）をタップし、下にスクロールして「ホーム画面に追加」を選択します。',
      '右上の「追加」をタップすると、ホーム画面から専用アプリとして起動できます。',
    ],
    note: `${deviceName} では Safari から「ホーム画面に追加」を実行すると、オフライン動作と暗号化 IndexedDB の保持が最も安定します。`,
  };
}

function resolveNativePromptCopy(platform: PwaPlatformKind, browser: PwaBrowserKind): GuideCopy {
  if (platform === 'android' || platform === 'ios' || platform === 'ipados') {
    const manual = resolveManualGuideCopy(platform, browser);
    return {
      ...manual,
      buttonLabel: platform === 'android' ? 'Androidにインストール' : manual.buttonLabel,
    };
  }

  return {
    buttonLabel: 'PWAとして端末に追加',
    guideTitle: 'デスクトップ端末にアプリとしてインストールする手順',
    steps: [
      'アドレスバー右端のインストールアイコン（PC と下矢印のマーク）をクリックします。',
      'アイコンが見当たらない場合はブラウザ右上のメニュー（⋮）から「証拠番をインストール」を選択します。',
      '確認ダイアログで「インストール」をクリックすると独立ウィンドウで起動できます。',
    ],
    note: 'ネイティブのインストール確認を閉じた後も、アドレスバーやブラウザメニューからいつでも追加できます。',
  };
}

export const pwaInstallPolicy: PwaInstallPolicy = {
  classifyEnvironment(
    userAgent: string,
    maxTouchPoints: number,
  ): Result<PwaEnvironmentClassification> {
    if (typeof userAgent !== 'string') {
      return invalidInput('userAgent', 'userAgent は文字列で指定してください。');
    }
    if (
      typeof maxTouchPoints !== 'number' ||
      !Number.isInteger(maxTouchPoints) ||
      maxTouchPoints < 0
    ) {
      return invalidInput('maxTouchPoints', 'maxTouchPoints は 0 以上の整数で指定してください。');
    }

    const platform = detectPlatform(userAgent, maxTouchPoints);
    const browser = detectBrowser(userAgent, platform);
    return {
      ok: true,
      value: {
        platform,
        browser,
      },
    };
  },

  resolveInstallGuidance(snapshot: PwaEnvironmentSnapshot): Result<PwaInstallGuidance> {
    if (snapshot === null || typeof snapshot !== 'object') {
      return invalidInput('snapshot', 'snapshot はオブジェクトで指定してください。');
    }
    if (typeof snapshot.isStandalone !== 'boolean') {
      return invalidInput('isStandalone', 'isStandalone は真偽値で指定してください。');
    }
    if (typeof snapshot.hasNativeInstallPrompt !== 'boolean') {
      return invalidInput(
        'hasNativeInstallPrompt',
        'hasNativeInstallPrompt は真偽値で指定してください。',
      );
    }

    const classified = this.classifyEnvironment(snapshot.userAgent, snapshot.maxTouchPoints);
    if (!classified.ok) {
      return classified;
    }

    const { platform, browser } = classified.value;

    if (snapshot.isStandalone) {
      return {
        ok: true,
        value: {
          status: 'installed',
          platform,
        },
      };
    }

    if (snapshot.hasNativeInstallPrompt) {
      const copy = resolveNativePromptCopy(platform, browser);
      return {
        ok: true,
        value: {
          status: 'native-prompt',
          platform,
          browser,
          ...copy,
        },
      };
    }

    if (platform === 'android' || platform === 'ios' || platform === 'ipados') {
      const copy = resolveManualGuideCopy(platform, browser);
      return {
        ok: true,
        value: {
          status: 'manual-guide',
          platform,
          browser,
          ...copy,
        },
      };
    }

    return {
      ok: true,
      value: {
        status: 'unavailable',
        platform,
        browser,
      },
    };
  },
};
