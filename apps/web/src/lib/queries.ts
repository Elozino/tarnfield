import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type Account,
  type QueueItem,
  type QueueView,
  type RecordCheck,
  type RecordEntry,
  type RulesView,
  type SampleView,
  type Session,
  type SubmissionDetail,
  SubmissionStatus,
} from '@tarnfield/shared';
import { api, ApiError } from './api';

export const sessionQuery = queryOptions({
  queryKey: ['session'],
  queryFn: () => api.get<Session>('session'),
  staleTime: 60_000,
});
export const peopleQuery = queryOptions({
  queryKey: ['people'],
  queryFn: () => api.get<Account[]>('people'),
});
export const queueQuery = queryOptions({
  queryKey: ['submissions'],
  queryFn: () => api.get<QueueView>('submissions'),
  // A page that never loaded waits for “Try again”, so it does not flicker.
  refetchInterval: ({ state }) => state.data && 3000,
});
export const allFilesQuery = queryOptions({
  queryKey: ['submissions', 'all'],
  queryFn: () => api.get<QueueItem[]>('submissions/all'),
  refetchInterval: ({ state }) => state.data && 3000,
});
export const submissionQuery = (id: string) =>
  queryOptions({
    queryKey: ['submissions', id],
    queryFn: () => api.get<SubmissionDetail>(`submissions/${id}`),
    refetchInterval: ({ state }) =>
      state.data && (state.data.status === SubmissionStatus.preparing ? 1500 : 15_000),
  });
export const samplesQuery = queryOptions({
  queryKey: ['samples'],
  queryFn: () => api.get<SampleView[]>('samples'),
});
export const rulesQuery = queryOptions({
  queryKey: ['rules'],
  queryFn: () => api.get<RulesView>('rules'),
});
export const recordsQuery = (search: string) =>
  queryOptions({
    queryKey: ['records', search],
    queryFn: () => api.get<RecordEntry[]>(`records?q=${encodeURIComponent(search)}`),
    placeholderData: (previous: RecordEntry[] | undefined) => previous,
  });
export const recordCheckQuery = queryOptions({
  queryKey: ['record-check'],
  queryFn: () => api.get<RecordCheck>('records/check'),
});

/** A change on the server, after which everything on screen is read again. */
export function useAction<Input = void, Result = void>(
  mutationFn: (input: Input) => Promise<Result>,
  onDone?: (result: Result) => void,
) {
  const client = useQueryClient();
  return useMutation<Result, Error, Input>({
    mutationFn,
    onSuccess: async (result) => {
      await client.invalidateQueries();
      onDone?.(result);
    },
    // With no answer, the page may already be out of date: show what the server has.
    onError: (error) => {
      if (error instanceof ApiError && error.status === 0) void client.invalidateQueries();
    },
  });
}
