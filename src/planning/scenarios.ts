/**
 * Planning scenarios and templates for common planning tasks
 */

import type { Task } from "./task-scheduler";

export interface PlanningScenario {
  id: string;
  name: string;
  description: string;
  generateTasks: (params: any) => Task[];
}

/**
 * Generic trip planning between any two locations
 */
export const tripPlanningScenario: PlanningScenario = {
  id: "trip-planning",
  name: "Trip Planning",
  description:
    "Plan a trip between any two locations including travel time, preparation, and activities",
  generateTasks: (params: {
    origin: string;
    destination: string;
    departureTime?: Date;
    purpose?: string;
    transportMode?: "driving" | "public" | "mixed";
    activities?: string[];
    estimatedTravelTime?: number; // minutes
    requiresTransfers?: boolean;
    transferLocations?: string[];
  }) => {
    if (!params.origin || !params.destination) {
      throw new Error("Origin and destination are required for trip planning");
    }

    const estimatedTravelTime =
      params.estimatedTravelTime ||
      (params.transportMode === "driving" ? 45 : 60); // Default estimates

    const tasks: Task[] = [
      {
        id: "trip-preparation",
        name: "Prepare for trip",
        duration: 30,
        dependencies: [],
        priority: 8,
        type: "preparation",
        location: params.origin,
        metadata: { category: "preparation", purpose: params.purpose }
      },
      {
        id: "check-route-conditions",
        name: "Check route and traffic conditions",
        duration: 10,
        dependencies: [],
        priority: 7,
        type: "preparation",
        location: params.origin,
        metadata: { category: "planning", transportMode: params.transportMode }
      }
    ];

    // Handle direct travel vs transfers
    if (
      params.requiresTransfers &&
      params.transferLocations &&
      params.transferLocations.length > 0
    ) {
      let previousTaskId = "check-route-conditions";

      // Create segments for each transfer
      params.transferLocations.forEach((transferLocation, index) => {
        const isFirstSegment = index === 0;
        const isLastSegment = index === params.transferLocations!.length - 1;

        const segmentOrigin = isFirstSegment
          ? params.origin
          : params.transferLocations![index - 1];
        const segmentDestination = isLastSegment
          ? params.destination
          : transferLocation;

        const segmentId = `travel-segment-${index + 1}`;
        const segmentDuration = Math.round(
          estimatedTravelTime / (params.transferLocations!.length + 1)
        );

        tasks.push({
          id: segmentId,
          name: `Travel from ${segmentOrigin} to ${segmentDestination}`,
          duration: segmentDuration,
          dependencies: isFirstSegment
            ? ["trip-preparation", "check-route-conditions"]
            : [previousTaskId],
          priority: 10,
          location: "Transit",
          type: "travel",
          metadata: {
            from: segmentOrigin,
            to: segmentDestination,
            mode: params.transportMode || "mixed",
            segmentNumber: index + 1
          }
        });

        // Add transfer wait time if not the last segment
        if (!isLastSegment) {
          const transferId = `transfer-wait-${index + 1}`;
          tasks.push({
            id: transferId,
            name: `Transfer at ${transferLocation}`,
            duration: 10,
            dependencies: [segmentId],
            priority: 9,
            location: transferLocation,
            type: "travel",
            metadata: { category: "transfer", location: transferLocation }
          });
          previousTaskId = transferId;
        } else {
          previousTaskId = segmentId;
        }
      });
    } else {
      // Direct travel
      tasks.push({
        id: "direct-travel",
        name: `Travel from ${params.origin} to ${params.destination}`,
        duration: estimatedTravelTime,
        dependencies: ["trip-preparation", "check-route-conditions"],
        priority: 10,
        location: "Transit",
        type: "travel",
        metadata: {
          from: params.origin,
          to: params.destination,
          mode: params.transportMode || "mixed"
        }
      });
    }

    // Add activity tasks if specified
    if (params.activities && params.activities.length > 0) {
      const travelTaskId = params.requiresTransfers
        ? `travel-segment-${params.transferLocations?.length || 1}`
        : "direct-travel";

      params.activities.forEach((activity, index) => {
        tasks.push({
          id: `activity-${index + 1}`,
          name: activity,
          duration: 120, // Default 2 hours per activity
          dependencies: index === 0 ? [travelTaskId] : [`activity-${index}`],
          priority: 6,
          location: params.destination,
          type: "event",
          metadata: { category: "activity", activityName: activity }
        });
      });

      // Add return journey
      const lastActivityId = `activity-${params.activities.length}`;

      if (
        params.requiresTransfers &&
        params.transferLocations &&
        params.transferLocations.length > 0
      ) {
        // Return journey with transfers (reverse order)
        let previousReturnTaskId = lastActivityId;
        const reverseTransfers = [...params.transferLocations].reverse();

        reverseTransfers.forEach((transferLocation, index) => {
          const isFirstReturnSegment = index === 0;
          const isLastReturnSegment = index === reverseTransfers.length - 1;

          const segmentOrigin = isFirstReturnSegment
            ? params.destination
            : reverseTransfers[index - 1];
          const segmentDestination = isLastReturnSegment
            ? params.origin
            : transferLocation;

          const returnSegmentId = `return-segment-${index + 1}`;
          const segmentDuration = Math.round(
            estimatedTravelTime / (reverseTransfers.length + 1)
          );

          tasks.push({
            id: returnSegmentId,
            name: `Return from ${segmentOrigin} to ${segmentDestination}`,
            duration: segmentDuration,
            dependencies: [previousReturnTaskId],
            priority: 9,
            location: "Transit",
            type: "travel",
            metadata: {
              from: segmentOrigin,
              to: segmentDestination,
              mode: params.transportMode || "mixed",
              returnSegment: true
            }
          });

          // Add transfer wait time if not the last return segment
          if (!isLastReturnSegment) {
            const returnTransferId = `return-transfer-${index + 1}`;
            tasks.push({
              id: returnTransferId,
              name: `Transfer at ${transferLocation} (return)`,
              duration: 10,
              dependencies: [returnSegmentId],
              priority: 8,
              location: transferLocation,
              type: "travel",
              metadata: {
                category: "return-transfer",
                location: transferLocation
              }
            });
            previousReturnTaskId = returnTransferId;
          } else {
            previousReturnTaskId = returnSegmentId;
          }
        });
      } else {
        // Direct return journey
        tasks.push({
          id: "return-journey",
          name: `Return from ${params.destination} to ${params.origin}`,
          duration: estimatedTravelTime,
          dependencies: [lastActivityId],
          priority: 9,
          location: "Transit",
          type: "travel",
          metadata: {
            from: params.destination,
            to: params.origin,
            mode: params.transportMode || "mixed",
            returnJourney: true
          }
        });
      }
    }

    return tasks;
  }
};

