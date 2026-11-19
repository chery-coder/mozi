import type { WorkflowStage } from '@mozi/shared';

export function resolveDagExecutionTiers(stages: WorkflowStage[]): WorkflowStage[][] {
  const stageMap = new Map<string, WorkflowStage>();
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const s of stages) {
    stageMap.set(s.id, s);
    inDegree.set(s.id, 0);
    adj.set(s.id, []);
  }

  for (const s of stages) {
    if (s.dependsOn) {
      for (const dep of s.dependsOn) {
        if (!stageMap.has(dep)) {
          throw new Error(`Stage '${s.id}' depends on undefined stage '${dep}'`);
        }
        adj.get(dep)!.push(s.id);
        inDegree.set(s.id, (inDegree.get(s.id) || 0) + 1);
      }
    }
  }

  const tiers: WorkflowStage[][] = [];
  let currentTier: string[] = [];

  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      currentTier.push(id);
    }
  }

  let visitedCount = 0;

  while (currentTier.length > 0) {
    tiers.push(currentTier.map((id) => stageMap.get(id)!));
    visitedCount += currentTier.length;

    const nextTier: string[] = [];
    for (const id of currentTier) {
      const neighbors = adj.get(id) || [];
      for (const n of neighbors) {
        const newDeg = (inDegree.get(n) || 0) - 1;
        inDegree.set(n, newDeg);
        if (newDeg === 0) {
          nextTier.push(n);
        }
      }
    }
    currentTier = nextTier;
  }

  if (visitedCount < stages.length) {
    throw new Error('Cyclic dependency detected in workflow stages');
  }

  return tiers;
}
