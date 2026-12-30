import '@fontsource-variable/figtree';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './app';
import { ApiError } from './lib/api';
import { sessionQuery } from './lib/queries';

const MAX_RETRIES = 2;
/** Someone whose session has ended is shown the sign-in page, not a page of errors. */
const onError = (error: Error) => {
  if (error instanceof ApiError && error.status === 401) {
    void queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey });
  }
};
const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: {
      retry: (failures, error) =>
        !(error instanceof ApiError && error.isRefusal) && failures < MAX_RETRIES,
    },
    // Offline, a change fails at once. The default holds it and sends it later, unseen.
    mutations: { networkMode: 'always' },
  },
});

const root = document.querySelector('#root');
if (!root) throw new Error('index.html has no #root element');
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
