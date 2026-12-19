import { useSyncExternalStore } from 'react';

export type PlanStepStatus = 'todo' | 'active' | 'done';

export interface PlanStep {
  title: string;
  status: PlanStepStatus;
}

export interface ExecutionPlanState {
  goal: string;
  steps: Array<PlanStep & { id?: string }>;
  updatedAt: string;
}

function describeToolStep(toolName: string, rawArgs: unknown): string {
  const args =
    rawArgs && typeof rawArgs === 'object' ? (rawArgs as Record<string, unknown>) : {};
  switch (toolName) {
    case 'workspace': {
      const act = typeof args.action === 'string' ? args.action : 'update';
      const path = typeof args.path === 'string' ? args.path : 'workspace';
      return `${act}: ${path}`;
    }
    case 'calculate':
      return typeof args.expression === 'string'
        ? `Calculate ${args.expression.slice(0, 32)}`
        : 'Calculate';
    case 'web_lookup':
    case 'quick_search':
      return typeof args.query === 'string'
        ? `Web lookup: ${args.query.slice(0, 28)}`
        : 'Web lookup';
    case 'run_python':
      return 'Run Python';
    case 'search_docs':
      return typeof args.query === 'string'
        ? `Search PDF: ${args.query.slice(0, 28)}`
        : 'Search PDF';
    case 'connector': {
      const svc = typeof args.service === 'string' ? args.service : 'connector';
      const act = typeof args.action === 'string' ? args.action : '';
      return act ? `${svc}.${act}` : svc;
    }
    default:
      return toolName;
  }
}

/**
 * Parses model-generated plan steps from either a newline checklist
 * (`[done] ...`, `- [x] ...`, `1. ...`) or an array of objects/strings.
 */
export function parsePlanStepsInput(rawSteps: unknown): PlanStep[] {
  if (typeof rawSteps === 'string') {
    const trimmed = rawSteps.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (Array.isArray(parsed)) return parsePlanStepsInput(parsed);
      } catch {
        // Fall back to line-based checklist parsing.
      }
    }
  }

  if (Array.isArray(rawSteps)) {
    const out: PlanStep[] = [];
    for (const item of rawSteps) {
      if (typeof item === 'string') {
        out.push(...parsePlanStepsInput(item));
      } else if (item && typeof item === 'object') {
        const rec = item as {
          title?: unknown;
          step?: unknown;
          name?: unknown;
          task?: unknown;
          description?: unknown;
          status?: unknown;
        };
        const rawTitle = rec.title ?? rec.step ?? rec.name ?? rec.task ?? rec.description;
        const title = typeof rawTitle === 'string' ? rawTitle.trim() : '';
        if (!title) continue;
        const st = typeof rec.status === 'string' ? rec.status.toLowerCase().trim() : '';
        const status: PlanStepStatus =
          st === 'done' || st === 'completed' || st === 'complete'
            ? 'done'
            : st === 'active' || st === 'in_progress' || st === 'running'
              ? 'active'
              : 'todo';
        out.push({ title, status });
      }
    }
    return out.slice(0, 12);
  }

  if (typeof rawSteps !== 'string') return [];

  const lines = rawSteps
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const steps: PlanStep[] = [];
  for (const line of lines) {
    let clean = line.replace(/^\d+[.)]\s*/, '').replace(/^[-*]\s+/, '').trim();
    let status: PlanStepStatus = 'todo';

    if (/^\[(?:x|done|completed?)\]/i.test(clean)) {
      status = 'done';
      clean = clean.replace(/^\[(?:x|done|completed?)\]\s*/i, '').trim();
    } else if (/^\[(?:active|in[_ ]?progress|\*|running)\]/i.test(clean)) {
      status = 'active';
      clean = clean.replace(/^\[(?:active|in[_ ]?progress|\*|running)\]\s*/i, '').trim();
    } else if (/^\[(?:todo|pending|\s*)\]/i.test(clean)) {
      status = 'todo';
      clean = clean.replace(/^\[(?:todo|pending|\s*)\]\s*/i, '').trim();
    }

    if (clean) {
      steps.push({ title: clean, status });
    }
  }

  return steps.slice(0, 12);
}

class PlanStore {
  private plan: ExecutionPlanState | null = null;
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): ExecutionPlanState | null => this.plan;

  setPlan(goal: string, rawSteps: unknown): ExecutionPlanState {
    const steps = parsePlanStepsInput(rawSteps);
    this.plan = {
      goal: goal.trim() || 'Task Plan',
      steps,
      updatedAt: new Date().toISOString(),
    };
    for (const listener of this.listeners) listener();
    return this.plan;
  }

  /** Updates the live multi-step execution strip directly from active runtime tool calls. */
  syncToolRun(
    goal: string,
    calls: Array<{ id: string; toolName: string; args?: unknown; status: PlanStepStatus }>,
  ): void {
    const prevSteps = this.plan?.steps ?? [];
    const byId = new Map<string, PlanStep & { id?: string }>();
    for (const s of prevSteps) {
      if (s.id) byId.set(s.id, s);
    }
    for (const call of calls) {
      byId.set(call.id, {
        id: call.id,
        title: describeToolStep(call.toolName, call.args),
        status: call.status,
      });
    }
    const merged = Array.from(byId.values()).slice(-10);
    if (merged.length === 0) return;
    this.plan = {
      goal: goal.trim().slice(0, 64) || 'Active Run',
      steps: merged,
      updatedAt: new Date().toISOString(),
    };
    for (const listener of this.listeners) listener();
  }

  clear(): void {
    this.plan = null;
    for (const listener of this.listeners) listener();
  }
}

export const planStore = new PlanStore();

export function useExecutionPlan(): ExecutionPlanState | null {
  return useSyncExternalStore(planStore.subscribe, planStore.getState, planStore.getState);
}
