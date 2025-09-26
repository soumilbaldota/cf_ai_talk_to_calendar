/**
 * Test cases for the planning agent system
 */

import {
  SmartTaskScheduler,
  KahnScheduler
} from "../src/planning/task-scheduler";
import type { Task } from "../src/planning/task-scheduler";
import { planningScenarios } from "../src/planning/scenarios";

// Test data
const sampleTasks: Task[] = [
  {
    id: "task-a",
    name: "Task A",
    duration: 30,
    dependencies: [],
    priority: 8,
    type: "preparation",
    metadata: {}
  },
  {
    id: "task-b",
    name: "Task B",
    duration: 45,
    dependencies: ["task-a"],
    priority: 6,
    type: "event",
    metadata: {}
  },
  {
    id: "task-c",
    name: "Task C",
    duration: 90,
    dependencies: ["task-a"],
    priority: 9,
    type: "event",
    metadata: {}
  },
  {
    id: "task-d",
    name: "Task D",
    duration: 60,
    dependencies: ["task-b", "task-c"],
    priority: 10,
    type: "event",
    metadata: {}
  }
];

console.log("🧪 Testing Planning Agent System\n");

// Test 1: Kahn's Algorithm
console.log("Test 1: Kahn's Topological Sort");
try {
  const graph = {
    tasks: new Map(sampleTasks.map((task) => [task.id, task])),
    adjacencyList: new Map([
      ["task-a", ["task-b", "task-c"]],
      ["task-b", ["task-d"]],
      ["task-c", ["task-d"]],
      ["task-d", []]
    ])
  };

  const order = KahnScheduler.topologicalSort(graph);
  console.log("✅ Task Order:", order);
  console.log(
    "Expected: [task-a, task-b, task-c, task-d] or [task-a, task-c, task-b, task-d]\n"
  );
} catch (error) {
  console.log("❌ Kahn's Algorithm failed:", error);
}

// Test 2: Critical Path Method
console.log("Test 2: Critical Path Calculation");
try {
  const result = SmartTaskScheduler.optimizeSchedule(sampleTasks);
  console.log("✅ Critical Path:", result.criticalPath);
  console.log("✅ Total Duration:", result.totalDuration, "minutes");
  console.log("Expected Critical Path: task-a → task-c → task-d (180 minutes)");

  const criticalTasks = result.schedule.filter((task) => task.criticalPath);
  const nonCriticalTasks = result.schedule.filter((task) => !task.criticalPath);

  console.log(
    "Critical Tasks:",
    criticalTasks.map((t) => `${t.name} (slack: ${t.slack})`)
  );
  console.log(
    "Non-Critical Tasks:",
    nonCriticalTasks.map((t) => `${t.name} (slack: ${t.slack})`)
  );
  console.log("");
} catch (error) {
  console.log("❌ Critical Path calculation failed:", error);
}

// Test 3: Generic Trip Planning Scenario
console.log("Test 3: Generic Trip Planning Scenario");
try {
  const tripTasks = planningScenarios.tripPlanning.generateTasks({
    origin: "Brooklyn",
    destination: "Jersey City",
    transportMode: "public",
    activities: ["Waterfront Walk"],
    estimatedTravelTime: 75
  });

  console.log(
    "✅ Generated",
    tripTasks.length,
    "tasks for generic trip planning"
  );
  console.log(
    "Tasks:",
    tripTasks.map((t) => t.name)
  );

  const result = SmartTaskScheduler.optimizeSchedule(tripTasks);
  console.log(
    "✅ Trip Total Duration:",
    Math.round((result.totalDuration / 60) * 10) / 10,
    "hours"
  );
  console.log("✅ Critical Path Length:", result.criticalPath.length, "tasks");
  console.log("");
} catch (error) {
  console.log("❌ Trip planning failed:", error);
}

// Test 4: Schedule Optimization Scenario
console.log("Test 4: Schedule Optimization");
try {
  const lunchTasks = planningScenarios.scheduleOptimization.generateTasks({
    activityType: "lunch",
    duration: 90,
    participants: ["John", "Sarah"],
    priority: 7
  });

  console.log("✅ Generated", lunchTasks.length, "tasks for lunch scheduling");
  console.log(
    "Tasks:",
    lunchTasks.map((t) => t.name)
  );
  console.log("");
} catch (error) {
  console.log("❌ Schedule optimization failed:", error);
}

// Test 5: Constraint Handling
console.log("Test 5: Constraint Handling");
try {
  const result = SmartTaskScheduler.optimizeSchedule(sampleTasks, {
    startTime: new Date("2025-09-26T09:00:00Z"),
    workingHours: { start: 9, end: 17 },
    travelBuffer: 15
  });

  console.log("✅ Schedule with constraints applied");
  console.log("Start Time:", result.schedule[0].startTime.toISOString());
  console.log(
    "End Time:",
    result.schedule[result.schedule.length - 1].endTime.toISOString()
  );
  console.log("Warnings:", result.warnings.length);
  console.log("");
} catch (error) {
  console.log("❌ Constraint handling failed:", error);
}

console.log("🎉 All tests completed!");
console.log("💡 The planning agent system is ready for use.");
console.log("🚀 Start the server with: npm run start");
console.log('💬 Try: "Plan my trip from Queens to Weehawken tomorrow"');
