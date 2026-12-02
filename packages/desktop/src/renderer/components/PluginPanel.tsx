import type { McpAddRequest, McpServerInfo } from '@mozi/protocol';
import * as React from 'react';
import { useApp } from '../i18n.js';
import { AppIcon, type AppIconName } from './AppIcon.js';
import { McpAddForm } from './McpAddForm.js';

export interface ToolInfo {
  name: string;
  riskLevel: 'read' | 'write' | 'exec' | 'meta';
  icon: AppIconName;
}

const BUILTIN_TOOLS: ToolInfo[] = [
  { name: 'read_file', riskLevel: 'read', icon: 'file' },
  { name: 'write_file', riskLevel: 'write', icon: 'edit' },
  { name: 'edit_file', riskLevel: 'exec', icon: 'code' },
  { name: 'glob', riskLevel: 'read', icon: 'search' },
  { name: 'grep', riskLevel: 'read', icon: 'search' },
  { name: 'shell', riskLevel: 'exec', icon: 'command' },
  { name: 'todo_list', riskLevel: 'meta', icon: 'layer' },
  { name: 'task', riskLevel: 'meta', icon: 'cpu' },
  { name: 'memory_write', riskLevel: 'write', icon: 'document' },
  { name: 'memory_search', riskLevel: 'read', icon: 'search' },
  { name: 'memory_forget', riskLevel: 'write', icon: 'trash' },
  { name: 'screenshot', riskLevel: 'read', icon: 'camera' },
  { name: 'git', riskLevel: 'exec', icon: 'branch' },
  { name: 'browser', riskLevel: 'read', icon: 'globe' },
  { name: 'mcp_read_resource', riskLevel: 'read', icon: 'link' },
];

export interface AgentTemplate {
  type: string;
  policy: string;
  maxSteps: number;
  budget: string;
  timeout: string;
}

const AGENT_TEMPLATES: AgentTemplate[] = [
  { type: 'explore', policy: 'readonly', maxSteps: 30, budget: '32K', timeout: '300s' },
  { type: 'general', policy: 'auto', maxSteps: 50, budget: '64K', timeout: '600s' },
  { type: 'reviewer', policy: 'readonly', maxSteps: 20, budget: '32K', timeout: '300s' },
];

export interface PluginPanelProps {
  mcpServers: McpServerInfo[];
  onMcpRestart: (id: string) => void;
  onMcpRemove: (id: string) => void;
  onMcpAdd: (req: McpAddRequest) => Promise<{ ok: boolean; error?: string }>;
}

type Tab = 'tools' | 'mcp' | 'agents';

