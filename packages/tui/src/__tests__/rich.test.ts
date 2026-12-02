import { describe, expect, it } from 'vitest';
import { SubAgentTreeRenderer, completeSlashCommand, renderUnifiedDiff } from '../rich.js';

describe('Phase 5: @mozi/tui Rich Renderers', () => {
  it('renders unified diff with accurate addition/deletion counts', () => {
    const diff = [
      'diff --git a/a.ts b/a.ts',
      '--- a/a.ts',
      '+++ b/a.ts',
      '@@ -1,2 +1,2 @@',
      '-const x = 1;',
      '+const x = 2;',
      '+export { x };',
    ].join('\n');
    const out = renderUnifiedDiff(diff, { colors: false });
    expect(out).toContain('Diff Summary: +2 / -1 lines');
    expect(out).toContain('+const x = 2;');
  });

  it('tracks and renders SubAgentTreeRenderer lifecycle', () => {
    const tree = new SubAgentTreeRenderer();
    tree.apply({
      type: 'subagent.started',
      subSessionId: 'parent/sub-1',
      parentSessionId: 'parent',
      agentType: 'explore',
      prompt: 'Inspect auth',
      ts: new Date().toISOString(),
    });
    tree.apply({
      type: 'subagent.progress',
      subSessionId: 'parent/sub-1',
      step: 2,
      maxSteps: 6,
      currentTool: 'code_outline',
      tokensUsed: 120,
      ts: new Date().toISOString(),
    });
    expect(tree.render()).toContain('code_outline');
    tree.apply({
      type: 'subagent.completed',
      subSessionId: 'parent/sub-1',
      steps: 3,
      durationMs: 1200,
      usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150, model: 'test' },
      summary: 'done',
      ts: new Date().toISOString(),
    });
    expect(tree.render()).toContain('✔ [explore] sub-1');
  });

  it('completes slash command prefixes', () => {
    const matches = completeSlashCommand('/w');
    expect(matches.map((m) => m.command)).toEqual(expect.arrayContaining(['/workflow', '/worktree']));
    expect(completeSlashCommand('hello')).toEqual([]);
  });
});
