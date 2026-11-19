import { describe, it, expect } from 'vitest';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { parseSkillMarkdown } from '../loader.js';
import { matchSkills } from '../matcher.js';
import { parseRuleMarkdown, findApplicableRules } from '../rules.js';
import { SkillsManager } from '../manager.js';

describe('Mozi Skills & Rules Federation', () => {
  it('parses skill markdown with frontmatter correctly', () => {
    const md = `---
name: 代码审查专家
description: 针对提交的代码进行安全与坏味道审查
triggers:
  - code review
  - 代码审查
  - 审查代码
---
你是一名严谨的代码审查工程师。请指出代码中的潜在空指针和越界风险。
`;

    const skill = parseSkillMarkdown(md, '/workspace/.mozi/skills/reviewer/SKILL.md', 'workspace');
    expect(skill).not.toBeNull();
    expect(skill?.name).toBe('代码审查专家');
    expect(skill?.triggers).toContain('code review');
    expect(skill?.triggers).toContain('代码审查');
    expect(skill?.instructions).toContain('严谨的代码审查工程师');
  });

  it('matches skills based on triggers and intent', () => {
    const s1 = {
      id: 'git-expert',
      name: 'Git Helper',
      description: '解决 git 冲突与提交',
      triggers: ['git', 'commit', '提交规范'],
      instructions: '遵循规范',
      sourcePath: 'path/to/s1',
      scope: 'workspace' as const,
    };
    const s2 = {
      id: 'test-gen',
      name: 'Test Generator',
      description: '生成单元测试',
      triggers: ['unit test', '单元测试', '单测'],
      instructions: '编写全面单测',
      sourcePath: 'path/to/s2',
      scope: 'workspace' as const,
    };

    const matches = matchSkills('帮我为这个函数编写单元测试', [s1, s2]);
    expect(matches.length).toBeGreaterThanOrEqual(1);
    expect(matches[0]?.skill.id).toBe('test-gen');
    expect(matches[0]?.matchedTrigger).toBe('单元测试');
  });

  it('parses and matches path-based rules', () => {
    const ruleContent = `---
match:
  - src/api/**
  - packages/*/src/routes/**
---
在 API 路由处理函数中，所有入参必须进行 Zod 校验，禁止直接读取 req.body。
`;

    const rule = parseRuleMarkdown(ruleContent, 'security-api.md');
    expect(rule).not.toBeNull();
    expect(rule?.matchPatterns).toContain('src/api/**');

    const applicable = findApplicableRules('src/api/v1/user.ts', [rule!]);
    expect(applicable.length).toBe(1);

    const nonApplicable = findApplicableRules('docs/readme.md', [rule!]);
    expect(nonApplicable.length).toBe(0);
  });
});