/**
 * Generic commute planning between any home and work/school location
 */
export const commuteScenario: PlanningScenario = {
  id: "commute-planning",
  name: "Commute Planning",
  description:
    "Daily commute planning between home and work/school with schedule integration",
  generateTasks: (params: {
    homeLocation: string;
    workLocation: string;
    institutionName?: string;
    commuteMode?: "driving" | "public" | "mixed";
    estimatedCommuteTime?: number; // minutes each way
    classSchedule?: {
      time: string;
      duration: number;
      subject: string;
      location?: string;
    }[];
    workSchedule?: {
      startTime: string;
      endTime: string;
      breaks?: { time: string; duration: number }[];
    };
    studyTime?: number;
    meetingsOrEvents?: { name: string; duration: number; location?: string }[];
  }) => {
    if (!params.homeLocation || !params.workLocation) {
      throw new Error(
        "Home and work/school locations are required for commute planning"
      );
    }

    const commuteTime =
      params.estimatedCommuteTime ||
      (params.commuteMode === "driving" ? 25 : 35); // Default estimates

    const workLocationName = params.institutionName || params.workLocation;

    const tasks: Task[] = [
      {
        id: "morning-preparation",
        name: "Morning preparation",
        duration: 45,
        dependencies: [],
        priority: 8,
        type: "preparation",
        location: params.homeLocation,
        metadata: { category: "daily-routine" }
      },
      {
        id: "commute-to-work",
        name: `Commute to ${workLocationName}`,
        duration: commuteTime,
        dependencies: ["morning-preparation"],
        priority: 10,
        location: "Transit",
        type: "travel",
        metadata: {
          from: params.homeLocation,
          to: params.workLocation,
          mode: params.commuteMode || "mixed",
          institutionName: params.institutionName
        }
      }
    ];

    // Handle class schedule or work schedule
    if (params.classSchedule && params.classSchedule.length > 0) {
      let previousTaskId = "commute-to-work";

      params.classSchedule.forEach((cls, index) => {
        const classId = `class-${index + 1}`;
        const classLocation = cls.location || workLocationName;

        tasks.push({
          id: classId,
          name: `${cls.subject} class`,
          duration: cls.duration,
          dependencies: [previousTaskId],
          priority: 10,
          location: classLocation,
          type: "event",
          metadata: {
            category: "academic",
            subject: cls.subject,
            scheduledTime: cls.time,
            location: classLocation
          }
        });
        previousTaskId = classId;

        // Add buffer time between classes
        if (index < (params.classSchedule?.length || 0) - 1) {
          const bufferId = `class-buffer-${index + 1}`;
          tasks.push({
            id: bufferId,
            name: "Break between classes",
            duration: 15,
            dependencies: [classId],
            priority: 5,
            location: workLocationName,
            type: "personal",
            metadata: { category: "break" }
          });
          previousTaskId = bufferId;
        }
      });
    } else if (params.workSchedule) {
      // Handle work schedule
      const workDay = {
        id: "work-day",
        name: `Work day at ${workLocationName}`,
        duration: 480, // Default 8 hours, can be calculated from schedule
        dependencies: ["commute-to-work"],
        priority: 10,
        location: params.workLocation,
        type: "event" as const,
        metadata: {
          category: "work",
          startTime: params.workSchedule.startTime,
          endTime: params.workSchedule.endTime
        }
      };
      tasks.push(workDay);
    }

    // Add meetings or events
    if (params.meetingsOrEvents && params.meetingsOrEvents.length > 0) {
      const lastMainTaskId = tasks[tasks.length - 1]?.id || "commute-to-work";

      params.meetingsOrEvents.forEach((meeting, index) => {
        const meetingId = `meeting-${index + 1}`;
        tasks.push({
          id: meetingId,
          name: meeting.name,
          duration: meeting.duration,
          dependencies: index === 0 ? [lastMainTaskId] : [`meeting-${index}`],
          priority: 8,
          location: meeting.location || workLocationName,
          type: "meeting",
          metadata: { category: "meeting", meetingName: meeting.name }
        });
      });
    }

    // Add study time if specified (for academic settings)
    if (params.studyTime && params.studyTime > 0) {
      const lastDep = tasks[tasks.length - 1]?.id || "commute-to-work";
      tasks.push({
        id: "study-session",
        name: "Study session",
        duration: params.studyTime,
        dependencies: [lastDep],
        priority: 7,
        location: `${workLocationName} Library`,
        type: "personal",
        metadata: { category: "academic" }
      });
    }

    // Add return commute
    const finalDep = tasks[tasks.length - 1]?.id || "commute-to-work";
    tasks.push({
      id: "return-commute",
      name: `Return commute to ${params.homeLocation}`,
      duration: commuteTime + 5, // Usually slightly longer in evening
      dependencies: [finalDep],
      priority: 8,
      location: "Transit",
      type: "travel",
      metadata: {
        from: params.workLocation,
        to: params.homeLocation,
        mode: params.commuteMode || "mixed",
        returnCommute: true
      }
    });

    return tasks;
  }
};

