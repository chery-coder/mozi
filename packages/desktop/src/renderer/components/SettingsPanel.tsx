import type {
  ApiFormat,
  McpAddRequest,
  McpServerInfo,
  ProviderModelsRequest,
  ProviderModelsResponse,
  ProviderSummary,
} from '@mozi/protocol';
import type { PolicyMode, PolicyRule } from '@mozi/shared';
import * as React from 'react';
import { AppIcon } from './AppIcon.js';
import { McpAddForm } from './McpAddForm.js';
import { Select, type SelectOption } from './Select.js';

export type CloseBehavior = 'quit' | 'tray';

export type ModelSelectionSetter = (
  updater: (prev: Record<string, boolean>) => Record<string, boolean>,
) => void;

export interface AddProviderRequest {
  id: string;
  model: string;
  models?: string[];
  baseUrl?: string;
  apiKeyEnv?: string;
  apiKey?: string;
  apiFormat?: ApiFormat;
  modelMap?: Record<string, string>;
}

export interface UpdateProviderRequest {
  id: string;
  model?: string;
  models?: string[];
  baseUrl?: string;
  apiKeyEnv?: string;
  apiKey?: string;
  apiFormat?: ApiFormat;
  modelMap?: Record<string, string>;
}

export interface SettingsPanelProps {
  providers: ProviderSummary[];
  policyMode: PolicyMode;
  policyRules: PolicyRule[];
  mcpServers: McpServerInfo[];
  sandboxLevel: 0 | 1 | 2 | 3;
  costLimits: { perSessionUsd?: number; perDayUsd?: number };
  closeBehavior: CloseBehavior;
  onSetCloseBehavior: (behavior: CloseBehavior) => void;
  onSetProviderKey: (providerId: string, secret: string) => void;
  onTestProvider: (
    providerId: string,
  ) => Promise<{ ok: boolean; latencyMs?: number; error?: string }>;
  onAddProvider: (req: AddProviderRequest) => Promise<{ ok: boolean; error?: string }>;
  onRemoveProvider: (providerId: string) => void;
  onUpdateProvider: (req: UpdateProviderRequest) => Promise<{ ok: boolean; error?: string }>;
  onSetPolicyMode: (mode: PolicyMode) => void;
  onSetPolicyRules: (rules: PolicyRule[]) => void;
  onSetSandboxLevel: (level: 0 | 1 | 2 | 3) => void;
  onSetCostLimits: (limits: { perSessionUsd?: number; perDayUsd?: number }) => void;
  onFetchModels: (req: ProviderModelsRequest) => Promise<ProviderModelsResponse>;
  onMcpAdd: (req: McpAddRequest) => Promise<{ ok: boolean; error?: string }>;
  onMcpRemove: (id: string) => void;
  onMcpRestart: (id: string) => void;
  onMcpGetConfig: () => Promise<{ ok: boolean; servers?: McpAddRequest[]; error?: string }>;
  onMcpSetConfig: (servers: McpAddRequest[]) => Promise<{
    ok: boolean;
    errors?: Array<{ index: number; error: string }>;
    error?: string;
  }>;
}

const SANDBOX_OPTIONS: SelectOption[] = [
  { value: '0', label: 'L0 直执行' },
  { value: '1', label: 'L1 进程组超时强杀' },
  { value: '2', label: 'L2 平台隔离' },
  { value: '3', label: 'L3 Docker 隔离' },
];

const CLOSE_OPTIONS: SelectOption[] = [
  { value: 'quit', label: '直接退出' },
  { value: 'tray', label: '最小化到系统托盘' },
];

const POLICY_OPTIONS: SelectOption[] = [
  { value: 'readonly', label: 'readonly' },
  { value: 'auto', label: 'auto' },
  { value: 'full-auto', label: 'full-auto' },
];

