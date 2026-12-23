import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Shell from './components/Shell.jsx';
import Login from './pages/Login.jsx';
import { Loading } from './components/ui.jsx';

const Home = lazy(() => import('./pages/Home.jsx'));
const Markets = lazy(() => import('./pages/Markets.jsx'));
const Chart = lazy(() => import('./pages/Chart.jsx'));
const Chain = lazy(() => import('./pages/Chain.jsx'));
const Builder = lazy(() => import('./pages/Builder.jsx'));
const Backtest = lazy(() => import('./pages/Backtest.jsx'));
const Results = lazy(() => import('./pages/Results.jsx'));
const Runs = lazy(() => import('./pages/Runs.jsx'));
const Portfolio = lazy(() => import('./pages/Portfolio.jsx'));
const TradingView = lazy(() => import('./pages/TradingView.jsx'));
const Forward = lazy(() => import('./pages/Forward.jsx'));
const Algo = lazy(() => import('./pages/Algo.jsx'));
const Paper = lazy(() => import('./pages/Paper.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));

export default function App() {
  const { user, ready } = useAuth();
  if (!ready) return <Loading />;
  if (!user) return <Login />;
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Home />} />
          <Route path="markets" element={<Markets />} />
          <Route path="chart/:id?" element={<Chart />} />
          <Route path="chain" element={<Chain />} />
          <Route path="builder" element={<Builder />} />
          <Route path="backtest" element={<Backtest />} />
          <Route path="backtest/:id" element={<Results />} />
          <Route path="runs" element={<Runs />} />
          <Route path="tradingview" element={<TradingView />} />
          <Route path="forward/:id?" element={<Forward />} />
        <Route path="algo/:id?" element={<Algo />} />
        <Route path="portfolio" element={<Portfolio />} />
          <Route path="paper" element={<Paper />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