/**
 * Flight planning scenario
 */
export const flightPlanningScenario: PlanningScenario = {
  id: "flight-planning",
  name: "Flight Planning",
  description:
    "Complete flight travel planning including preparation, airport, and arrival",
  generateTasks: (params: {
    origin: string;
    destination: string;
    flightTime?: string;
    isInternational?: boolean;
    checkedBags?: boolean;
    airportArrivalBuffer?: number; // minutes before flight
  }) => {
    const isInternational = params.isInternational || false;

    const tasks: Task[] = [
      {
        id: "pack-luggage",
        name: "Pack luggage and prepare documents",
        duration: 60,
        dependencies: [],
        priority: 8,
        type: "preparation",
        metadata: {
          category: "preparation",
          international: isInternational
        }
      },
      {
        id: "check-flight-status",
        name: "Check flight status and gate information",
        duration: 10,
        dependencies: [],
        priority: 7,
        type: "preparation",
        metadata: { category: "planning" }
      },
      {
        id: "travel-to-airport",
        name: `Travel to airport from ${params.origin}`,
        duration: 60, // Default, should be customized based on location
        dependencies: ["pack-luggage", "check-flight-status"],
        priority: 10,
        location: "Transit",
        type: "travel",
        metadata: {
          from: params.origin,
          to: "Airport",
          mode: "mixed"
        }
      },
      {
        id: "airport-checkin",
        name: "Airport check-in and bag drop",
        duration: params.checkedBags ? 30 : 15,
        dependencies: ["travel-to-airport"],
        priority: 10,
        location: "Airport",
        type: "preparation",
        metadata: {
          category: "airport-process",
          checkedBags: params.checkedBags
        }
      },
      {
        id: "security-screening",
        name: "Security screening",
        duration: isInternational ? 45 : 30,
        dependencies: ["airport-checkin"],
        priority: 10,
        location: "Airport",
        type: "preparation",
        metadata: {
          category: "airport-process",
          international: isInternational
        }
      }
    ];

    // Add immigration if international
    if (isInternational) {
      tasks.push({
        id: "immigration-departure",
        name: "Departure immigration",
        duration: 20,
        dependencies: ["security-screening"],
        priority: 10,
        location: "Airport",
        type: "preparation",
        metadata: { category: "airport-process" }
      });
    }

    // Add boarding and flight
    const boardingDep = isInternational
      ? "immigration-departure"
      : "security-screening";
    tasks.push(
      {
        id: "wait-at-gate",
        name: "Wait at departure gate",
        duration: 30,
        dependencies: [boardingDep],
        priority: 6,
        location: "Airport Gate",
        type: "personal",
        metadata: { category: "waiting" }
      },
      {
        id: "board-flight",
        name: "Board flight",
        duration: 30,
        dependencies: ["wait-at-gate"],
        priority: 10,
        location: "Aircraft",
        type: "travel",
        metadata: { category: "flight" }
      },
      {
        id: "flight",
        name: `Flight to ${params.destination}`,
        duration: 180, // Default 3 hours, should be customized
        dependencies: ["board-flight"],
        priority: 10,
        location: "Aircraft",
        type: "travel",
        metadata: {
          category: "flight",
          destination: params.destination
        }
      }
    );

    // Add arrival tasks
    tasks.push({
      id: "disembark",
      name: "Disembark and collect belongings",
      duration: 15,
      dependencies: ["flight"],
      priority: 8,
      location: "Airport",
      type: "preparation",
      metadata: { category: "arrival" }
    });

    if (isInternational) {
      tasks.push({
        id: "immigration-arrival",
        name: "Arrival immigration",
        duration: 30,
        dependencies: ["disembark"],
        priority: 10,
        location: "Airport",
        type: "preparation",
        metadata: { category: "airport-process" }
      });
    }

    const baggageDep = isInternational ? "immigration-arrival" : "disembark";
    if (params.checkedBags) {
      tasks.push({
        id: "baggage-claim",
        name: "Baggage claim",
        duration: 20,
        dependencies: [baggageDep],
        priority: 8,
        location: "Airport",
        type: "preparation",
        metadata: { category: "airport-process" }
      });
    }

    const finalDep = params.checkedBags ? "baggage-claim" : baggageDep;
    tasks.push({
      id: "exit-airport",
      name: `Exit airport and travel to ${params.destination}`,
      duration: 45,
      dependencies: [finalDep],
      priority: 8,
      location: "Transit",
      type: "travel",
      metadata: {
        from: "Airport",
        to: params.destination,
        mode: "mixed"
      }
    });

    return tasks;
  }
};

