import { describe, it, expect } from 'vitest';
import { VideoJobSchema, JobStatusSchema } from '../index';

describe('Shared Schemas', () => {
  it('should validate a correct JobStatus', () => {
    expect(JobStatusSchema.safeParse('pending').success).toBe(true);
    expect(JobStatusSchema.safeParse('completed').success).toBe(true);
    expect(JobStatusSchema.safeParse('invalid').success).toBe(false);
  });

  it('should validate a correct VideoJob', () => {
    const validJob = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      user_id: 'user-123',
      status: 'pending' as const,
      topic: 'AI Agents',
    };
    const parsed = VideoJobSchema.parse(validJob);
    expect(parsed.id).toBe(validJob.id);
    expect(parsed.user_id).toBe(validJob.user_id);
    expect(parsed.status).toBe(validJob.status);
    expect(parsed.topic).toBe(validJob.topic);
  });

  it('should fail validation for invalid status', () => {
    const invalidJob = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      user_id: 'user-123',
      status: 'not-a-status',
      topic: 'AI Agents',
    };
    expect(VideoJobSchema.safeParse(invalidJob).success).toBe(false);
  });
});
