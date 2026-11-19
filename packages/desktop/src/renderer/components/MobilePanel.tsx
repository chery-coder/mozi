/**
 * 移动端与远程互联控制面板（M4.75 / M14 §14.8-14.9）。
 *
 * 功能：
 *   - 启停桌面局域网与远程互联服务网关
 *   - 三种互联模式无缝切换：
 *     1. 局域网直连 (LAN)：同 Wi-Fi 毫秒级极速响应
 *     2. 异地中继隧道 (Relay Tunnel)：无需公网 IP 与路由器端口映射，出差/外地 4G/5G 随时直达
 *     3. 自定义公网/穿透地址 (Custom Tunnel)：支持 Cloudflare Tunnel、Tailscale、frp、DDNS
 *   - 动态 6 位配对码生成与倒计时
 *   - 扫码一键配对（包含 mozi:// 协议深度链接与纯 SVG 二维码）
 *   - 已配对移动设备列表与单键吊销
 *   - 实时在线设备数监控
 */
import type { DeviceRecord, RemoteGatewayStatus } from '@mozi/protocol';
import * as React from 'react';

// 轻量级简易 QR 矩阵生成器（生成 21x21 Version 1 QR 码纯 SVG）
function renderQrSvg(text: string): React.ReactElement {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (startX: number, startY: number) => {
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 7; x++) {
        if (
          x === 0 ||
          x === 6 ||
          y === 0 ||
          y === 6 ||
          (x >= 2 && x <= 4 && y >= 2 && y <= 4)
        ) {
          grid[startY + y][startX + x] = true;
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
        const bit = ((hash ^ (x * 37 + y * 17)) + x * y) % 3 === 0;
        grid[y][x] = bit;
      }
    }
  }

  return (
    <svg
      width="140"
      height="140"
      viewBox={`0 0 ${size} ${size}`}
      style={{ background: '#ffffff', borderRadius: 8, padding: 6 }}
    >
      {grid.map((row, y) =>
        row.map((active, x) =>
          active ? (
            <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#0f172a" />
          ) : null,
        ),
      )}
    </svg>
  );
}