/**
 * Concert planning scenario
 */
export const concertPlanningScenario: PlanningScenario = {
  id: "concert-planning",
  name: "Concert Planning",
  description:
    "Plan attendance at a concert including preparation, travel, and event",
  generateTasks: (params: {
    venue: string;
    artist: string;
    concertTime?: string;
    hasDinner?: boolean;
    meetFriends?: boolean;
    merchandiseShopping?: boolean;
  }) => {
    const tasks: Task[] = [
      {
        id: "prepare-for-concert",
        name: "Get ready for concert",
        duration: 45,
        dependencies: [],
        priority: 7,
        type: "preparation",
        metadata: { category: "preparation" }
      },
      {
        id: "check-venue-details",
        name: "Check venue details and entry requirements",
        duration: 10,
        dependencies: [],
        priority: 8,
        type: "preparation",
        metadata: { category: "planning" }
      }
    ];

    // Pre-concert dinner
    if (params.hasDinner) {
      tasks.push({
        id: "pre-concert-dinner",
        name: "Pre-concert dinner",
        duration: 90,
        dependencies: ["prepare-for-concert"],
        priority: 6,
        location: "Restaurant",
        type: "personal",
        metadata: { category: "dining" }
      });
    }

    // Travel to venue
    const travelDep = params.hasDinner
      ? "pre-concert-dinner"
      : "prepare-for-concert";
    tasks.push({
      id: "travel-to-venue",
      name: `Travel to ${params.venue}`,
      duration: 45,
      dependencies: [travelDep, "check-venue-details"],
      priority: 9,
      location: "Transit",
      type: "travel",
      metadata: {
        destination: params.venue,
        mode: "mixed"
      }
    });

    // Meet friends
    if (params.meetFriends) {
      tasks.push({
        id: "meet-friends",
        name: "Meet up with friends",
        duration: 30,
        dependencies: ["travel-to-venue"],
        priority: 7,
        location: params.venue,
        type: "personal",
        metadata: { category: "social" }
      });
    }

    // Merchandise shopping
    if (params.merchandiseShopping) {
      const merchDep = params.meetFriends ? "meet-friends" : "travel-to-venue";
      tasks.push({
        id: "buy-merchandise",
        name: "Buy concert merchandise",
        duration: 20,
        dependencies: [merchDep],
        priority: 4,
        location: params.venue,
        type: "personal",
        metadata: { category: "shopping" }
      });
    }

    // Concert itself
    let concertDeps = ["travel-to-venue"];
    if (params.meetFriends) concertDeps.push("meet-friends");
    if (params.merchandiseShopping) concertDeps.push("buy-merchandise");

    tasks.push(
      {
        id: "find-seats-wait",
        name: "Find seats and wait for show to start",
        duration: 30,
        dependencies: concertDeps,
        priority: 8,
        location: params.venue,
        type: "personal",
        metadata: { category: "waiting" }
      },
      {
        id: "enjoy-concert",
        name: `Enjoy ${params.artist} concert`,
        duration: 150, // Default 2.5 hours
        dependencies: ["find-seats-wait"],
        priority: 10,
        location: params.venue,
        type: "event",
        metadata: {
          category: "entertainment",
          artist: params.artist
        }
      },
      {
        id: "exit-venue",
        name: "Exit venue and travel home",
        duration: 60,
        dependencies: ["enjoy-concert"],
        priority: 8,
        location: "Transit",
        type: "travel",
        metadata: {
          from: params.venue,
          mode: "mixed"
        }
      }
    );

    return tasks;
  }
};

