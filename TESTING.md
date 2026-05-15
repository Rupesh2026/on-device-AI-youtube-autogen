
# ReelForge Testing Strategy

## Unit Tests
Framework:
- Vitest

Coverage:
- prompt validation
- schema validation
- FFmpeg wrappers
- upload logic
- queue orchestration

---

## Integration Tests
Test:
- Supabase integration
- BullMQ queues
- Redis connectivity
- YouTube uploads
- TTS pipeline

---

## E2E Tests
Framework:
- Playwright

Scenarios:
- onboarding
- channel creation
- video generation
- upload flow
- analytics dashboard

---

## Performance Tests
Measure:
- render speed
- memory usage
- GPU utilization
- upload throughput

---

## Reliability Tests
Validate:
- retry behavior
- resumable uploads
- crash recovery
- queue durability
