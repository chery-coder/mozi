/**
 * WSS 传输适配器 + MobileRemoteClient 实现（M4.75 / M14 §14.8）。
 *
 * 传输层：Node 全局 WebSocket（Expo web/RN 18+ 均内置）。
 * 语义：与 @mozi/protocol RemoteFrame/RemotePush 同构——
 *   connect: wss://node → pair → auth → (服务端 push 事件经 onPush 订阅)
 *   invoke:  request/response 按 id 配对；requestId 幂等由服务端去重。
 *   attach:  断线重连时发送 lastEventId，服务端重放历史。
 */
import type { RemoteFrame, RemotePush } from '@mozi/protocol';
import type { ClientConnState, RemoteClient } from './client';

export class WssTransport {
  private ws: WebSocket | null = null;
  private pushHandlers = new Set<(frame: RemotePush) => void>();
  private stateHandlers = new Set<(s: ClientConnState) => void>();
  private state: ClientConnState = 'disconnected';

  constructor(private readonly url: string) {}

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.setState('connecting');
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          this.ws?.close();
        } catch {}
        this.setState('disconnected');
        reject(new Error(`连接超时 (10s): ${this.url}`));
      }, 10_000);
      try {
        this.ws = new WebSocket(this.url);
      } catch (e) {
        clearTimeout(timer);
        this.setState('disconnected');
        reject(e instanceof Error ? e : new Error(String(e)));
        return;
      }
      this.ws.onopen = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.setState('connected');
        resolve();
      };
      this.ws.onerror = (e) => {
        const detail = (e as { message?: string } | null)?.message;
        if (!settled && this.state === 'connecting') {
          settled = true;
          clearTimeout(timer);
          this.setState('disconnected');
          reject(new Error(detail ? `WebSocket 连接失败: ${detail}` : 'WebSocket 连接失败'));
        }
      };
      this.ws.onclose = (ev) => {
        const wasConnecting = !settled && this.state === 'connecting';
        this.setState('disconnected');
        if (wasConnecting) {
          settled = true;
          clearTimeout(timer);
          const reason = (ev as { reason?: string } | null)?.reason;
          const code = (ev as { code?: number } | null)?.code;
          reject(new Error(`WebSocket 已关闭${code ? ` (code ${code})` : ''}${reason ? `: ${reason}` : ''}`));
        }
      };
      this.ws.onmessage = (ev) => {
        try {
          const frame = JSON.parse(String(ev.data)) as RemotePush;
          for (const cb of this.pushHandlers) cb(frame);
        } catch {
          /* 非 JSON 帧：忽略 */
        }
      };
    });
  }

  send(frame: RemoteFrame): void {
    if (this.ws?.readyState !== WebSocket.OPEN) throw new Error('WSS not connected');
    this.ws.send(JSON.stringify(frame));
  }

  onPush(cb: (frame: RemotePush) => void): () => void {
    this.pushHandlers.add(cb);
    return () => this.pushHandlers.delete(cb);
  }

  onState(cb: (s: ClientConnState) => void): () => void {
    this.stateHandlers.add(cb);
    cb(this.state);
    return () => this.stateHandlers.delete(cb);
  }

  private setState(s: ClientConnState): void {
    this.state = s;
    for (const cb of this.stateHandlers) cb(s);
  }

  close(): void {
    this.ws?.close();
    this.ws = null;
    this.setState('disconnected');
  }
}

/** 等待下一个满足谓词的推送帧（带超时）。 */
export function waitForPush<T extends RemotePush>(
  transport: WssTransport,
  pred: (f: RemotePush) => boolean,
  timeoutMs = 15_000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off();
      reject(new Error(`push timeout (${timeoutMs}ms)`));
    }, timeoutMs);
    const off = transport.onPush((f) => {
      if (pred(f)) {
        clearTimeout(timer);
        off();
        resolve(f as T);
      }
    });
  });
}

/** MobileRemoteClient：配对 → 认证 → invoke / attach 全链路（§14.8 RemoteClient 契约实现）。 */
export class MobileRemoteClient implements RemoteClient {
  private connState: ClientConnState = 'disconnected';
  private deviceId: string | null = null;
  private token: string | null = null;
  private permissions: unknown = null;
  private invokeSeq = 0;
  private pushCb: ((frame: RemotePush) => void) | null = null;

