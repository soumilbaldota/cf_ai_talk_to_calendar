# Planning Agent System

This project now includes a comprehensive planning agent system with task scheduling algorithms and orchestrating agents. Here's what has been implemented:

## Core Components

### 1. Task Scheduling Algorithms (`src/planning/task-scheduler.ts`)

- **Kahn's Algorithm**: For topological sorting of tasks with dependencies
- **Critical Path Method (CPM)**: Finds critical paths and calculates slack times
- **Smart Task Scheduler**: Combines both algorithms with optimization features

### 2. Planning Scenarios (`src/planning/scenarios.ts`)

Pre-built scenarios for common planning needs:

- **Generic Trip Planning**: Complete trip planning between any two locations with customizable transport modes, activities, and transfers
- **Flexible Commute Planning**: Daily commute planning between any home and work/school location with schedule integration
- **Flight Planning**: Comprehensive flight travel with check-in, security, and arrival procedures
- **Concert Planning**: Event attendance with dinner, meeting friends, and merchandise shopping
- **Schedule Optimization**: Finding optimal time slots for meetings, lunch, or other activities

### 3. Planning Agent (`src/planning/planning-agent.ts`)

A Durable Object agent that:

- Processes planning requests using scenarios
- Applies constraints and optimizations
- Generates AI-powered summaries and recommendations
- Handles both HTTP and WebSocket connections
- Maintains planning history and user preferences

### 4. Planning Tools (`src/planning/planning-tools.ts`)

AI tools integrated with the chat agent:

- **createScenarioPlan**: Create plans for predefined scenarios
- **analyzeScheduleConflicts**: Find conflicts and gaps in schedules
- **calculateCriticalPath**: Compute critical paths and slack times
- **findOptimalTimeSlot**: Find best time slots for new activities

## Usage Examples

### 1. Generic Trip Planning

```javascript
// Plan any trip between two locations
{
  scenario: 'tripPlanning',
  parameters: {
    origin: 'Queens, NY',
    destination: 'Weehawken, NJ',
    transportMode: 'public', // 'driving', 'public', 'mixed'
    activities: ['Visit Waterfront', 'Local Restaurant'],
    estimatedTravelTime: 90, // minutes
    requiresTransfers: true,
    transferLocations: ['Manhattan']
  },
  constraints: {
    startTime: '2025-09-26T08:00:00Z',
    travelBuffer: 20 // extra minutes between location changes
  }
}
```

### 2. Flexible Commute Planning

```javascript
// Daily commute between any locations
{
  scenario: 'commute',
  parameters: {
    homeLocation: 'Brooklyn',
    workLocation: 'Manhattan Financial District',
    institutionName: 'XYZ Corporation', // or university name
    commuteMode: 'mixed',
    estimatedCommuteTime: 45,
    workSchedule: {
      startTime: '09:00',
      endTime: '17:30'
    },
    meetingsOrEvents: [
      { name: 'Team standup', duration: 30 },
      { name: 'Client meeting', duration: 90, location: 'Conference Room A' }
    ]
  }
}
```

### 3. Flight Planning

```javascript
// International flight planning
{
  scenario: 'flightPlanning',
  parameters: {
    origin: 'New York',
    destination: 'London',
    isInternational: true,
    checkedBags: true,
    airportArrivalBuffer: 180 // 3 hours for international
  }
}
```

### 4. Schedule Optimization

```javascript
// Find time for lunch meeting
{
  scenario: 'scheduleOptimization',
  parameters: {
    activityType: 'lunch',
    duration: 90,
    location: 'Downtown Restaurant',
    participants: ['John', 'Sarah'],
    priority: 7
  }
}
```

## Key Features

### Critical Path Analysis

- Identifies tasks that cannot be delayed without affecting the overall schedule
- Calculates slack time for non-critical tasks
- Highlights bottlenecks and optimization opportunities

### Smart Scheduling

- Respects working hours and break times
- Adds travel buffers between location changes
- Handles dependencies and priorities
- Provides deadline warnings

### AI Integration

- Natural language planning requests
- Automatic scenario parameter extraction
- Intelligent summaries and recommendations
- Context-aware optimizations

### Constraint Handling

- Working hours enforcement
- Travel time considerations
- Break and buffer time management
- Deadline compliance checking

## API Endpoints

### Planning Agent Routes

- `POST /agents/planning/plan` - Create a new plan
- `GET /agents/planning/scenarios` - List available scenarios
- `GET /agents/planning/plans` - Get current plans and history
- `POST /agents/planning/optimize` - Optimize existing plan
- `POST /agents/planning/chat` - Natural language planning

### Example API Call

```bash
curl -X POST http://localhost:8787/agents/planning/plan \
  -H "Content-Type: application/json" \
  -d '{
    "scenario": "tripPlanning",
    "parameters": {
      "origin": "Brooklyn",
      "destination": "Jersey City",
      "transportMode": "public",
      "activities": ["Waterfront Walk", "Local Lunch"],
      "estimatedTravelTime": 75
    },
    "constraints": {
      "startTime": "2025-09-26T08:00:00Z",
      "workingHours": {"start": 8, "end": 18},
      "travelBuffer": 15
    }
  }'
```

## Chat Integration

The planning tools are integrated with the main chat agent, so users can make natural language requests like:

- "Plan a trip from Brooklyn to Jersey City tomorrow morning"
- "Help me schedule my commute from home to my office with two meetings"
- "I need to fly to London next week, plan my airport schedule"
- "Find me time on my schedule to fit in lunch with my team this week"

## Development

### Running the System

1. **Start the development server**:

   ```bash
   npm run start
   ```

2. **Deploy to Cloudflare**:
   ```bash
   npm run deploy
   ```

### Testing Planning Scenarios

You can test the planning functionality through:

1. The chat interface with natural language
2. Direct API calls to the planning agent
3. Using the planning tools within the AI chat

### Extending Scenarios

To add new scenarios:

1. Create a new scenario in `src/planning/scenarios.ts`
2. Define the task generation logic
3. Add it to the `planningScenarios` export
4. Update the planning agent to handle the new scenario

## Architecture

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   Chat Agent    │───▶│ Planning Tools   │───▶│ Task Scheduler  │
└─────────────────┘    └──────────────────┘    └─────────────────┘
                                │                        │
                                ▼                        ▼
                       ┌──────────────────┐    ┌─────────────────┐
                       │ Planning Agent   │    │   Scenarios     │
                       └──────────────────┘    └─────────────────┘
                                │                        │
                                ▼                        ▼
                       ┌──────────────────┐    ┌─────────────────┐
                       │  Durable Object  │    │ Algorithm Engine│
                       │     Storage      │    │ (CPM + Kahn's)  │
                       └──────────────────┘    └─────────────────┘
```

## Algorithm Details

### Critical Path Method (CPM)

- **Forward Pass**: Calculate earliest start/finish times
- **Backward Pass**: Calculate latest start/finish times
- **Slack Calculation**: Latest Start - Earliest Start
- **Critical Path**: Tasks with zero slack

### Kahn's Algorithm (Topological Sort)

- Identifies task execution order respecting dependencies
- Detects circular dependencies
- Ensures proper task sequencing

### Smart Scheduling Optimizations

- Resource conflict detection
- Travel time optimization
- Working hours compliance
- Priority-based scheduling
- Deadline management

This system provides a robust foundation for intelligent planning and scheduling across various scenarios while maintaining flexibility for custom use cases.
