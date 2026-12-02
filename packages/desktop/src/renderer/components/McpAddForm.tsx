import type { McpAddRequest } from '@mozi/protocol';
import * as React from 'react';
import { useApp } from '../i18n.js';
import { Select } from './Select.js';

export interface McpAddFormProps {
  onSubmit: (req: McpAddRequest) => Promise<{ ok: boolean; error?: string }>;
  onCancel?: () => void;
}

const TRANSPORT_OPTIONS = [
  { value: 'stdio', label: 'stdio' },
  { value: 'http', label: 'http' },
  { value: 'sse', label: 'sse' },
];

export function McpAddForm(props: McpAddFormProps): React.ReactElement {
  const { t } = useApp();
  const [id, setId] = React.useState('');
  const [transport, setTransport] = React.useState<McpAddRequest['transport']>('stdio');
  const [command, setCommand] = React.useState('');
  const [args, setArgs] = React.useState('');
  const [url, setUrl] = React.useState('');
  const [headersText, setHeadersText] = React.useState('');
  const [timeoutText, setTimeoutText] = React.useState('');
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const submit = async (): Promise<void> => {
    setError('');
    const trimmedId = id.trim();
    if (!trimmedId) {
      setError(t('mcp.form.err.id'));
      return;
    }
    if (transport === 'stdio' && !command.trim()) {
      setError(t('mcp.form.err.command'));
      return;
    }
    if (transport !== 'stdio' && !url.trim()) {
      setError(`${transport} ${t('mcp.form.err.url')}`);
      return;
    }

    const req: McpAddRequest = { id: trimmedId, transport };
    if (transport === 'stdio') {
      req.command = command.trim();
      const argv = args.trim() ? args.trim().split(/\s+/) : [];
      if (argv.length > 0) req.args = argv;
    } else {
      req.url = url.trim();
      if (headersText.trim()) {
        try {
          const headers = JSON.parse(headersText) as Record<string, string>;
          if (typeof headers !== 'object' || headers === null || Array.isArray(headers)) {
            setError('Headers 须为 JSON 对象');
            return;
          }
          req.headers = headers;
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
          return;
        }
      }
    }
    if (timeoutText.trim()) {
      const ms = Number(timeoutText.trim());
      if (!Number.isFinite(ms) || ms <= 0) {
        setError('超时须为正整数');
        return;
      }
      req.timeoutMs = Math.floor(ms);
    }

    setBusy(true);
    try {
      const res = await props.onSubmit(req);
      if (res.ok) {
        setId('');
        setCommand('');
        setArgs('');
        setUrl('');
        setHeadersText('');
        setTimeoutText('');
        props.onCancel?.();
      } else {
        setError(res.error ?? t('mcp.form.err.generic'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="form-stack">
      <div className="input-row-group">
        <input
          className="input-field"
          placeholder={t('mcp.form.id.placeholder')}
          value={id}
          onChange={(e) => setId(e.target.value)}
        />
        <Select
          minWidth={120}
          value={transport}
          options={TRANSPORT_OPTIONS}
          onChange={(v) => setTransport(v as McpAddRequest['transport'])}
        />
      </div>

      {transport === 'stdio' ? (
        <div className="input-row-group">
          <input
            className="input-field"
            placeholder={t('mcp.form.command.placeholder')}
            value={command}
            onChange={(e) => setCommand(e.target.value)}
          />
          <input
            className="input-field"
            placeholder={t('mcp.form.args.placeholder')}
            value={args}
            onChange={(e) => setArgs(e.target.value)}
          />
        </div>
      ) : (
        <>
          <input
            className="input-field"
            placeholder={t('mcp.form.url.placeholder')}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <textarea
            className="input-field"
            rows={3}
            style={{ fontFamily: 'var(--font-mono)' }}
            spellCheck={false}
            placeholder='{"Authorization": "Bearer ..."}'
            value={headersText}
            onChange={(e) => setHeadersText(e.target.value)}
          />
        </>
      )}

      <input
        className="input-field"
        style={{ maxWidth: 240 }}
        type="number"
        placeholder="超时 (ms)"
        value={timeoutText}
        onChange={(e) => setTimeoutText(e.target.value)}
      />

      {error ? <div className="form-error">{error}</div> : null}

      <div className="form-actions">
        {props.onCancel ? (
          <button type="button" className="btn-sm" onClick={props.onCancel}>
            {t('mcp.form.cancel')}
          </button>
        ) : null}
        <button
          type="button"
          className="btn-primary"
          disabled={busy}
          onClick={() => void submit()}
        >
          {busy ? t('mcp.form.submitting') : t('mcp.form.submit')}
        </button>
      </div>
    </div>
  );
}
