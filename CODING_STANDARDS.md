
# ReelForge Coding Standards

## TypeScript
- strict mode enabled
- no any types
- zod validation at all boundaries

---

## Architecture
- feature-driven structure
- server components first
- shared schemas

---

## Security
- never expose secrets client-side
- encrypt refresh tokens
- use signed URLs

---

## AI Standards
- structured JSON outputs
- retry invalid generations
- prompt versioning

---

## FFmpeg Standards
- use child_process.spawn
- central wrapper utilities
- progress parsing mandatory

---

## Testing
- every worker must have unit tests
- queue retry paths tested
- mock external APIs
