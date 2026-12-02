/**
 * 语音伴随后端服务（OpenAI 兼容 STT /audio/transcriptions + TTS /audio/speech）。
 * 严禁在缺少凭据时静默返回成功：未配置 API 凭据时明确告知前端引导配置。
 */
export interface VoiceBackendConfig {
  baseUrl?: string;
  apiKey?: string;
  sttModel?: string;
  ttsModel?: string;
  defaultVoice?: string;
}

export interface VoiceServiceOptions {
  resolveConfig: () => VoiceBackendConfig;
  fetchImpl?: typeof fetch;
}

export class VoiceCompanionService {
  private active = false;
  private readonly fetchFn: typeof fetch;

  constructor(private readonly opts: VoiceServiceOptions) {
    this.fetchFn = opts.fetchImpl ?? globalThis.fetch;
  }

  public get isActive(): boolean {
    return this.active;
  }

  private getEffectiveConfig(): VoiceBackendConfig {
    const cfg = this.opts.resolveConfig();
    return {
      baseUrl: cfg.baseUrl || process.env.MOZI_VOICE_BASE_URL || process.env.MOZI_BASE_URL,
      apiKey: cfg.apiKey || process.env.MOZI_VOICE_API_KEY || process.env.MOZI_API_KEY,
      sttModel: cfg.sttModel || process.env.MOZI_STT_MODEL || 'whisper-1',
      ttsModel: cfg.ttsModel || process.env.MOZI_TTS_MODEL || 'tts-1',
      defaultVoice: cfg.defaultVoice || 'alloy',
    };
  }

  public start(): { ok: boolean; configured: boolean; provider?: string; error?: string } {
    const cfg = this.getEffectiveConfig();
    this.active = true;
    const configured = Boolean(cfg.baseUrl && cfg.apiKey);
    return {
      ok: true,
      configured,
      ...(cfg.baseUrl ? { provider: cfg.baseUrl } : {}),
      ...(!configured
        ? {
            error:
              '未检测到语音 API 凭据（请在设置中配置 OpenAI 兼容 Provider 或设置 MOZI_VOICE_BASE_URL / MOZI_VOICE_API_KEY），当前仅支持浏览器本地听写。',
          }
        : {}),
    };
  }

  public stop(): { ok: boolean } {
    this.active = false;
    return { ok: true };
  }

  public async transcribe(req: {
    audioBase64: string;
    mimeType?: string;
    language?: string;
  }): Promise<{ ok: boolean; text?: string; error?: string }> {
    const cfg = this.getEffectiveConfig();
    if (!cfg.baseUrl || !cfg.apiKey) {
      return {
        ok: false,
        error: '缺少语音识别凭据（需配置 OpenAI 兼容 API Base URL 与 API Key）',
      };
    }
    if (!req.audioBase64) {
      return { ok: false, error: '音频数据为空' };
    }
    try {
      const endpoint = `${cfg.baseUrl.replace(/\/+$/, '')}/audio/transcriptions`;
      const buffer = Buffer.from(req.audioBase64, 'base64');
      const mime = req.mimeType || 'audio/webm';
      const ext = mime.includes('wav') ? 'wav' : mime.includes('mp3') ? 'mp3' : 'webm';

      const form = new FormData();
      form.append('file', new Blob([buffer], { type: mime }), `voice.${ext}`);
      form.append('model', cfg.sttModel || 'whisper-1');
      if (req.language) form.append('language', req.language);

      const res = await this.fetchFn(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        body: form,
      });
      if (!res.ok) {
        const msg = await res.text();
        return { ok: false, error: `STT HTTP ${res.status}: ${msg.slice(0, 200)}` };
      }
      const data = (await res.json()) as { text?: string };
      return { ok: true, text: (data.text ?? '').trim() };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  public async synthesize(req: {
    text: string;
    voice?: string;
  }): Promise<{ ok: boolean; audioBase64?: string; mimeType?: string; error?: string }> {
    const cfg = this.getEffectiveConfig();
    if (!cfg.baseUrl || !cfg.apiKey) {
      return {
        ok: false,
        error: '缺少语音合成凭据（需配置 OpenAI 兼容 API Base URL 与 API Key）',
      };
    }
    if (!req.text.trim()) {
      return { ok: false, error: '合成文本为空' };
    }
    try {
      const endpoint = `${cfg.baseUrl.replace(/\/+$/, '')}/audio/speech`;
      const res = await this.fetchFn(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: cfg.ttsModel || 'tts-1',
          voice: req.voice || cfg.defaultVoice || 'alloy',
          input: req.text,
        }),
      });
      if (!res.ok) {
        const msg = await res.text();
        return { ok: false, error: `TTS HTTP ${res.status}: ${msg.slice(0, 200)}` };
      }
      const arr = await res.arrayBuffer();
      return {
        ok: true,
        audioBase64: Buffer.from(arr).toString('base64'),
        mimeType: res.headers.get('content-type') || 'audio/mpeg',
      };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
}
