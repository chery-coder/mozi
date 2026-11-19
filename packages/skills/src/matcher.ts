import type { SkillDefinition, SkillMatchResult } from '@mozi/shared';

export function matchSkills(prompt: string, skills: SkillDefinition[]): SkillMatchResult[] {
  const normalized = prompt.toLowerCase();
  const results: SkillMatchResult[] = [];

  for (const skill of skills) {
    let bestScore = 0;
    let matchedTrigger = '';

    // 1. 匹配显式声明的 triggers
    for (const trig of skill.triggers) {
      const t = trig.toLowerCase();
      if (normalized.includes(t)) {
        const score = Math.min(100, Math.round((t.length / prompt.length) * 100) + 70);
        if (score > bestScore) {
          bestScore = score;
          matchedTrigger = trig;
        }
      }
    }

    // 2. 匹配技能名称或 ID
    const skillNameLower = skill.name.toLowerCase();
    const skillIdLower = skill.id.toLowerCase();
    if (normalized.includes(skillNameLower) || normalized.includes(skillIdLower)) {
      const nameScore = 65;
      if (nameScore > bestScore) {
        bestScore = nameScore;
        matchedTrigger = skill.name;
      }
    }

    // 3. 匹配描述关键词
    if (skill.description && bestScore === 0) {
      const descWords = skill.description.toLowerCase().split(/[\s,，。；;]+/);
      let matchCount = 0;
      for (const w of descWords) {
        if (w.length >= 2 && normalized.includes(w)) {
          matchCount++;
        }
      }
      if (matchCount >= 2) {
        bestScore = 40 + Math.min(30, matchCount * 10);
        matchedTrigger = skill.description.slice(0, 20);
      }
    }

    if (bestScore > 0) {
      results.push({
        skill,
        score: bestScore,
        matchedTrigger,
      });
    }
  }

  return results.sort((a, b) => b.score - a.score);
}