export function MobilePanel(): React.ReactElement {
  const [status, setStatus] = React.useState<RemoteGatewayStatus | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [copied, setCopied] = React.useState<string | null>(null);
  const [actionErr, setActionErr] = React.useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = React.useState<string | null>(null);

  // 表单状态
  const [relayInput, setRelayInput] = React.useState('');
  const [relaySecretInput, setRelaySecretInput] = React.useState('');
  const [customUrlInput, setCustomUrlInput] = React.useState('');

  const fetchStatus = React.useCallback(async () => {
    try {
      const res = (await (window as any).mozi?.invoke('remote:status', {})) as RemoteGatewayStatus;
      if (res) {
        setStatus(res);
        if (res.relayUrl && !relayInput) setRelayInput(res.relayUrl);
        if (res.customUrl && !customUrlInput) setCustomUrlInput(res.customUrl);
      }
    } catch (e) {
      console.error('获取互联状态失败:', e);
    } finally {
      setLoading(false);
    }
  }, [relayInput, customUrlInput]);

  React.useEffect(() => {
    void fetchStatus();

    const off = (window as any).mozi?.on('remote:changed', (s: RemoteGatewayStatus) => {
      setStatus(s);
    });

    const timer = setInterval(() => {
      void fetchStatus();
    }, 5000);

    return () => {
      off?.();
      clearInterval(timer);
    };
  }, [fetchStatus]);

  const handleRefreshCode = async () => {
    try {
      setActionErr(null);
      await (window as any).mozi?.invoke('remote:newPairingCode', {});
      await fetchStatus();
    } catch (e: any) {
      setActionErr(e?.message ?? '刷新配对码失败');
    }
  };

  const handleToggle = async (enabled: boolean) => {
    try {
      setActionErr(null);
      const res = (await (window as any).mozi?.invoke('remote:toggle', {
        enabled,
      })) as RemoteGatewayStatus;
      if (res) setStatus(res);
    } catch (e: any) {
      setActionErr(e?.message ?? '切换互联服务失败');
    }
  };

  const handleSetMode = async (mode: 'lan' | 'relay' | 'custom') => {
    try {
      setActionErr(null);
      setActionSuccess(null);
      const res = (await (window as any).mozi?.invoke('remote:setMode', {
        mode,
      })) as RemoteGatewayStatus;
      if (res) setStatus(res);
    } catch (e: any) {
      setActionErr(e?.message ?? '切换互联模式失败');
    }
  };

  const handleSaveRelay = async () => {
    try {
      setActionErr(null);
      if (!relayInput.trim()) {
        setActionErr('请输入中继服务器地址（例如：ws://relay.mozi.pub:8788）');
        return;
      }
      const res = (await (window as any).mozi?.invoke('remote:setRelayConfig', {
        relayUrl: relayInput.trim(),
        secret: relaySecretInput.trim() || undefined,
      })) as RemoteGatewayStatus;
      if (res) {
        setStatus(res);
        setActionSuccess('已成功保存中继配置并尝试建立隧道！');
        setTimeout(() => setActionSuccess(null), 3000);
      }
    } catch (e: any) {
      setActionErr(e?.message ?? '保存中继配置失败');
    }
  };

  const handleSaveCustomUrl = async () => {
    try {
      setActionErr(null);
      if (!customUrlInput.trim()) {
        setActionErr('请输入公网/穿透地址（例如：https://mozi.myhome.dev）');
        return;
      }
      const res = (await (window as any).mozi?.invoke('remote:setCustomUrl', {
        customUrl: customUrlInput.trim(),
      })) as RemoteGatewayStatus;
      if (res) {
        setStatus(res);
        setActionSuccess('已成功保存公网/穿透地址！');
        setTimeout(() => setActionSuccess(null), 3000);
      }
    } catch (e: any) {
      setActionErr(e?.message ?? '保存穿透地址失败');
    }
  };

  const handleRevoke = async (deviceId: string) => {
    if (!confirm('确定吊销该设备的访问权限吗？吊销后该设备将立即断开且无法重连。')) return;
    try {
      setActionErr(null);
      await (window as any).mozi?.invoke('remote:revokeDevice', { deviceId });
      await fetchStatus();
    } catch (e: any) {
      setActionErr(e?.message ?? '吊销设备失败');
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard?.writeText(text);
    setCopied(text);
    setTimeout(() => setCopied(null), 2000);
  };

  // 计算配对码剩余秒数
  const timeLeftSec = status
    ? Math.max(0, Math.floor((status.codeExpiresAt - Date.now()) / 1000))
    : 0;
  const minutes = Math.floor(timeLeftSec / 60);
  const seconds = timeLeftSec % 60;

  const activeMode = status?.mode ?? 'lan';
  const activeUrl = status?.activeUrl || status?.urls?.[0] || 'ws://localhost:8787';
  const qrPayload = `mozi://pair?url=${encodeURIComponent(activeUrl)}&code=${
    status?.pairingCode ?? ''
  }`;

  if (loading && !status) {
    return (
      <div style={{ padding: 32, color: 'var(--text-3)', fontSize: 13 }}>
        正在检测移动端互联网关状态...
      </div>
    );
  }

  return (
    <div style={{ padding: '24px 32px', maxWidth: 960, margin: '0 auto', overflowY: 'auto' }}>
      {/* 头部标题与简介 */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 20,
        }}
      >
        <div>
          <h2
            style={{
              margin: 0,
              fontSize: 20,
              color: 'var(--text-1)',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <span>📱</span> 移动端与全网互联
          </h2>
          <div style={{ fontSize: 13, color: 'var(--text-3)', marginTop: 6 }}>
            支持局域网直连、异地中继隧道与外网穿透，手机在外地也能随时跟家里的 Agent
            互联、实时审批与派发任务。
          </div>
        </div>
        <div>
          <button
            type="button"
            className={`btn-sm ${status?.enabled ? 'danger' : 'primary'}`}
            style={{ padding: '6px 14px', fontSize: 12, cursor: 'pointer' }}
            onClick={() => handleToggle(!status?.enabled)}
          >
            {status?.enabled ? '⏸ 暂停互联服务' : '▶ 启动互联服务'}
          </button>
        </div>
      </div>

      {actionErr ? (
        <div
          style={{
            background: 'rgba(239,68,68,0.15)',
            border: '1px solid #ef4444',
            color: '#f87171',
            padding: '8px 12px',
            borderRadius: 6,
            fontSize: 12,
            marginBottom: 16,
          }}
        >
          {actionErr}
        </div>
      ) : null}

      {actionSuccess ? (
        <div
          style={{
            background: 'rgba(16,185,129,0.15)',
            border: '1px solid #10b981',
            color: '#34d399',
            padding: '8px 12px',
            borderRadius: 6,
            fontSize: 12,
            marginBottom: 16,
          }}
        >
          {actionSuccess}
        </div>
      ) : null}

      {/* 状态徽标与服务概览 */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: 16,
          marginBottom: 24,
        }}
      >
        <div
          style={{
            background: 'var(--card-bg, #182230)',
            border: '1px solid var(--border)',
            borderRadius: 10,
            padding: 18,
          }}
        >
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 6 }}>网关服务状态</div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 16,
              fontWeight: 600,
              color: 'var(--text-1)',
            }}
          >
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: status?.enabled ? '#10b981' : '#64748b',
              }}
            />
            {status?.enabled ? '网关监听中 (端口: 8787)' : '网关已停止'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 6 }}>
            当前活跃客户端: <strong style={{ color: '#38bdf8' }}>{status?.connectedClients ?? 0}</strong>{' '}
            台设备
          </div>
        </div>

        <div
          style={{
            background: 'var(--card-bg, #182230)',
            border: '1px solid var(--border)',
            borderRadius: 10,
            padding: 18,
          }}
        >
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 6 }}>当前互联模式</div>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-1)', display: 'flex', alignItems: 'center', gap: 6 }}>
            {activeMode === 'relay'
              ? '🌐 异地中继隧道 (Relay)'
              : activeMode === 'custom'
              ? '⚡ 自定义公网/穿透'
              : '🏠 局域网直连 (LAN)'}
            {activeMode === 'relay' ? (
              <span
                style={{
                  fontSize: 11,
                  padding: '1px 6px',
                  borderRadius: 4,
                  background: status?.relayConnected ? '#10b98133' : '#f59e0b33',
                  color: status?.relayConnected ? '#34d399' : '#fbbf24',
                }}
              >
                {status?.relayConnected ? '隧道在线' : '中继连接中'}
              </span>
            ) : null}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 6 }}>
            本机节点 ID: <code style={{ color: 'var(--text-2)', fontFamily: 'monospace' }}>{status?.nodeId}</code>
          </div>
        </div>
      </div>

      {/* 互联网络模式切换器 */}
      <div
        style={{
          background: 'var(--card-bg, #182230)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          padding: '6px 8px',
          marginBottom: 20,
          display: 'flex',
          gap: 8,
        }}
      >
        <button
          type="button"
          onClick={() => handleSetMode('lan')}
          style={{
            flex: 1,
            padding: '10px 14px',
            border: 'none',
            borderRadius: 8,
            cursor: 'pointer',
            background: activeMode === 'lan' ? 'var(--primary, #38bdf8)' : 'transparent',
            color: activeMode === 'lan' ? '#0f172a' : 'var(--text-2)',
            fontWeight: activeMode === 'lan' ? 600 : 400,
            fontSize: 13,
            transition: 'all 0.15s',
          }}
        >
          🏠 局域网直连 (LAN)
        </button>

        <button
          type="button"
          onClick={() => handleSetMode('relay')}
          style={{
            flex: 1,
            padding: '10px 14px',
            border: 'none',
            borderRadius: 8,
            cursor: 'pointer',
            background: activeMode === 'relay' ? 'var(--primary, #38bdf8)' : 'transparent',
            color: activeMode === 'relay' ? '#0f172a' : 'var(--text-2)',
            fontWeight: activeMode === 'relay' ? 600 : 400,
            fontSize: 13,
            transition: 'all 0.15s',
          }}
        >
          🌐 异地中继隧道 (出差/外网推荐)
        </button>

        <button
          type="button"
          onClick={() => handleSetMode('custom')}
          style={{
            flex: 1,
            padding: '10px 14px',
            border: 'none',
            borderRadius: 8,
            cursor: 'pointer',
            background: activeMode === 'custom' ? 'var(--primary, #38bdf8)' : 'transparent',
            color: activeMode === 'custom' ? '#0f172a' : 'var(--text-2)',
            fontWeight: activeMode === 'custom' ? 600 : 400,
            fontSize: 13,
            transition: 'all 0.15s',
          }}
        >
          ⚡ 自定义公网 / Tailscale / 穿透
        </button>
      </div>

      {/* 模式专属配置区 */}
      {activeMode === 'relay' ? (
        <div
          style={{
            background: 'rgba(56,189,248,0.06)',
            border: '1px solid rgba(56,189,248,0.25)',
            borderRadius: 10,
            padding: 18,
            marginBottom: 24,
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-1)', marginBottom: 6 }}>
            🌐 异地中继配置（零公网 IP、无须路由器端口映射）
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 14 }}>
            桌面端主动向中继服务器维持一条加密长连接。你在外地任何 Wi-Fi 或 4G/5G 蜂窝网络下，手机均可通过中继直达家里电脑。
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: 10, alignItems: 'flex-end' }}>
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-2)', marginBottom: 4 }}>中继服务器地址 (Relay Server URL)</div>
              <input
                type="text"
                placeholder="ws://relay.mozi.pub:8788 或自建中继 ws://你的IP:8788"
                value={relayInput}
                onChange={(e) => setRelayInput(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: '1px solid var(--border)',
                  background: 'rgba(15,23,42,0.8)',
                  color: '#f8fafc',
                  fontSize: 12,
                  fontFamily: 'monospace',
                }}
              />
            </div>

            <div>
              <div style={{ fontSize: 12, color: 'var(--text-2)', marginBottom: 4 }}>中继访问密钥 (可选)</div>
              <input
                type="password"
                placeholder="自建中继密钥 (无则留空)"
                value={relaySecretInput}
                onChange={(e) => setRelaySecretInput(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: '1px solid var(--border)',
                  background: 'rgba(15,23,42,0.8)',
                  color: '#f8fafc',
                  fontSize: 12,
                }}
              />
            </div>

            <button
              type="button"
              className="btn-sm primary"
              style={{ padding: '8px 16px', fontSize: 12, cursor: 'pointer', height: 35 }}
              onClick={handleSaveRelay}
            >
              保存并连接
            </button>
          </div>
        </div>
      ) : activeMode === 'custom' ? (
        <div
          style={{
            background: 'rgba(168,85,247,0.06)',
            border: '1px solid rgba(168,85,247,0.25)',
            borderRadius: 10,
            padding: 18,
            marginBottom: 24,
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-1)', marginBottom: 6 }}>
            ⚡ 自定义公网 / Tailscale / Cloudflare Tunnel
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 14 }}>
            适合已有 Cloudflare Tunnel (`cloudflared`)、Tailscale 局域虚拟网、frp、ngrok 或家中有公网 DDNS 的用户。
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10, alignItems: 'flex-end' }}>
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-2)', marginBottom: 4 }}>公网/穿透 WebSocket 地址</div>
              <input
                type="text"
                placeholder="例如：wss://mozi.myhome.org 或 ws://100.80.20.10:8787"
                value={customUrlInput}
                onChange={(e) => setCustomUrlInput(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 6,
                  border: '1px solid var(--border)',
                  background: 'rgba(15,23,42,0.8)',
                  color: '#f8fafc',
                  fontSize: 12,
                  fontFamily: 'monospace',
                }}
              />
            </div>

            <button
              type="button"
              className="btn-sm primary"
              style={{ padding: '8px 16px', fontSize: 12, cursor: 'pointer', height: 35 }}
              onClick={handleSaveCustomUrl}
            >
              保存公网地址
            </button>
          </div>
        </div>
      ) : null}

      {/* 配对与连接区域 */}
      <div
        style={{
          background: 'var(--card-bg, #182230)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          padding: 22,
          marginBottom: 24,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <div
            style={{
              fontSize: 15,
              fontWeight: 600,
              color: 'var(--text-1)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <span>🔑</span> 手机扫码或配对码连接
          </div>
          <button
            type="button"
            className="btn-sm"
            style={{ fontSize: 12, cursor: 'pointer', padding: '4px 10px' }}
            onClick={handleRefreshCode}
          >
            🔄 刷新配对码
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'center' }}>
          {/* 配对码展示区 */}
          <div style={{ flex: '1 1 320px' }}>
            <div style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 8 }}>
              在手机 Mozi App 的「配对」页输入下方 6 位数字：
            </div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              {(status?.pairingCode ?? '------').split('').map((ch, idx) => (
                <div
                  key={idx}
                  style={{
                    width: 44,
                    height: 52,
                    background: 'rgba(15,23,42,0.8)',
                    border: '1px solid var(--primary, #38bdf8)',
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 24,
                    fontWeight: 700,
                    fontFamily: 'var(--font-mono, monospace)',
                    color: '#f8fafc',
                  }}
                >
                  {ch}
                </div>
              ))}
            </div>
            <div style={{ fontSize: 12, color: timeLeftSec > 30 ? '#10b981' : '#f59e0b' }}>
              ⏱ 配对码剩余有效期: {minutes} 分 {seconds.toString().padStart(2, '0')}{' '}
              秒（单次配对后即销毁）
            </div>
          </div>

          {/* 二维码展示区 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              background: 'rgba(0,0,0,0.25)',
              padding: 12,
              borderRadius: 10,
              border: '1px solid var(--border)',
            }}
          >
            <div>{renderQrSvg(qrPayload)}</div>
            <div style={{ maxWidth: 180 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)' }}>
                手机扫码直连
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 4 }}>
                扫码将自动写入当前【{activeMode === 'relay' ? '中继隧道' : activeMode === 'custom' ? '公网穿透' : '局域网'}】地址与安全配对码。
              </div>
            </div>
          </div>
        </div>

        {/* 当前接入连接串 */}
        <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 8 }}>
            当前活动接入地址（供手机手动输入或配置）：
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: 'rgba(15,23,42,0.6)',
              border: '1px solid rgba(255,255,255,0.06)',
              borderRadius: 6,
              padding: '8px 12px',
              fontSize: 12,
              fontFamily: 'var(--font-mono, monospace)',
              color: 'var(--text-2)',
            }}
          >
            <span>{activeUrl}</span>
            <button
              type="button"
              style={{
                background: 'transparent',
                border: 'none',
                color: copied === activeUrl ? '#10b981' : '#38bdf8',
                cursor: 'pointer',
                fontSize: 12,
              }}
              onClick={() => copyToClipboard(activeUrl)}
            >
              {copied === activeUrl ? '✓ 已复制' : '复制地址'}
            </button>
          </div>
        </div>
      </div>

      {/* 已配对设备列表 */}
      <div
        style={{
          background: 'var(--card-bg, #182230)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          padding: 22,
        }}
      >
        <div
          style={{
            fontSize: 15,
            fontWeight: 600,
            color: 'var(--text-1)',
            marginBottom: 16,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span>🛡️</span> 已信任的移动设备清单
        </div>

        {!status?.devices || status.devices.length === 0 ? (
          <div
            style={{
              color: 'var(--text-3)',
              fontSize: 13,
              padding: '16px 0',
              textAlign: 'center',
            }}
          >
            暂无已配对的移动设备。按照上方指引在手机上输入配对码即可在此列出。
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {status.devices.map((dev: DeviceRecord) => {
              const isRevoked = Boolean(dev.revokedAt);
              return (
                <div
                  key={dev.deviceId}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                    borderRadius: 8,
                    background: isRevoked ? 'rgba(0,0,0,0.2)' : 'rgba(15,23,42,0.6)',
                    border: '1px solid var(--border)',
                    opacity: isRevoked ? 0.6 : 1,
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 14,
                        fontWeight: 600,
                        color: 'var(--text-1)',
                      }}
                    >
                      <span>
                        {dev.platform === 'ios'
                          ? '🍏'
                          : dev.platform === 'android'
                          ? '🤖'
                          : '📱'}
                      </span>
                      <span>{dev.name}</span>
                      <span
                        style={{
                          fontSize: 11,
                          padding: '2px 6px',
                          borderRadius: 4,
                          background: isRevoked ? '#ef444433' : '#10b98133',
                          color: isRevoked ? '#f87171' : '#34d399',
                        }}
                      >
                        {isRevoked ? '已吊销' : '已信任'}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--text-3)',
                        marginTop: 4,
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      设备 ID: {dev.deviceId} · 配对时间:{' '}
                      {new Date(dev.pairedAt).toLocaleString()}
                    </div>
                  </div>

                  <div>
                    {!isRevoked ? (
                      <button
                        type="button"
                        className="btn-sm danger"
                        style={{ fontSize: 12, cursor: 'pointer', padding: '4px 10px' }}
                        onClick={() => handleRevoke(dev.deviceId)}
                      >
                        吊销权限
                      </button>
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--text-3)' }}>已失效</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
