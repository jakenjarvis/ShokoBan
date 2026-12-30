/**
 * ブラウザファイルダウンロード補助（Export Adapter Utility）
 * 所属抽象層: pure-logic-boundary (adapters-export)
 */

export function triggerBrowserDownload(
  bytes: Uint8Array | string,
  fileName: string,
  mimeType: string,
): void {
  const blob =
    typeof bytes === 'string'
      ? new Blob([bytes], { type: mimeType })
      : new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
