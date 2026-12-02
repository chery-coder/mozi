import * as React from 'react';
import type { MoziApi } from '../App.js';
import { useApp } from '../i18n.js';
import { AppIcon } from './AppIcon.js';

export interface BrowserCapture {
  base64: string;
  width: number;
  height: number;
}

export type BrowserCaptureFn = () => Promise<BrowserCapture | null>;

export interface BrowserCaptureRef {
  current: BrowserCaptureFn | null;
}

interface WebviewElement extends HTMLElement {
  src: string;
  partition: string;
  loadURL(url: string): Promise<void>;
  getURL(): string;
  getTitle(): string;
  goBack(): void;
  goForward(): void;
  reload(): void;
  canGoBack(): boolean;
  canGoForward(): boolean;
  isLoading(): boolean;
  getWebContentsId(): number;
  capturePage(): Promise<{
    toDataURL(): string;
    toPNG(): Buffer;
    getSize(): { width: number; height: number };
  }>;
}

export interface BrowserPanelProps {
  api: MoziApi;
  sessionId: string;
  initialUrl?: string;
  onClose: () => void;
  captureRef: BrowserCaptureRef;
  onCapture: () => void;
  captureError?: string | null;
  onDismissCaptureError?: () => void;
}

function normalizeUrl(input: string): string {
  const s = input.trim();
  if (!s) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || s.startsWith('about:') || s.startsWith('file://'))
    return s;
  return `https://${s}`;
}

const DEFAULT_URL = 'https://www.bing.com';

export function BrowserPanel(props: BrowserPanelProps): React.ReactElement {
  const { t } = useApp();
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const webviewRef = React.useRef<WebviewElement | null>(null);
  const [urlInput, setUrlInput] = React.useState(props.initialUrl ?? DEFAULT_URL);
  const [canGoBack, setCanGoBack] = React.useState(false);
  const [canGoForward, setCanGoForward] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const syncNav = (wv: WebviewElement): void => {
    setCanGoBack(wv.canGoBack());
    setCanGoForward(wv.canGoForward());
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: webview 生命周期随 sessionId 绑定
  React.useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const wv = document.createElement('webview') as unknown as WebviewElement;
    wv.partition = `persist:mozi-${props.sessionId}`;
    wv.className = 'browser-webview';
    wv.src = props.initialUrl ?? DEFAULT_URL;
    host.appendChild(wv);
    webviewRef.current = wv;

    const onDomReady = (): void => {
      syncNav(wv);
      try {
        const webContentsId = wv.getWebContentsId();
        void props.api
          .invoke('browser:attach', { sessionId: props.sessionId, webContentsId })
          .then((r) => {
            const res = r as { ok: boolean; error?: string };
            if (!res.ok) setError(res.error ?? '浏览器桥接失败');
          })
          .catch(() => setError('浏览器桥接失败'));
      } catch {
        setError('浏览器桥接失败');
      }
    };
    const onDidNavigate = (e: Event): void => {
      const url = (e as CustomEvent<{ url?: string }>).detail?.url;
      syncNav(wv);
      setUrlInput(url ?? wv.getURL());
      setError(null);
    };
    const onStopLoading = (): void => {
      syncNav(wv);
    };
    const onFailLoad = (e: Event): void => {
      const detail = (
        e as CustomEvent<{
          errorDescription?: string;
          validatedURL?: string;
          isMainFrame?: boolean;
        }>
      ).detail;
      if (detail?.isMainFrame === false) return;
      setError(detail?.errorDescription || detail?.validatedURL || '页面加载失败');
    };

    wv.addEventListener('dom-ready', onDomReady);
    wv.addEventListener('did-navigate', onDidNavigate);
    wv.addEventListener('did-navigate-in-page', onDidNavigate);
    wv.addEventListener('did-stop-loading', onStopLoading);
    wv.addEventListener('did-fail-load', onFailLoad);

    props.captureRef.current = async () => {
      const el = webviewRef.current;
      if (!el) return null;
      try {
        const img = await el.capturePage();
        const dataUrl = img.toDataURL();
        const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
        const size = img.getSize();
        return { base64, width: size.width, height: size.height };
      } catch {
        return null;
      }
    };

    return () => {
      void props.api.invoke('browser:detach', { sessionId: props.sessionId }).catch(() => {});
      wv.removeEventListener('dom-ready', onDomReady);
      wv.removeEventListener('did-navigate', onDidNavigate);
      wv.removeEventListener('did-navigate-in-page', onDidNavigate);
      wv.removeEventListener('did-stop-loading', onStopLoading);
      wv.removeEventListener('did-fail-load', onFailLoad);
      wv.remove();
      webviewRef.current = null;
      props.captureRef.current = null;
    };
  }, [props.sessionId]);

  const navigate = (raw: string): void => {
    const wv = webviewRef.current;
    const url = normalizeUrl(raw);
    if (!wv || !url) return;
    setError(null);
    void wv.loadURL(url).catch((e: unknown) => {
      setError(e instanceof Error ? e.message : '导航失败');
    });
  };

  return (
    <div className="browser-panel">
      <div className="browser-toolbar">
        <button
          type="button"
          className="btn-icon"
          disabled={!canGoBack}
          aria-label={t('chat.browser.back')}
          onClick={() => webviewRef.current?.goBack()}
        >
          <AppIcon name="arrowLeft" />
        </button>
        <button
          type="button"
          className="btn-icon"
          disabled={!canGoForward}
          aria-label={t('chat.browser.forward')}
          onClick={() => webviewRef.current?.goForward()}
        >
          <AppIcon name="arrowRight" />
        </button>
        <button
          type="button"
          className="btn-icon"
          aria-label={t('chat.browser.reload')}
          onClick={() => webviewRef.current?.reload()}
        >
          <AppIcon name="refresh" />
        </button>
        <input
          className="browser-url-input"
          value={urlInput}
          placeholder={t('chat.browser.url.placeholder')}
          spellCheck={false}
          onChange={(e) => setUrlInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              navigate(urlInput);
            }
          }}
        />
        <button
          type="button"
          className="btn-icon"
          aria-label={t('chat.browser.annotate')}
          onClick={() => props.onCapture()}
        >
          <AppIcon name="camera" />
        </button>
        <button
          type="button"
          className="btn-icon"
          aria-label={t('chat.browser.close')}
          onClick={props.onClose}
        >
          <AppIcon name="x" />
        </button>
      </div>

      {error ? (
        <div className="notice-line" role="alert">
          <span>{error}</span>
        </div>
      ) : null}

      {props.captureError ? (
        <div className="notice-line" role="alert">
          <span>{props.captureError}</span>
          <button
            type="button"
            className="btn-icon"
            onClick={() => props.onDismissCaptureError?.()}
            aria-label={t('chat.screenshot.dismiss')}
          >
            <AppIcon name="x" />
          </button>
        </div>
      ) : null}

      <div className="browser-webview-host" ref={hostRef} />
    </div>
  );
}
