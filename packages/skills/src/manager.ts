import type { PathRuleDefinition, SkillDefinition, SkillMatchResult } from '@mozi/shared';
import { loadAllSkills } from './loader.js';
import { matchSkills } from './matcher.js';
import { findApplicableRules, loadPathRules } from './rules.js';

export class SkillsManager {
  private skills: SkillDefinition[] = [];
  private rules: PathRuleDefinition[] = [];

  constructor(private readonly workspaceRoot: string) {
    this.reload();
  }

  public reload(): void {
    this.skills = loadAllSkills(this.workspaceRoot);
    this.rules = loadPathRules(this.workspaceRoot);
  }

  public getSkills(): SkillDefinition[] {
    return [...this.skills];
  }

  public getSkill(id: string): SkillDefinition | undefined {
    return this.skills.find((s) => s.id === id);
  }

  public matchSkills(prompt: string): SkillMatchResult[] {
    return matchSkills(prompt, this.skills);
  }

  public getRulesForFile(filePath: string): PathRuleDefinition[] {
    return findApplicableRules(filePath, this.rules);
  }

  public getRules(): PathRuleDefinition[] {
    return [...this.rules];
  }

  public buildContextInstructions(prompt: string, activeFiles?: string[]): string {
    const parts: string[] = [];

    // 1. 匹配的 skills
    const matches = this.matchSkills(prompt);
    if (matches.length > 0 && matches[0] && matches[0].score >= 60) {
      const top = matches[0].skill;
      parts.push(`[Skill Activated: ${top.name} (${top.scope})]\n${top.instructions}`);
    }

    // 2. 匹配的 path rules
    if (activeFiles && activeFiles.length > 0) {
      const matchedRuleIds = new Set<string>();
      for (const file of activeFiles) {
        const rules = this.getRulesForFile(file);
        for (const r of rules) {
          if (!matchedRuleIds.has(r.id)) {
            matchedRuleIds.add(r.id);
            parts.push(`[Rule Applied for ${file}: ${r.id}]\n${r.instructions}`);
          }
        }
      }
    }

    return parts.join('\n\n');
  }
}
