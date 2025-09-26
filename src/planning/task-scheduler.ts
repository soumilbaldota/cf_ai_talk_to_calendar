/**
 * Task Scheduling Algorithms for Planning Agent
 * Implements Critical Path Method (CPM) and Kahn's Algorithm for topological sorting
 */

export interface Task {
  id: string;
  name: string;
  duration: number; // in minutes
  dependencies: string[]; // task IDs this task depends on
  priority: number; // 1-10, higher is more important
  deadline?: Date;
  location?: string;
  type: "travel" | "event" | "meeting" | "personal" | "preparation";
  metadata?: Record<string, any>;
}

export interface ScheduledTask extends Task {
  startTime: Date;
  endTime: Date;
  criticalPath?: boolean;
  slack?: number; // float time in minutes
}

export interface TaskGraph {
  tasks: Map<string, Task>;
  adjacencyList: Map<string, string[]>;
}

/**
 * Kahn's Algorithm for Topological Sorting
 * Useful for determining the order in which tasks should be executed
 */
export class KahnScheduler {
  static topologicalSort(graph: TaskGraph): string[] {
    const inDegree = new Map<string, number>();
    const result: string[] = [];
    const queue: string[] = [];

    // Initialize in-degrees
    for (const [taskId] of graph.tasks) {
      inDegree.set(taskId, 0);
    }

    // Calculate in-degrees
    for (const [_dependencyId, dependents] of graph.adjacencyList) {
      for (const dependentId of dependents) {
        inDegree.set(dependentId, (inDegree.get(dependentId) || 0) + 1);
      }
    }

    // Find all vertices with no incoming edges
    for (const [taskId, degree] of inDegree) {
      if (degree === 0) {
        queue.push(taskId);
      }
    }

    // Process vertices
    while (queue.length > 0) {
      const current = queue.shift()!;
      result.push(current);

      // For each neighbor of current vertex
      const neighbors = graph.adjacencyList.get(current) || [];
      for (const neighbor of neighbors) {
        // Remove edge from current to neighbor
        const newDegree = (inDegree.get(neighbor) || 0) - 1;
        inDegree.set(neighbor, newDegree);

        // If neighbor has no more incoming edges, add to queue
        if (newDegree === 0) {
          queue.push(neighbor);
        }
      }
    }

    // Check for cycles
    if (result.length !== graph.tasks.size) {
      throw new Error("Cycle detected in task dependencies");
    }

    return result;
  }
}

/**
 * Critical Path Method (CPM) Implementation
 * Finds the critical path and calculates slack times
 */
export class CriticalPathScheduler {
  static calculateCriticalPath(graph: TaskGraph): {
    criticalPath: string[];
    scheduledTasks: Map<string, ScheduledTask>;
    totalDuration: number;
  } {
    // First get topological order
    const topOrder = KahnScheduler.topologicalSort(graph);

    // Forward pass - calculate earliest start and finish times
    const earliestStart = new Map<string, number>();
    const earliestFinish = new Map<string, number>();

    for (const taskId of topOrder) {
      const task = graph.tasks.get(taskId)!;
      const dependencies = task.dependencies;

      let maxFinishTime = 0;
      for (const depId of dependencies) {
        const depFinish = earliestFinish.get(depId) || 0;
        maxFinishTime = Math.max(maxFinishTime, depFinish);
      }

      earliestStart.set(taskId, maxFinishTime);
      earliestFinish.set(taskId, maxFinishTime + task.duration);
    }

    // Find project completion time
    const totalDuration = Math.max(...Array.from(earliestFinish.values()));

    // Backward pass - calculate latest start and finish times
    const latestStart = new Map<string, number>();
    const latestFinish = new Map<string, number>();

    // Initialize latest finish times for tasks with no successors
    for (const taskId of Array.from(topOrder).reverse()) {
      const task = graph.tasks.get(taskId)!;

      // Find successors
      const successors: string[] = [];
      for (const [otherTaskId, otherTask] of graph.tasks) {
        if (otherTask.dependencies.includes(taskId)) {
          successors.push(otherTaskId);
        }
      }

      if (successors.length === 0) {
        // No successors - can finish at project completion time
        latestFinish.set(taskId, totalDuration);
      } else {
        // Has successors - finish before earliest successor starts
        const minSuccessorStart = Math.min(
          ...successors.map(
            (succId) => latestStart.get(succId) || totalDuration
          )
        );
        latestFinish.set(taskId, minSuccessorStart);
      }

      latestStart.set(taskId, (latestFinish.get(taskId) || 0) - task.duration);
    }

    // Calculate slack and identify critical path
    const criticalTasks: string[] = [];
    const scheduledTasks = new Map<string, ScheduledTask>();

    for (const taskId of topOrder) {
      const task = graph.tasks.get(taskId)!;
      const es = earliestStart.get(taskId) || 0;
      const ef = earliestFinish.get(taskId) || 0;
      const ls = latestStart.get(taskId) || 0;
      const slack = ls - es;

      const isCritical = slack === 0;
      if (isCritical) {
        criticalTasks.push(taskId);
      }

      // Create scheduled task with absolute times (using a base start time)
      const baseStartTime = new Date();
      const scheduledTask: ScheduledTask = {
        ...task,
        startTime: new Date(baseStartTime.getTime() + es * 60 * 1000),
        endTime: new Date(baseStartTime.getTime() + ef * 60 * 1000),
        criticalPath: isCritical,
        slack: slack
      };

      scheduledTasks.set(taskId, scheduledTask);
    }

    return {
      criticalPath: criticalTasks,
      scheduledTasks,
      totalDuration
    };
  }
}