const API_FORMAT_OPTIONS: Array<{ value: ApiFormat; label: string; placeholder: string }> = [
  { value: 'openai', label: 'OpenAI Chat Completions', placeholder: 'https://api.openai.com/v1' },
  { value: 'openai-responses', label: 'OpenAI Responses API', placeholder: 'https://api.openai.com' },
  { value: 'anthropic', label: 'Anthropic Messages', placeholder: 'https://api.anthropic.com' },
  { value: 'gemini', label: 'Gemini generateContent', placeholder: 'https://generativelanguage.googleapis.com' },
];

const apiFormatSelectOptions: SelectOption[] = API_FORMAT_OPTIONS.map((f) => ({
  value: f.value,
  label: f.label,
}));

function ModelCheckList(props: {
  models: string[];
  selected: Record<string, boolean>;
  onToggle: (m: string, checked: boolean) => void;
}): React.ReactElement | null {
  if (props.models.length === 0) return null;
  return (
    <div className="model-checklist">
      {props.models.map((m) => (
        <label key={m} className="checkbox-label">
          <input
            type="checkbox"
            checked={Boolean(props.selected[m])}
            onChange={(e) => props.onToggle(m, e.target.checked)}
          />
          <span style={{ fontFamily: 'var(--font-mono)' }}>{m}</span>
        </label>
      ))}
    </div>
  );
}