/**
 * Schedule optimization scenario - finding time slots
 */
export const scheduleOptimizationScenario: PlanningScenario = {
  id: "schedule-optimization",
  name: "Schedule Optimization",
  description:
    "Find optimal time slots for meetings, lunch, or other activities in existing schedule",
  generateTasks: (params: {
    activityType: "lunch" | "meeting" | "appointment" | "break";
    duration: number;
    preferredTimes?: string[];
    location?: string;
    participants?: string[];
    priority?: number;
    constraints?: {
      mustBeAfter?: string; // task ID or time
      mustBeBefore?: string; // task ID or time
      noConflictsWith?: string[]; // task IDs
    };
  }) => {
    const tasks: Task[] = [
      {
        id: "analyze-schedule",
        name: "Analyze current schedule for availability",
        duration: 5,
        dependencies: [],
        priority: 8,
        type: "preparation",
        metadata: {
          category: "planning",
          activityType: params.activityType
        }
      },
      {
        id: `schedule-${params.activityType}`,
        name: `${params.activityType.charAt(0).toUpperCase() + params.activityType.slice(1)}${params.participants ? ` with ${params.participants.join(", ")}` : ""}`,
        duration: params.duration,
        dependencies: ["analyze-schedule"],
        priority: params.priority || 6,
        location: params.location,
        type: params.activityType === "lunch" ? "personal" : "meeting",
        metadata: {
          category: params.activityType,
          participants: params.participants,
          constraints: params.constraints,
          preferredTimes: params.preferredTimes
        }
      }
    ];

    // Add buffer time if it's a meeting
    if (
      params.activityType === "meeting" &&
      params.participants &&
      params.participants.length > 0
    ) {
      tasks.push({
        id: "meeting-prep",
        name: "Prepare for meeting",
        duration: 15,
        dependencies: [],
        priority: 7,
        type: "preparation",
        metadata: { category: "meeting-prep" }
      });

      // Update meeting dependencies
      tasks[1].dependencies = ["analyze-schedule", "meeting-prep"];
    }

    return tasks;
  }
};

export const planningScenarios = {
  tripPlanning: tripPlanningScenario,
  commute: commuteScenario,
  flightPlanning: flightPlanningScenario,
  concertPlanning: concertPlanningScenario,
  scheduleOptimization: scheduleOptimizationScenario
};

export type PlanningScenarioType = keyof typeof planningScenarios;