/**
 * Smart Task Scheduler that combines both algorithms and adds optimization
 */
export class SmartTaskScheduler {
  static optimizeSchedule(
    tasks: Task[],
    constraints: {
      startTime?: Date;
      endTime?: Date;
      workingHours?: { start: number; end: number }; // hours in 24h format
      breaks?: { start: number; end: number; duration: number }[]; // lunch breaks, etc.
      travelBuffer?: number; // extra minutes between location changes
    } = {}
  ): {
    schedule: ScheduledTask[];
    criticalPath: string[];
    totalDuration: number;
    warnings: string[];
  } {
    const warnings: string[] = [];

    // Build task graph
    const graph: TaskGraph = {
      tasks: new Map(tasks.map((task) => [task.id, task])),
      adjacencyList: new Map()
    };

    // Build adjacency list (reverse dependencies for easier processing)
    for (const task of tasks) {
      if (!graph.adjacencyList.has(task.id)) {
        graph.adjacencyList.set(task.id, []);
      }
      for (const depId of task.dependencies) {
        if (!graph.adjacencyList.has(depId)) {
          graph.adjacencyList.set(depId, []);
        }
        graph.adjacencyList.get(depId)!.push(task.id);
      }
    }

    try {
      // Calculate critical path
      const result = CriticalPathScheduler.calculateCriticalPath(graph);

      // Apply time constraints and optimizations
      const optimizedTasks = this.applyConstraints(
        Array.from(result.scheduledTasks.values()),
        constraints,
        warnings
      );

      // Sort by start time
      optimizedTasks.sort(
        (a, b) => a.startTime.getTime() - b.startTime.getTime()
      );

      return {
        schedule: optimizedTasks,
        criticalPath: result.criticalPath,
        totalDuration: result.totalDuration,
        warnings
      };
    } catch (error) {
      warnings.push(
        `Scheduling error: ${error instanceof Error ? error.message : "Unknown error"}`
      );

      // Fallback: simple priority-based scheduling
      const fallbackSchedule = this.fallbackSchedule(
        tasks,
        constraints.startTime
      );

      return {
        schedule: fallbackSchedule,
        criticalPath: [],
        totalDuration: fallbackSchedule.reduce(
          (sum, task) => sum + task.duration,
          0
        ),
        warnings
      };
    }
  }

  private static applyConstraints(
    tasks: ScheduledTask[],
    constraints: {
      startTime?: Date;
      endTime?: Date;
      workingHours?: { start: number; end: number };
      breaks?: { start: number; end: number; duration: number }[];
      travelBuffer?: number;
    },
    warnings: string[]
  ): ScheduledTask[] {
    const result = [...tasks];
    const startTime = constraints.startTime || new Date();
    let currentTime = startTime.getTime();

    // Apply constraints to each task
    for (let i = 0; i < result.length; i++) {
      const task = result[i];
      let taskStart = Math.max(currentTime, task.startTime.getTime());

      // Check working hours constraint
      if (constraints.workingHours) {
        taskStart = this.adjustForWorkingHours(
          taskStart,
          constraints.workingHours
        );
      }

      // Add travel buffer if location changes
      if (
        i > 0 &&
        task.location &&
        result[i - 1].location &&
        task.location !== result[i - 1].location
      ) {
        const buffer = constraints.travelBuffer || 30; // default 30 minutes
        taskStart += buffer * 60 * 1000;
        warnings.push(
          `Added ${buffer} minute travel buffer between ${result[i - 1].location} and ${task.location}`
        );
      }

      // Update task times
      result[i] = {
        ...task,
        startTime: new Date(taskStart),
        endTime: new Date(taskStart + task.duration * 60 * 1000)
      };

      currentTime = taskStart + task.duration * 60 * 1000;

      // Check deadline constraint
      if (task.deadline && result[i].endTime > task.deadline) {
        warnings.push(
          `Task "${task.name}" may miss deadline: ends ${result[i].endTime.toLocaleString()}, deadline ${task.deadline.toLocaleString()}`
        );
      }
    }

    return result;
  }

  private static adjustForWorkingHours(
    timestamp: number,
    workingHours: { start: number; end: number }
  ): number {
    const date = new Date(timestamp);
    const hour = date.getHours();

    if (hour < workingHours.start) {
      // Too early, move to start of working hours
      date.setHours(workingHours.start, 0, 0, 0);
      return date.getTime();
    } else if (hour >= workingHours.end) {
      // Too late, move to next day's start of working hours
      date.setDate(date.getDate() + 1);
      date.setHours(workingHours.start, 0, 0, 0);
      return date.getTime();
    }

    return timestamp;
  }

  private static fallbackSchedule(
    tasks: Task[],
    startTime?: Date
  ): ScheduledTask[] {
    const start = startTime || new Date();
    let currentTime = start.getTime();

    // Sort by priority, then by dependencies
    const sortedTasks = [...tasks].sort((a, b) => {
      if (a.dependencies.length !== b.dependencies.length) {
        return a.dependencies.length - b.dependencies.length;
      }
      return b.priority - a.priority;
    });

    return sortedTasks.map((task) => {
      const scheduledTask: ScheduledTask = {
        ...task,
        startTime: new Date(currentTime),
        endTime: new Date(currentTime + task.duration * 60 * 1000),
        criticalPath: false,
        slack: 0
      };

      currentTime += task.duration * 60 * 1000;
      return scheduledTask;
    });
  }
}
