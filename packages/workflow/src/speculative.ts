import type { SpeculativeCandidate, SpeculativeRaceResult } from '@mozi/shared';

export interface CandidateEvaluator {
  executeCandidate(candidate: SpeculativeCandidate): Promise<{
    passRate: number;
    coverage?: number;
    comment: string;
  }>;
}

export class SpeculativeRacer {
  constructor(private readonly evaluator: CandidateEvaluator) {}

  public async race(candidates: SpeculativeCandidate[]): Promise<SpeculativeRaceResult> {
    if (candidates.length === 0) {
      throw new Error('At least one candidate is required for speculative race');
    }

    const scores: Record<string, { passRate: number; coverage?: number; comment: string }> = {};

    const evalPromises = candidates.map(async (cand) => {
      try {
        const res = await this.evaluator.executeCandidate(cand);
        scores[cand.id] = res;
      } catch (err: any) {
        scores[cand.id] = {
          passRate: 0,
          comment: `Candidate failed execution: ${err.message}`,
        };
      }
    });

    await Promise.all(evalPromises);

    // 裁决最高分胜出者
    let winnerId = candidates[0]!.id;
    let winnerBranch = candidates[0]!.branchName;
    let highestScore = -1;

    for (const cand of candidates) {
      const s = scores[cand.id] ?? { passRate: 0, comment: 'none' };
      const score = s.passRate * 100 + (s.coverage ?? 0);
      if (score > highestScore) {
        highestScore = score;
        winnerId = cand.id;
        winnerBranch = cand.branchName;
      }
    }

    return {
      winnerCandidateId: winnerId,
      winnerBranch,
      scores,
    };
  }
}