export function PluginPanel(props: PluginPanelProps): React.ReactElement {
  const { t } = useApp();
  const [tab, setTab] = React.useState<Tab>('tools');
  const [showAddForm, setShowAddForm] = React.useState(false);

  const toolCount = BUILTIN_TOOLS.length;
  const mcpCount = props.mcpServers.length;
  const mcpTools = props.mcpServers.reduce((s, m) => s + m.toolCount, 0);
  const agentCount = AGENT_TEMPLATES.length;

  const riskLabel: Record<ToolInfo['riskLevel'], string> = {
    read: t('risk.read'),
    write: t('risk.write'),
    exec: t('risk.exec'),
    meta: t('risk.meta'),
  };

  const mcpStatusLabel: Record<string, string> = {
    connected: t('mcp.connected'),
    connecting: t('mcp.connecting'),
    disconnected: t('mcp.disconnected'),
    offline: t('mcp.offline'),
    degraded: t('mcp.degraded'),
  };

  return (
    <div className="page-scroll">
      <div className="page-inner">
        <div className="page-head">
          <h1 className="page-title">{t('plugins.title')}</h1>
          {tab === 'mcp' ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => setShowAddForm(!showAddForm)}
            >
              <AppIcon name={showAddForm ? 'x' : 'plus'} />
              <span>{showAddForm ? t('mcp.form.cancel') : t('plugins.mcp.add')}</span>
            </button>
          ) : null}
        </div>

        <div className="kpi-grid">
          <div className="kpi-item">
            <span className="kpi-label">{t('plugins.stat.builtin')}</span>
            <span className="kpi-value accent">{toolCount}</span>
          </div>
          <div className="kpi-item">
            <span className="kpi-label">{t('plugins.stat.mcp')}</span>
            <span className="kpi-value">{mcpCount}</span>
          </div>
          <div className="kpi-item">
            <span className="kpi-label">{t('plugins.stat.mcpTools')}</span>
            <span className="kpi-value">{mcpTools}</span>
          </div>
          <div className="kpi-item">
            <span className="kpi-label">{t('plugins.stat.agents')}</span>
            <span className="kpi-value">{agentCount}</span>
          </div>
        </div>

        <div className="toolbar-row">
          <div className="segmented-group">
            <button
              type="button"
              className={`segmented-btn${tab === 'tools' ? ' active' : ''}`}
              onClick={() => setTab('tools')}
            >
              {t('plugins.tab.tools')}
            </button>
            <button
              type="button"
              className={`segmented-btn${tab === 'mcp' ? ' active' : ''}`}
              onClick={() => setTab('mcp')}
            >
              {t('plugins.tab.mcp')}
            </button>
            <button
              type="button"
              className={`segmented-btn${tab === 'agents' ? ' active' : ''}`}
              onClick={() => setTab('agents')}
            >
              {t('plugins.tab.agents')}
            </button>
          </div>
        </div>

        {tab === 'tools' ? (
          <div className="flat-grid-2">
            {BUILTIN_TOOLS.map((tool) => (
              <div key={tool.name} className="flat-row">
                <div className="flat-row-main">
                  <AppIcon name={tool.icon} />
                  <div className="flat-row-title">{tool.name}</div>
                </div>
                <span className="kv-label">{riskLabel[tool.riskLevel]}</span>
              </div>
            ))}
          </div>
        ) : null}

        {tab === 'mcp' ? (
          <div className="section-block">
            {showAddForm ? (
              <McpAddForm onSubmit={props.onMcpAdd} onCancel={() => setShowAddForm(false)} />
            ) : null}
            {props.mcpServers.length === 0 ? (
              <div className="empty-state">
                <AppIcon name="link" />
                <div className="empty-state-title">{t('plugins.mcp.empty.title')}</div>
              </div>
            ) : (
              <div className="flat-list">
                {props.mcpServers.map((m) => (
                  <div key={m.id} className="flat-row intent-host">
                    <div className="flat-row-main">
                      <AppIcon name="link" />
                      <div className="flat-row-text">
                        <div className="flat-row-title">{m.id}</div>
                        <div className="flat-row-meta">
                          <span>{m.transport}</span>
                          <span>{mcpStatusLabel[m.status] ?? m.status}</span>
                          <span>
                            {m.toolCount} {t('plugins.mcp.tools')}
                          </span>
                          {m.latencyMs != null ? <span>{m.latencyMs}ms</span> : null}
                        </div>
                      </div>
                    </div>
                    <div className="intent-actions">
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={t('plugins.mcp.restart')}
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
              </div>
            )}
          </div>
        ) : null}

        {tab === 'agents' ? (
          <div className="flat-grid-2">
            {AGENT_TEMPLATES.map((tpl) => (
              <div key={tpl.type} className="flat-tile">
                <div className="flat-tile-head">
                  <div className="flat-tile-title">
                    <AppIcon name="cpu" />
                    <span>{tpl.type}</span>
                  </div>
                  <span className="kv-label">{tpl.policy}</span>
                </div>
                <div className="kv-list">
                  <div className="kv-row">
                    <span className="kv-label">{t('plugins.agents.steps')}</span>
                    <span className="kv-value">{tpl.maxSteps}</span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-label">{t('plugins.agents.budget')}</span>
                    <span className="kv-value">{tpl.budget}</span>
                  </div>
                  <div className="kv-row">
                    <span className="kv-label">{t('plugins.agents.timeout')}</span>
                    <span className="kv-value">{tpl.timeout}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
