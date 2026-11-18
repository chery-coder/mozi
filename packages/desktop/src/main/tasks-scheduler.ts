/**
 * Tasks Scheduler Host: 管理本地定时自动化任务（Cron/Interval 循环及后台驱动）
 */

export interface ScheduledTaskConfig {
  id: string;
  name: string;
  cronOrInterval: string;
  prompt: string;
  status: 'active' | 'paused' | 'completed';
  lastRun?: string;
  nextRun?: string;
  runCount: number;
}

export class TasksSchedulerHost {
  private tasks: Map<string, ScheduledTaskConfig> = new Map();

  public addTask(task: Omit<ScheduledTaskConfig, 'id' | 'runCount'>): ScheduledTaskConfig {
    const id = `sched_${Math.random().toString(36).slice(2, 10)}`;
    const fullTask: ScheduledTaskConfig = {
      ...task,
      id,
      runCount: 0,
      nextRun: new Date(Date.now() + 60000).toISOString(),
    };
    this.tasks.set(id, fullTask);
    return fullTask;
  }

  public updateTaskStatus(id: string, status: ScheduledTaskConfig['status']): ScheduledTaskConfig | null {
    const task = this.tasks.get(id);
    if (!task) return null;
    task.status = status;
    return task;
  }

  public removeTask(id: string): boolean {
    return this.tasks.delete(id);
  }

  public listTasks(): ScheduledTaskConfig[] {
    return Array.from(this.tasks.values());
  }
}
