import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Layout } from './components/Layout';
import { LandingPage } from './pages/LandingPage';

const BrowseReportsPage = lazy(() =>
  import('./pages/BrowseReportsPage').then((m) => ({ default: m.BrowseReportsPage }))
);
const ReportItemPage = lazy(() =>
  import('./pages/ReportItemPage').then((m) => ({ default: m.ReportItemPage }))
);
const CasePortalPage = lazy(() =>
  import('./pages/CasePortalPage').then((m) => ({ default: m.CasePortalPage }))
);
const MatchDetailPage = lazy(() =>
  import('./pages/MatchDetailPage').then((m) => ({ default: m.MatchDetailPage }))
);
const VerificationPage = lazy(() =>
  import('./pages/VerificationPage').then((m) => ({ default: m.VerificationPage }))
);
const RecoveryPage = lazy(() =>
  import('./pages/RecoveryPage').then((m) => ({ default: m.RecoveryPage }))
);
const DemoPage = lazy(() =>
  import('./pages/DemoPage').then((m) => ({ default: m.DemoPage }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10000
    }
  }
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Layout>
          <Suspense
            fallback={
              <div className="max-w-6xl mx-auto p-8 text-sm text-slate-500">Loading view...</div>
            }
          >
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/browse" element={<BrowseReportsPage />} />
              <Route path="/report/lost" element={<ReportItemPage mode="lost" />} />
              <Route path="/report/found" element={<ReportItemPage mode="found" />} />
              <Route path="/cases/:id" element={<CasePortalPage />} />
              <Route path="/matches/:id" element={<MatchDetailPage />} />
              <Route path="/claims/:id" element={<VerificationPage />} />
              <Route path="/recovery/:id" element={<RecoveryPage />} />
              <Route path="/demo" element={<DemoPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </Layout>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
