import type { TokenUsage } from '@mozi/shared';
import type * as React from 'react';

export interface TokenCounterProps {
  usage?: TokenUsage;
  running?: boolean;
  costLimitUsd?: number;
}

export function TokenCounter(props: TokenCounterProps): React.ReactElement | null {
  const { usage, running } = props;
  if (!usage) {
    return running ? (
      <div className="token-display">
        <span className="status-indicator" />
        <span className="token-value">运行中</span>
      </div>
    ) : null;
  }

  const fmt = (n: number): string =>
    n >= 1_000_000
      ? `${(n / 1_000_000).toFixed(1)}M`
      : n >= 1_000
        ? `${(n / 1_000).toFixed(1)}k`
        : String(n);

  const cost = usage.costUsd ?? 0;

  return (
    <div className="token-display">
      {running ? <span className="status-indicator" /> : null}
      <span className="token-value">{fmt(usage.totalTokens)} tok</span>
      {cost > 0 ? <span>${cost.toFixed(cost < 0.01 ? 4 : 2)}</span> : null}
    </div>
  );
}
