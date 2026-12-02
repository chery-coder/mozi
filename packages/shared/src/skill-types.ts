export interface SkillDefinition {
  id: string;
  name: string;
  description: string;
  triggers: string[];
  parameters?: Record<string, unknown>;
  instructions: string;
  sourcePath: string;
  scope: 'workspace' | 'global';
  icon?: string;
  version?: string;
}

export interface PathRuleDefinition {
  id: string;
  matchPatterns: string[];
  instructions: string;
  sourcePath: string;
}

export interface SkillMatchResult {
  skill: SkillDefinition;
  score: number;
  matchedTrigger: string;
}
