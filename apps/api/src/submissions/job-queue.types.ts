/** `read` starts from the documents; `assess` reuses the last reading after a person's fix. */
export const JobKind = { read: 'read', assess: 'assess' } as const;
export type JobKind = (typeof JobKind)[keyof typeof JobKind];

export const JobStatus = {
  queued: 'queued',
  running: 'running',
  done: 'done',
  failed: 'failed',
} as const;
export type JobStatus = (typeof JobStatus)[keyof typeof JobStatus];
