import type { DeviceRecord, RemoteGatewayStatus } from '@mozi/protocol';
import * as React from 'react';
import type { MoziApi } from '../App.js';
import { AppIcon } from './AppIcon.js';

export interface MobilePanelProps {
  api?: MoziApi;
}

function renderQrSvg(text: string): React.ReactElement {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (startX: number, startY: number): void => {
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 7; x++) {
        if (
          x === 0 ||
          x === 6 ||
          y === 0 ||
          y === 6 ||
          (x >= 2 && x <= 4 && y >= 2 && y <= 4)
        ) {
          grid[startY + y]![startX + x] = true;
        }
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(size - 7, 0);
  drawFinder(0, size - 7);

  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }

  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const inTopLeft = x < 8 && y < 8;
      const inTopRight = x >= size - 8 && y < 8;
      const inBottomLeft = x < 8 && y >= size - 8;
      if (!inTopLeft && !inTopRight && !inBottomLeft) {
        grid[y]![x] = ((hash ^ (x * 37 + y * 17)) + x * y) % 3 === 0;
      }
    }
  }

  return (
    <svg
      width="128"
      height="128"
      viewBox={`0 0 ${size} ${size}`}
      style={{ background: '#ffffff', borderRadius: 12, padding: 8 }}
    >
      {grid.map((row, y) =>
        row.map((active, x) =>
          active ? (
            <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#181818" />
          ) : null,
        ),
      )}
    </svg>
  );
}