export function SettingsPanel(props: SettingsPanelProps): React.ReactElement {
  const [jsonView, setJsonView] = React.useState(false);
  const [rulesJson, setRulesJson] = React.useState(JSON.stringify(props.policyRules, null, 2));
  const [testResult, setTestResult] = React.useState<Record<string, string>>({});
  const [keyDraft, setKeyDraft] = React.useState<Record<string, string>>({});

  const [showMcpForm, setShowMcpForm] = React.useState(false);
  const [showMcpJson, setShowMcpJson] = React.useState(false);
  const [mcpJsonText, setMcpJsonText] = React.useState('');
  const [mcpJsonError, setMcpJsonError] = React.useState('');
  const [mcpJsonSaving, setMcpJsonSaving] = React.useState(false);

  const loadMcpJson = async (): Promise<void> => {
    setMcpJsonError('');
    const r = await props.onMcpGetConfig();
    if (!r.ok || !r.servers) {
      setMcpJsonError(r.error ?? '读取失败');
      return;
    }
    setMcpJsonText(JSON.stringify(r.servers, null, 2));
  };

  const openMcpJson = async (): Promise<void> => {
    const next = !showMcpJson;
    setShowMcpJson(next);
    if (next) await loadMcpJson();
  };

  const saveMcpJson = async (): Promise<void> => {
    setMcpJsonError('');
    let parsed: unknown;
    try {
      parsed = JSON.parse(mcpJsonText);
    } catch (e) {
      setMcpJsonError(e instanceof Error ? e.message : String(e));
      return;
    }
    if (!Array.isArray(parsed)) {
      setMcpJsonError('配置须为数组');
      return;
    }
    setMcpJsonSaving(true);
    try {
      const r = await props.onMcpSetConfig(parsed as McpAddRequest[]);
      if (r.ok) {
        setShowMcpJson(false);
      } else if (r.errors && r.errors.length > 0) {
        setMcpJsonError(r.errors.map((e) => `#${e.index + 1}: ${e.error}`).join('; '));
      } else {
        setMcpJsonError(r.error ?? '保存失败');
      }
    } finally {
      setMcpJsonSaving(false);
    }
  };

  const [showAddForm, setShowAddForm] = React.useState(false);
  const [newId, setNewId] = React.useState('');
  const [newBaseUrl, setNewBaseUrl] = React.useState('');
  const [newApiKey, setNewApiKey] = React.useState('');
  const [newApiFormat, setNewApiFormat] = React.useState<ApiFormat>('openai');
  const addIdRef = React.useRef<HTMLInputElement | null>(null);
  React.useEffect(() => {
    if (!showAddForm) return undefined;
    const timer = setTimeout(() => addIdRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [showAddForm]);

  const [addError, setAddError] = React.useState('');
  const [newSelectedModels, setNewSelectedModels] = React.useState<Record<string, boolean>>({});
  const [newCustomModel, setNewCustomModel] = React.useState('');

  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editBaseUrl, setEditBaseUrl] = React.useState('');
  const [editApiKey, setEditApiKey] = React.useState('');
  const [editApiFormat, setEditApiFormat] = React.useState<ApiFormat>('openai');
  const [editError, setEditError] = React.useState('');
  const [editSelectedModels, setEditSelectedModels] = React.useState<Record<string, boolean>>({});
  const [editCustomModel, setEditCustomModel] = React.useState('');

  const [modelsByKey, setModelsByKey] = React.useState<Record<string, string[]>>({});
  const [modelsLoading, setModelsLoading] = React.useState<Record<string, boolean>>({});
  const [modelsError, setModelsError] = React.useState<Record<string, string>>({});

  const fetchModels = async (key: string, req: ProviderModelsRequest): Promise<void> => {
    setModelsLoading((p) => ({ ...p, [key]: true }));
    setModelsError((p) => ({ ...p, [key]: '' }));
    const r = await props.onFetchModels(req);
    setModelsLoading((p) => ({ ...p, [key]: false }));
    if (r.ok) {
      setModelsByKey((p) => ({ ...p, [key]: r.models ?? [] }));
    } else {
      setModelsError((p) => ({ ...p, [key]: r.error ?? '获取模型失败' }));
    }
  };

  const selectedModelsOf = (key: string, selected: Record<string, boolean>): string[] => {
    const available = modelsByKey[key] ?? [];
    const fromList = available.filter((m) => selected[m]);
    const extras = Object.keys(selected).filter((m) => !available.includes(m) && selected[m]);
    return [...fromList, ...extras];
  };

  const toggleModel = (setter: ModelSelectionSetter, m: string, checked: boolean): void => {
    setter((p) => {
      const next = { ...p, [m]: checked };
      if (!checked) delete next[m];
      return next;
    });
  };

  const addCustomModel = (
    setter: ModelSelectionSetter,
    custom: string,
    resetCustom: () => void,
  ): void => {
    const m = custom.trim();
    if (!m) return;
    setter((p) => ({ ...p, [m]: true }));
    resetCustom();
  };

  const resetAddForm = (): void => {
    setNewId('');
    setNewBaseUrl('');
    setNewApiKey('');
    setNewApiFormat('openai');
    setNewSelectedModels({});
    setNewCustomModel('');
    setAddError('');
  };

  const handleAddProvider = async (): Promise<void> => {
    setAddError('');
    if (!newId.trim()) {
      setAddError('Provider ID 不能为空');
      return;
    }
    const models = selectedModelsOf('__new__', newSelectedModels);
    if (models.length === 0 && !newBaseUrl.trim()) {
      setAddError('请选择模型或填写 Base URL');
      return;
    }
    let result: { ok: boolean; error?: string };
    try {
      result = await props.onAddProvider({
        id: newId.trim(),
        model: models[0] ?? '',
        models,
        baseUrl: newBaseUrl.trim() || undefined,
        apiKey: newApiKey.trim() || undefined,
        apiFormat: newApiFormat,
      });
    } catch (err) {
      result = { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
    if (result.ok) {
      resetAddForm();
      setShowAddForm(false);
    } else {
      setAddError(result.error ?? '添加失败');
      addIdRef.current?.focus();
    }
  };

  const startEdit = (p: ProviderSummary): void => {
    setEditingId(p.id);
    setEditBaseUrl(p.baseUrl ?? '');
    setEditApiKey('');
    setEditError('');
    setEditApiFormat(p.apiFormat ?? 'openai');
    setEditCustomModel('');
    const configured = p.models ?? [];
    const selected: Record<string, boolean> = {};
    for (const m of configured) selected[m] = true;
    setEditSelectedModels(selected);
    setModelsByKey((prev) => ({ ...prev, [p.id]: configured }));
  };

  const handleUpdateProvider = async (id: string): Promise<void> => {
    setEditError('');
    const models = selectedModelsOf(id, editSelectedModels);
    const baseUrl = editBaseUrl.trim() || undefined;
    if (models.length === 0 && !baseUrl) {
      setEditError('请选择模型或填写 Base URL');
      return;
    }
    let result: { ok: boolean; error?: string };
    try {
      result = await props.onUpdateProvider({
        id,
        model: models[0] ?? '',
        models,
        baseUrl,
        apiKey: editApiKey.trim() || undefined,
        apiFormat: editApiFormat,
      });
    } catch (err) {
      result = { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
    if (result.ok) setEditingId(null);
    else setEditError(result.error ?? '更新失败');
  };

  type SettingsCategory = 'all' | 'general' | 'providers' | 'security' | 'mcp' | 'cost';
  const [category, setCategory] = React.useState<SettingsCategory>('all');

  const categories: Array<{ key: SettingsCategory; label: string }> = [
    { key: 'all', label: '全部' },
    { key: 'general', label: '基础' },
    { key: 'providers', label: '模型' },
    { key: 'security', label: '策略与沙箱' },
    { key: 'mcp', label: 'MCP' },
    { key: 'cost', label: '费用' },
  ];

  return (
    <div className="page-scroll">
      <div className="page-inner">
        <div className="page-head">
          <h1 className="page-title">设置</h1>
          <div className="segmented-group">
            {categories.map((cat) => (
              <button
                key={cat.key}
                type="button"
                className={`segmented-btn${category === cat.key ? ' active' : ''}`}
                onClick={() => setCategory(cat.key)}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {category === 'all' || category === 'general' ? (
          <section className="section-block">
            <div className="section-head">
              <h2 className="section-title">
                <AppIcon name="settings" />
                <span>基础</span>
              </h2>
            </div>
            <div className="flat-row">
              <span className="flat-row-title">关闭主窗口</span>
              <Select
                minWidth={240}
                value={props.closeBehavior}
                options={CLOSE_OPTIONS}
                onChange={(v) => props.onSetCloseBehavior(v as CloseBehavior)}
              />
            </div>
          </section>
        ) : null}

        {category === 'all' || category === 'providers' ? (
          <section className="section-block">
            <div className="section-head">
              <h2 className="section-title">
                <AppIcon name="cpu" />
                <span>模型 / Provider</span>
              </h2>
              <button
                type="button"
                className="btn-primary"
                onClick={() => setShowAddForm(!showAddForm)}
              >
                <AppIcon name={showAddForm ? 'x' : 'plus'} />
                <span>{showAddForm ? '取消' : '添加 Provider'}</span>
              </button>
            </div>

            {showAddForm ? (
              <div className="form-stack">
                <input
                  className="input-field"
                  placeholder="Provider ID"
                  value={newId}
                  ref={addIdRef}
                  onChange={(e) => setNewId(e.target.value)}
                />
                <Select
                  style={{ width: '100%' }}
                  value={newApiFormat}
                  options={apiFormatSelectOptions}
                  onChange={(v) => setNewApiFormat(v as ApiFormat)}
                />
                <input
                  className="input-field"
                  placeholder={API_FORMAT_OPTIONS.find((f) => f.value === newApiFormat)?.placeholder}
                  value={newBaseUrl}
                  onChange={(e) => setNewBaseUrl(e.target.value)}
                />
                <div className="input-row-group">
                  <input
                    type="password"
                    className="input-field"
                    placeholder="API Key"
                    value={newApiKey}
                    onChange={(e) => setNewApiKey(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-sm"
                    disabled={!newId.trim() || !newBaseUrl.trim() || Boolean(modelsLoading.__new__)}
                    onClick={() =>
                      void fetchModels('__new__', {
                        providerId: newId.trim(),
                        baseUrl: newBaseUrl.trim(),
                        apiKey: newApiKey.trim() || undefined,
                        apiFormat: newApiFormat,
                      })
                    }
                  >
                    {modelsLoading.__new__ ? '获取中' : '获取模型'}
                  </button>
                </div>
                {modelsError.__new__ ? <div className="form-error">{modelsError.__new__}</div> : null}

                <ModelCheckList
                  models={modelsByKey.__new__ ?? []}
                  selected={newSelectedModels}
                  onToggle={(m, checked) => toggleModel(setNewSelectedModels, m, checked)}
                />

                <div className="input-row-group">
                  <input
                    className="input-field"
                    placeholder="手动添加模型"
                    value={newCustomModel}
                    onChange={(e) => setNewCustomModel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomModel(setNewSelectedModels, newCustomModel, () =>
                          setNewCustomModel(''),
                        );
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn-sm"
                    onClick={() =>
                      addCustomModel(setNewSelectedModels, newCustomModel, () =>
                        setNewCustomModel(''),
                      )
                    }
                  >
                    添加
                  </button>
                </div>

                {Object.keys(newSelectedModels).length > 0 ? (
                  <div className="model-chip-list">
                    {Object.keys(newSelectedModels).map((m) => (
                      <span key={m} className="model-chip">
                        <span>{m}</span>
                        <button
                          type="button"
                          aria-label={`移除 ${m}`}
                          onClick={() => toggleModel(setNewSelectedModels, m, false)}
                        >
                          <AppIcon name="x" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : null}

                {addError ? <div className="form-error">{addError}</div> : null}
                <div className="form-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void handleAddProvider()}
                  >
                    保存
                  </button>
                </div>
              </div>
            ) : null}

            <div className="flat-list">
              {props.providers.map((p) =>
                editingId === p.id ? (
                  <div key={p.id} className="form-stack">
                    <div className="section-head">
                      <span className="flat-row-title">{p.id}</span>
                      <button type="button" className="btn-sm" onClick={() => setEditingId(null)}>
                        取消
                      </button>
                    </div>
                    <Select
                      style={{ width: '100%' }}
                      value={editApiFormat}
                      options={apiFormatSelectOptions}
                      onChange={(v) => setEditApiFormat(v as ApiFormat)}
                    />
                    <input
                      className="input-field"
                      placeholder="Base URL"
                      value={editBaseUrl}
                      onChange={(e) => setEditBaseUrl(e.target.value)}
                    />
                    <div className="input-row-group">
                      <input
                        type="password"
                        className="input-field"
                        placeholder="新 API Key"
                        value={editApiKey}
                        onChange={(e) => setEditApiKey(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn-sm"
                        disabled={Boolean(modelsLoading[p.id])}
                        onClick={() =>
                          void fetchModels(p.id, {
                            providerId: p.id,
                            baseUrl: editBaseUrl.trim() || undefined,
                            apiKey: editApiKey.trim() || undefined,
                            apiFormat: editApiFormat,
                          })
                        }
                      >
                        {modelsLoading[p.id] ? '获取中' : '获取模型'}
                      </button>
                    </div>
                    {modelsError[p.id] ? <div className="form-error">{modelsError[p.id]}</div> : null}
                    <ModelCheckList
                      models={modelsByKey[p.id] ?? []}
                      selected={editSelectedModels}
                      onToggle={(m, checked) => toggleModel(setEditSelectedModels, m, checked)}
                    />
                    <div className="input-row-group">
                      <input
                        className="input-field"
                        placeholder="手动添加模型"
                        value={editCustomModel}
                        onChange={(e) => setEditCustomModel(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn-sm"
                        onClick={() =>
                          addCustomModel(setEditSelectedModels, editCustomModel, () =>
                            setEditCustomModel(''),
                          )
                        }
                      >
                        添加
                      </button>
                    </div>
                    {editError ? <div className="form-error">{editError}</div> : null}
                    <div className="form-actions">
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => void handleUpdateProvider(p.id)}
                      >
                        保存
                      </button>
                    </div>
                  </div>
                ) : (
                  <div key={p.id} className="flat-tile intent-host">
                    <div className="flat-tile-head">
                      <div className="flat-tile-title">
                        <AppIcon name="cpu" />
                        <span>{p.id}</span>
                      </div>
                      <div className="input-row-group">
                        <span className={p.hasApiKey ? 'kv-value accent' : 'kv-label'}>
                          {p.hasApiKey ? p.maskedKey ?? '已配置' : '未配置密钥'}
                        </span>
                        <div className="intent-actions">
                          <button
                            type="button"
                            className="btn-icon"
                            aria-label="编辑"
                            onClick={() => startEdit(p)}
                          >
                            <AppIcon name="edit" />
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            aria-label="删除"
                            onClick={() => {
                              if (confirm(`删除 Provider "${p.id}"？`)) props.onRemoveProvider(p.id);
                            }}
                          >
                            <AppIcon name="trash" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flat-row-meta">
                      <span>{p.autoRoute ? '自动路由' : (p.models ?? [p.model]).join(', ')}</span>
                      {p.baseUrl ? <span>{p.baseUrl}</span> : null}
                    </div>

                    <div className="input-row-group">
                      <input
                        type="password"
                        className="input-field"
                        style={{ background: 'var(--bg-canvas)' }}
                        placeholder="API Key"
                        value={keyDraft[p.id] ?? ''}
                        onChange={(e) => setKeyDraft({ ...keyDraft, [p.id]: e.target.value })}
                      />
                      <button
                        type="button"
                        className="btn-sm"
                        style={{ background: 'var(--bg-canvas)' }}
                        onClick={() => {
                          props.onSetProviderKey(p.id, keyDraft[p.id] ?? '');
                          setKeyDraft({ ...keyDraft, [p.id]: '' });
                        }}
                      >
                        保存
                      </button>
                      <button
                        type="button"
                        className="btn-sm"
                        style={{ background: 'var(--bg-canvas)' }}
                        onClick={async () => {
                          const r = await props.onTestProvider(p.id);
                          setTestResult({
                            ...testResult,
                            [p.id]: r.ok ? `${r.latencyMs}ms` : (r.error ?? '失败'),
                          });
                        }}
                      >
                        测试
                      </button>
                    </div>
                    {testResult[p.id] ? <div className="kv-label">{testResult[p.id]}</div> : null}
                  </div>
                ),
              )}
              {props.providers.length === 0 && !showAddForm ? (
                <div className="kv-label">暂无 Provider</div>
              ) : null}
            </div>
          </section>
        ) : null}

        {category === 'all' || category === 'security' ? (
          <section className="section-block">
            <div className="section-head">
              <h2 className="section-title">
                <AppIcon name="shield" />
                <span>策略与沙箱</span>
              </h2>
              <button type="button" className="btn-sm" onClick={() => setJsonView(!jsonView)}>
                {jsonView ? '表格' : 'JSON'}
              </button>
            </div>

            <div className="flat-grid-2">
              <div className="flat-row">
                <span className="flat-row-title">策略模式</span>
                <Select
                  minWidth={160}
                  value={props.policyMode}
                  options={POLICY_OPTIONS}
                  onChange={(v) => props.onSetPolicyMode(v as PolicyMode)}
                />
              </div>
              <div className="flat-row">
                <span className="flat-row-title">沙箱级别</span>
                <Select
                  minWidth={200}
                  value={String(props.sandboxLevel)}
                  options={SANDBOX_OPTIONS}
                  onChange={(v) => props.onSetSandboxLevel(Number(v) as 0 | 1 | 2 | 3)}
                />
              </div>
            </div>

            {jsonView ? (
              <div className="form-stack">
                <textarea
                  className="input-field"
                  rows={6}
                  style={{ fontFamily: 'var(--font-mono)' }}
                  value={rulesJson}
                  onChange={(e) => setRulesJson(e.target.value)}
                />
                <div className="form-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      try {
                        props.onSetPolicyRules(JSON.parse(rulesJson));
                      } catch {
                        /* invalid json */
                      }
                    }}
                  >
                    应用
                  </button>
                </div>
              </div>
            ) : props.policyRules.length > 0 ? (
              <table className="policy-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Match</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {props.policyRules.map((r) => (
                    <tr key={r.id}>
                      <td>{r.id}</td>
                      <td className="kv-label">{JSON.stringify(r.match)}</td>
                      <td>{r.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </section>
        ) : null}

        {category === 'all' || category === 'mcp' ? (
          <section className="section-block">
            <div className="section-head">
              <h2 className="section-title">
                <AppIcon name="link" />
                <span>MCP 服务</span>
              </h2>
              <div className="input-row-group">
                <button type="button" className="btn-sm" onClick={() => void openMcpJson()}>
                  {showMcpJson ? '收起 JSON' : 'JSON'}
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setShowMcpForm(!showMcpForm)}
                >
                  <AppIcon name={showMcpForm ? 'x' : 'plus'} />
                  <span>{showMcpForm ? '取消' : '添加 MCP'}</span>
                </button>
              </div>
            </div>

            {showMcpJson ? (
              <div className="form-stack">
                <textarea
                  className="input-field"
                  rows={8}
                  style={{ fontFamily: 'var(--font-mono)' }}
                  spellCheck={false}
                  value={mcpJsonText}
                  onChange={(e) => setMcpJsonText(e.target.value)}
                />
                {mcpJsonError ? <div className="form-error">{mcpJsonError}</div> : null}
                <div className="form-actions">
                  <button type="button" className="btn-sm" onClick={() => void loadMcpJson()}>
                    重载
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={mcpJsonSaving}
                    onClick={() => void saveMcpJson()}
                  >
                    保存
                  </button>
                </div>
              </div>
            ) : null}

            {showMcpForm ? (
              <McpAddForm onSubmit={props.onMcpAdd} onCancel={() => setShowMcpForm(false)} />
            ) : null}

            <div className="flat-list">
              {props.mcpServers.map((m) => (
                <div key={m.id} className="flat-row intent-host">
                  <div className="flat-row-main">
                    <AppIcon name="link" />
                    <div className="flat-row-text">
                      <div className="flat-row-title">{m.id}</div>
                      <div className="flat-row-meta">
                        <span>{m.transport}</span>
                        <span>{m.status}</span>
                        <span>{m.toolCount} tools</span>
                      </div>
                    </div>
                  </div>
                  <div className="intent-actions">
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label="重启"
                      onClick={() => props.onMcpRestart(m.id)}
                    >
                      <AppIcon name="refresh" />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label="移除"
                      onClick={() => props.onMcpRemove(m.id)}
                    >
                      <AppIcon name="trash" />
                    </button>
                  </div>
                </div>
              ))}
              {props.mcpServers.length === 0 ? <div className="kv-label">暂无 MCP 服务</div> : null}
            </div>
          </section>
        ) : null}

        {category === 'all' || category === 'cost' ? (
          <section className="section-block">
            <div className="section-head">
              <h2 className="section-title">
                <AppIcon name="dollar" />
                <span>费用上限</span>
              </h2>
            </div>
            <div className="flat-grid-2">
              <div className="flat-row">
                <span className="flat-row-title">每会话 (USD)</span>
                <input
                  type="number"
                  className="input-field"
                  style={{ width: 120, background: 'var(--bg-canvas)' }}
                  placeholder="5.00"
                  value={props.costLimits.perSessionUsd ?? ''}
                  onChange={(e) =>
                    props.onSetCostLimits({
                      ...props.costLimits,
                      perSessionUsd: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                />
              </div>
              <div className="flat-row">
                <span className="flat-row-title">每日 (USD)</span>
                <input
                  type="number"
                  className="input-field"
                  style={{ width: 120, background: 'var(--bg-canvas)' }}
                  placeholder="20.00"
                  value={props.costLimits.perDayUsd ?? ''}
                  onChange={(e) =>
                    props.onSetCostLimits({
                      ...props.costLimits,
                      perDayUsd: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                />
              </div>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
