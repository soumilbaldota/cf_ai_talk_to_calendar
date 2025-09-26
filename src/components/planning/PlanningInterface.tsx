/**
 * Planning Agent UI Component
 */
import React, { useState } from "react";
import { Card } from "../card/Card";
import { Button } from "../button/Button";
import { Input } from "../input/Input";
import { Select } from "../select/Select";
import { Textarea } from "../textarea/Textarea";

interface PlanningTask {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  duration: number;
  location?: string;
  type: string;
  priority: number;
  isCriticalPath?: boolean;
  slack?: number;
}

interface PlanningResponse {
  scenario: string;
  schedule: PlanningTask[];
  criticalPath: string[];
  totalDuration: number;
  warnings: string[];
  summary: string;
  recommendations: string[];
}

export function PlanningInterface() {
  const [selectedScenario, setSelectedScenario] = useState("");
  const [planningParams, setPlanningParams] = useState<Record<string, any>>({});
  const [planResult, setPlanResult] = useState<PlanningResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const scenarios = [
    {
      id: "tripToWeehawken",
      name: "Trip to Weehawken",
      description: "Plan a trip from Queens to Weehawken"
    },
    {
      id: "collegeCommute",
      name: "College Commute",
      description: "Daily commute to Columbia from Harlem"
    },
    {
      id: "flightPlanning",
      name: "Flight Planning",
      description: "Complete flight travel planning"
    },
    {
      id: "concertPlanning",
      name: "Concert Planning",
      description: "Plan concert attendance"
    },
    {
      id: "scheduleOptimization",
      name: "Schedule Optimization",
      description: "Find time for meetings or activities"
    }
  ];

  const handleParameterChange = (key: string, value: any) => {
    setPlanningParams((prev) => ({
      ...prev,
      [key]: value
    }));
  };

  const handleCreatePlan = async () => {
    if (!selectedScenario) return;

    setIsLoading(true);
    try {
      // This would call the planning agent API
      const response = await fetch("/agents/planning/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenario: selectedScenario,
          parameters: planningParams,
          constraints: {
            workingHours: { start: 9, end: 17 },
            travelBuffer: 15
          }
        })
      });

      if (response.ok) {
        const result = await response.json();
        setPlanResult(result);
      } else {
        console.error("Planning failed:", response.statusText);
      }
    } catch (error) {
      console.error("Error creating plan:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const renderScenarioParams = () => {
    switch (selectedScenario) {
      case "tripToWeehawken":
        return (
          <div className="space-y-4">
            <Select
              value={planningParams.transportMode || "public"}
              onValueChange={(value) =>
                handleParameterChange("transportMode", value)
              }
              options={[
                { value: "public", label: "Public Transport" },
                { value: "driving", label: "Driving" },
                { value: "mixed", label: "Mixed" }
              ]}
              placeholder="Transport Mode"
            />
            <Input
              placeholder="Activities (comma-separated)"
              value={planningParams.activities || ""}
              onChange={(e) =>
                handleParameterChange(
                  "activities",
                  e.target.value
                    .split(",")
                    .map((s: string) => s.trim())
                    .filter(Boolean)
                )
              }
            />
          </div>
        );

      case "collegeCommute":
        return (
          <div className="space-y-4">
            <Input
              placeholder="Study time (minutes)"
              type="number"
              value={planningParams.studyTime || ""}
              onChange={(e) =>
                handleParameterChange(
                  "studyTime",
                  parseInt(e.target.value) || 0
                )
              }
            />
            <Textarea
              placeholder="Class schedule (JSON format)"
              value={planningParams.classSchedule || ""}
              onChange={(e) => {
                try {
                  const schedule = JSON.parse(e.target.value);
                  handleParameterChange("classSchedule", schedule);
                } catch {
                  handleParameterChange("classSchedule", e.target.value);
                }
              }}
            />
          </div>
        );

      case "flightPlanning":
        return (
          <div className="space-y-4">
            <Input
              placeholder="Origin"
              value={planningParams.origin || ""}
              onChange={(e) => handleParameterChange("origin", e.target.value)}
            />
            <Input
              placeholder="Destination"
              value={planningParams.destination || ""}
              onChange={(e) =>
                handleParameterChange("destination", e.target.value)
              }
            />
            <label className="flex items-center space-x-2">
              <input
                type="checkbox"
                checked={planningParams.isInternational || false}
                onChange={(e) =>
                  handleParameterChange("isInternational", e.target.checked)
                }
              />
              <span>International Flight</span>
            </label>
            <label className="flex items-center space-x-2">
              <input
                type="checkbox"
                checked={planningParams.checkedBags || false}
                onChange={(e) =>
                  handleParameterChange("checkedBags", e.target.checked)
                }
              />
              <span>Checked Bags</span>
            </label>
          </div>
        );

      case "concertPlanning":
        return (
          <div className="space-y-4">
            <Input
              placeholder="Venue"
              value={planningParams.venue || ""}
              onChange={(e) => handleParameterChange("venue", e.target.value)}
            />
            <Input
              placeholder="Artist"
              value={planningParams.artist || ""}
              onChange={(e) => handleParameterChange("artist", e.target.value)}
            />
            <label className="flex items-center space-x-2">
              <input
                type="checkbox"
                checked={planningParams.hasDinner || false}
                onChange={(e) =>
                  handleParameterChange("hasDinner", e.target.checked)
                }
              />
              <span>Pre-concert dinner</span>
            </label>
            <label className="flex items-center space-x-2">
              <input
                type="checkbox"
                checked={planningParams.meetFriends || false}
                onChange={(e) =>
                  handleParameterChange("meetFriends", e.target.checked)
                }
              />
              <span>Meet friends</span>
            </label>
          </div>
        );

      case "scheduleOptimization":
        return (
          <div className="space-y-4">
            <Select
              value={planningParams.activityType || "lunch"}
              onValueChange={(value) =>
                handleParameterChange("activityType", value)
              }
              options={[
                { value: "lunch", label: "Lunch" },
                { value: "meeting", label: "Meeting" },
                { value: "appointment", label: "Appointment" },
                { value: "break", label: "Break" }
              ]}
              placeholder="Activity Type"
            />
            <Input
              placeholder="Duration (minutes)"
              type="number"
              value={planningParams.duration || ""}
              onChange={(e) =>
                handleParameterChange(
                  "duration",
                  parseInt(e.target.value) || 60
                )
              }
            />
            <Input
              placeholder="Location (optional)"
              value={planningParams.location || ""}
              onChange={(e) =>
                handleParameterChange("location", e.target.value)
              }
            />
          </div>
        );

      default:
        return null;
    }
  };

  const formatTime = (isoString: string) => {
    return new Date(isoString).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit"
    });
  };

  const formatDuration = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
  };

  return (
    <div className="planning-interface p-6 max-w-6xl mx-auto">
      <h1 className="text-3xl font-bold mb-6">Planning Agent</h1>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Planning Form */}
        <Card className="p-6">
          <h2 className="text-xl font-semibold mb-4">Create a Plan</h2>

          <div className="space-y-4">
            <Select
              value={selectedScenario}
              onValueChange={setSelectedScenario}
              options={scenarios.map((s) => ({ value: s.id, label: s.name }))}
              placeholder="Select a scenario"
            />

            {selectedScenario && (
              <>
                <p className="text-sm text-gray-600">
                  {
                    scenarios.find((s) => s.id === selectedScenario)
                      ?.description
                  }
                </p>
                {renderScenarioParams()}
              </>
            )}

            <Button
              onClick={handleCreatePlan}
              disabled={!selectedScenario || isLoading}
              className="w-full"
            >
              {isLoading ? "Planning..." : "Create Plan"}
            </Button>
          </div>
        </Card>

        {/* Plan Results */}
        {planResult && (
          <Card className="p-6">
            <h2 className="text-xl font-semibold mb-4">Plan Results</h2>

            <div className="space-y-4">
              <div>
                <h3 className="font-medium">Summary</h3>
                <p className="text-sm text-gray-600">{planResult.summary}</p>
              </div>

              <div className="flex space-x-4 text-sm">
                <span>
                  <strong>Total Duration:</strong>{" "}
                  {formatDuration(planResult.totalDuration)}
                </span>
                <span>
                  <strong>Tasks:</strong> {planResult.schedule.length}
                </span>
                <span>
                  <strong>Critical Path:</strong>{" "}
                  {planResult.criticalPath.length} tasks
                </span>
              </div>

              {planResult.warnings.length > 0 && (
                <div>
                  <h3 className="font-medium text-orange-600">Warnings</h3>
                  <ul className="text-sm text-orange-600 list-disc list-inside">
                    {planResult.warnings.map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <h3 className="font-medium mb-2">Schedule</h3>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {planResult.schedule.map((task, index) => (
                    <div
                      key={task.id}
                      className={`p-3 rounded border ${task.isCriticalPath ? "border-red-200 bg-red-50" : "border-gray-200"}`}
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <div className="font-medium">{task.name}</div>
                          <div className="text-sm text-gray-600">
                            {formatTime(task.startTime)} -{" "}
                            {formatTime(task.endTime)} (
                            {formatDuration(task.duration)})
                          </div>
                          {task.location && (
                            <div className="text-xs text-gray-500">
                              📍 {task.location}
                            </div>
                          )}
                        </div>
                        <div className="text-right text-xs">
                          <div
                            className={`px-2 py-1 rounded ${task.isCriticalPath ? "bg-red-100 text-red-800" : "bg-gray-100 text-gray-800"}`}
                          >
                            {task.isCriticalPath
                              ? "Critical"
                              : `Slack: ${formatDuration(task.slack || 0)}`}
                          </div>
                          <div className="mt-1 text-gray-600">
                            Priority: {task.priority}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {planResult.recommendations.length > 0 && (
                <div>
                  <h3 className="font-medium">Recommendations</h3>
                  <ul className="text-sm text-gray-600 list-disc list-inside">
                    {planResult.recommendations.map((rec, index) => (
                      <li key={index}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