export function MobilePanel(props: MobilePanelProps): React.ReactElement {
  const api = props.api ?? window.mozi;
  const [status, setStatus] = React.useState<RemoteGatewayStatus | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [copied, setCopied] = React.useState(false);
  const [actionErr, setActionErr] = React.useState<string | null>(null);

  const [relayInput, setRelayInput] = React.useState('');
  const [relaySecretInput, setRelaySecretInput] = React.useState('');
  const [customUrlInput, setCustomUrlInput] = React.useState('');

  const fetchStatus = React.useCallback(async () => {
    try {
      const res = (await api?.invoke('remote:status', {})) as RemoteGatewayStatus | undefined;
      if (res) {
        setStatus(res);
        if (res.relayUrl && !relayInput) setRelayInput(res.relayUrl);
        if (res.customUrl && !customUrlInput) setCustomUrlInput(res.customUrl);
      }
    } finally {
      setLoading(false);
    }
  }, [api, relayInput, customUrlInput]);

  React.useEffect(() => {
    void fetchStatus();
    const off = api?.on('remote:changed', (s) => setStatus(s as RemoteGatewayStatus));
    const timer = setInterval(() => void fetchStatus(), 5000);
    return () => {
      off?.();
      clearInterval(timer);
    };
  }, [api, fetchStatus]);

  const handleRefreshCode = async (): Promise<void> => {
    try {
      setActionErr(null);
      await api?.invoke('remote:newPairingCode', {});
      await fetchStatus();
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : '刷新失败');
    }
  };

  const handleToggle = async (enabled: boolean): Promise<void> => {
    try {
      setActionErr(null);
      const res = (await api?.invoke('remote:toggle', { enabled })) as
        | RemoteGatewayStatus
        | undefined;
      if (res) setStatus(res);
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : '切换失败');
    }
  };

  const handleSetMode = async (mode: 'lan' | 'relay' | 'custom'): Promise<void> => {
    try {
      setActionErr(null);
      const res = (await api?.invoke('remote:setMode', { mode })) as
        | RemoteGatewayStatus
        | undefined;
      if (res) setStatus(res);
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : '切换失败');
    }
  };

  const handleSaveRelay = async (): Promise<void> => {
    if (!relayInput.trim()) {
      setActionErr('请输入中继地址');
      return;
    }
    try {
      setActionErr(null);
      const res = (await api?.invoke('remote:setRelayConfig', {
        relayUrl: relayInput.trim(),
        secret: relaySecretInput.trim() || undefined,
      })) as RemoteGatewayStatus | undefined;
      if (res) setStatus(res);
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : '保存失败');
    }
  };

  const handleSaveCustomUrl = async (): Promise<void> => {
    if (!customUrlInput.trim()) {
      setActionErr('请输入公网地址');
      return;
    }
    try {
      setActionErr(null);
      const res = (await api?.invoke('remote:setCustomUrl', {
        customUrl: customUrlInput.trim(),
      })) as RemoteGatewayStatus | undefined;
      if (res) setStatus(res);
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : '保存失败');
    }
  };

  const handleRevoke = async (deviceId: string): Promise<void> => {
    if (!confirm('确认吊销该设备权限？')) return;
    try {
      setActionErr(null);
      await api?.invoke('remote:revokeDevice', { deviceId });
      await fetchStatus();
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : '操作失败');
    }
  };

  const activeMode = status?.mode ?? 'lan';
  const activeUrl = status?.activeUrl || status?.urls?.[0] || 'ws://localhost:8787';
  const qrPayload = `mozi://pair?url=${encodeURIComponent(activeUrl)}&code=${
    status?.pairingCode ?? ''
  }`;

  const timeLeftSec = status
    ? Math.max(0, Math.floor((status.codeExpiresAt - Date.now()) / 1000))
    : 0;
  const minutes = Math.floor(timeLeftSec / 60);
  const seconds = timeLeftSec % 60;

  if (loading && !status) {
    return (
      <div className="empty-state">
        <AppIcon name="mobile" />
      </div>
    );
  }

  return (
    <div className="page-scroll">
      <div className="page-inner">
        <div className="page-head">
          <h1 className="page-title">移动互联</h1>
          <button
            type="button"
            className={status?.enabled ? 'btn-sm' : 'btn-primary'}
            onClick={() => void handleToggle(!status?.enabled)}
          >
            <AppIcon name={status?.enabled ? 'pause' : 'play'} />
            <span>{status?.enabled ? '停止网关' : '启动网关'}</span>
          </button>
        </div>

        {actionErr ? <div className="form-error">{actionErr}</div> : null}

        <div className="flat-grid-2">
          <div className="kpi-item">
            <span className="kpi-label">网关状态</span>
            <span className={status?.enabled ? 'kpi-value accent' : 'kpi-value'}>
              {status?.enabled ? '运行中' : '已停止'}
            </span>
          </div>
          <div className="kpi-item">
            <span className="kpi-label">在线设备</span>
            <span className="kpi-value">{status?.connectedClients ?? 0}</span>
          </div>
        </div>

        <div className="toolbar-row">
          <div className="segmented-group">
            <button
              type="button"
              className={`segmented-btn${activeMode === 'lan' ? ' active' : ''}`}
              onClick={() => void handleSetMode('lan')}
            >
              局域网
            </button>
            <button
              type="button"
              className={`segmented-btn${activeMode === 'relay' ? ' active' : ''}`}
              onClick={() => void handleSetMode('relay')}
            >
              中继隧道
            </button>
            <button
              type="button"
              className={`segmented-btn${activeMode === 'custom' ? ' active' : ''}`}
              onClick={() => void handleSetMode('custom')}
            >
              自定义地址
            </button>
          </div>
        </div>

        {activeMode === 'relay' ? (
          <div className="form-stack">
            <div className="input-row-group">
              <input
                type="text"
                className="input-field"
                placeholder="ws://relay.mozi.pub:8788"
                value={relayInput}
                onChange={(e) => setRelayInput(e.target.value)}
              />
              <input
                type="password"
                className="input-field"
                style={{ maxWidth: 220 }}
                placeholder="访问密钥"
                value={relaySecretInput}
                onChange={(e) => setRelaySecretInput(e.target.value)}
              />
              <button
                type="button"
                className="btn-primary"
                onClick={() => void handleSaveRelay()}
              >
                连接
              </button>
            </div>
          </div>
        ) : activeMode === 'custom' ? (
          <div className="form-stack">
            <div className="input-row-group">
              <input
                type="text"
                className="input-field"
                placeholder="wss://mozi.example.com"
                value={customUrlInput}
                onChange={(e) => setCustomUrlInput(e.target.value)}
              />
              <button
                type="button"
                className="btn-primary"
                onClick={() => void handleSaveCustomUrl()}
              >
                保存
              </button>
            </div>
          </div>
        ) : null}

        <section className="section-block">
          <div className="section-head">
            <h2 className="section-title">
              <AppIcon name="key" />
              <span>配对连接</span>
            </h2>
            <button
              type="button"
              className="btn-sm"
              onClick={() => void handleRefreshCode()}
            >
              <AppIcon name="refresh" />
              <span>刷新</span>
            </button>
          </div>

          <div className="flat-tile">
            <div className="pairing-layout">
              <div className="section-block">
                <div className="pairing-digits">
                  {(status?.pairingCode ?? '------').split('').map((ch, idx) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: 固定6位配对码
                    <div key={idx} className="pairing-digit">
                      {ch}
                    </div>
                  ))}
                </div>
                <div className="kv-label">
                  {minutes}:{seconds.toString().padStart(2, '0')} · {activeUrl}
                </div>
                <div>
                  <button
                    type="button"
                    className="btn-sm"
                    style={{ background: 'var(--bg-canvas)' }}
                    onClick={() => {
                      void navigator.clipboard?.writeText(activeUrl);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                  >
                    <AppIcon name={copied ? 'check' : 'copy'} />
                    <span>{copied ? '已复制' : '复制地址'}</span>
                  </button>
                </div>
              </div>
              {renderQrSvg(qrPayload)}
            </div>
          </div>
        </section>

        <section className="section-block">
          <div className="section-head">
            <h2 className="section-title">
              <AppIcon name="mobile" />
              <span>已配对设备</span>
            </h2>
          </div>

          {!status?.devices || status.devices.length === 0 ? (
            <div className="kv-label">暂无设备</div>
          ) : (
            <div className="flat-list">
              {status.devices.map((dev: DeviceRecord) => {
                const isRevoked = Boolean(dev.revokedAt);
                return (
                  <div
                    key={dev.deviceId}
                    className={`flat-row intent-host${isRevoked ? ' disabled' : ''}`}
                  >
                    <div className="flat-row-main">
                      <AppIcon name="mobile" />
                      <div className="flat-row-text">
                        <div className="flat-row-title">{dev.name}</div>
                        <div className="flat-row-meta">
                          <span>{dev.platform}</span>
                          <span>{new Date(dev.pairedAt).toLocaleDateString()}</span>
                        </div>
                      </div>
                    </div>
                    {!isRevoked ? (
                      <div className="intent-actions">
                        <button
                          type="button"
                          className="btn-sm"
                          onClick={() => void handleRevoke(dev.deviceId)}
                        >
                          吊销
                        </button>
                      </div>
                    ) : (
                      <span className="kv-label">已吊销</span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