  constructor(
    private readonly transport: WssTransport,
    private readonly deviceInfo: { deviceName: string; platform: string; pubKey: string },
  ) {
    transport.onPush((f) => this.pushCb?.(f));
    transport.onState((s) => {
      this.connState = s;
    });
  }

  state(): ClientConnState {
    return this.connState;
  }

  currentDevice(): { deviceId: string; token: string } | null {
    return this.deviceId && this.token ? { deviceId: this.deviceId, token: this.token } : null;
  }

  currentPermissions(): unknown {
    return this.permissions;
  }

  async connect(opts: { pairingCode: string }): Promise<void> {
    await this.transport.connect();
    this.transport.send({
      t: 'pair',
      code: opts.pairingCode,
      deviceName: this.deviceInfo.deviceName,
      platform: this.deviceInfo.platform,
      pubKey: this.deviceInfo.pubKey,
    });
    const pair = await waitForPush<Extract<RemotePush, { t: 'pair-ok' | 'pair-fail' }>>(
      this.transport,
      (f) => f.t === 'pair-ok' || f.t === 'pair-fail',
    );
    if (pair.t !== 'pair-ok') throw new Error(`配对失败: ${pair.error}`);
    this.deviceId = pair.deviceId;
    this.token = pair.token;
    this.permissions = pair.permissions;
  }

  async auth(deviceId: string, token: string): Promise<void> {
    this.transport.send({ t: 'auth', deviceId, tokenHash: await sha256Hex(token) });
    const res = await waitForPush<Extract<RemotePush, { t: 'auth-ok' | 'auth-fail' }>>(
      this.transport,
      (f) => f.t === 'auth-ok' || f.t === 'auth-fail',
    );
    if (res.t !== 'auth-ok') throw new Error(`认证失败: ${res.error}`);
    this.permissions = res.permissions ?? this.permissions;
  }

  async invoke<T = unknown>(channel: string, params: unknown, requestId?: string): Promise<T> {
    const id = `inv-${++this.invokeSeq}`;
    this.transport.send({ t: 'invoke', id, channel, params, ...(requestId ? { requestId } : {}) });
    const res = await waitForPush<Extract<RemotePush, { t: 'res' }>>(
      this.transport,
      (f) => f.t === 'res' && f.id === id,
    );
    if ('error' in res && res.error) throw new Error(`${res.error.code}: ${res.error.message}`);
    return res.ok as T;
  }

  onPush(cb: (frame: RemotePush) => void): () => void {
    this.pushCb = cb;
    return () => {
      this.pushCb = null;
    };
  }

  async attach(sessionId: string, lastEventId?: number): Promise<void> {
    this.transport.send({
      t: 'attach',
      sessionId,
      ...(lastEventId != null ? { lastEventId } : {}),
    });
  }

  close(): void {
    this.transport.close();
  }
}

function encodeUtf8(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code < 0x80) {
      out.push(code);
    } else if (code < 0x800) {
      out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(++i);
      code = 0x10000 + (((code & 0x3ff) << 10) | (next & 0x3ff));
      out.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    } else {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(out);
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** 纯 JS SHA-256（兼容 React Native Hermes 等无 WebCrypto crypto.subtle 的环境）。 */
export function pureSha256Hex(s: string): string {
  const bytes = encodeUtf8(s);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const w15 = w[i - 15]!;
      const w2 = w[i - 2]!;
      const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3);
      const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }
    let a = h[0]!;
    let b = h[1]!;
    let c = h[2]!;
    let d = h[3]!;
    let e = h[4]!;
    let f = h[5]!;
    let g = h[6]!;
    let hh = h[7]!;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0]! + a) >>> 0;
    h[1] = (h[1]! + b) >>> 0;
    h[2] = (h[2]! + c) >>> 0;
    h[3] = (h[3]! + d) >>> 0;
    h[4] = (h[4]! + e) >>> 0;
    h[5] = (h[5]! + f) >>> 0;
    h[6] = (h[6]! + g) >>> 0;
    h[7] = (h[7]! + hh) >>> 0;
  }

  return Array.from(h, (x) => x.toString(16).padStart(8, '0')).join('');
}

async function sha256Hex(s: string): Promise<string> {
  if (typeof globalThis.crypto?.subtle?.digest === 'function') {
    try {
      const buf = encodeUtf8(s);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', buf as BufferSource);
      return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      /* 回退纯 JS 实现 */
    }
  }
  return pureSha256Hex(s);
}
