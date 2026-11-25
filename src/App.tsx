import { Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { useStore } from './data/store'
import CampaignPage from './pages/CampaignPage'
import Dashboard from './pages/Dashboard'
import Explore from './pages/Explore'
import HowItWorks from './pages/HowItWorks'
import Landing from './pages/Landing'
import Ledger from './pages/Ledger'
import NewPool from './pages/NewPool'
import NotFound from './pages/NotFound'
import PoolPage from './pages/PoolPage'
import Pools from './pages/Pools'
import SignIn from './pages/SignIn'
import StartCampaign from './pages/StartCampaign'

export default function App() {
  const { data, error, refresh } = useStore()

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center px-6 text-center">
        {error ? (
          <div>
            <div className="font-serif text-2xl">Couldn’t load data</div>
            <p className="mt-2 max-w-md text-sm text-ink-2">{error}</p>
            <button className="mt-4 text-sm underline" onClick={() => refresh()}>
              Try again
            </button>
          </div>
        ) : (
          <div className="text-sm text-ink-3">Loading…</div>
        )}
      </div>
    )
  }

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/explore" element={<Explore />} />
        <Route path="/c/:slug" element={<CampaignPage />} />
        <Route path="/start" element={<StartCampaign />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/pools" element={<Pools />} />
        <Route path="/pools/new" element={<NewPool />} />
        <Route path="/pools/:id" element={<PoolPage />} />
        <Route path="/ledger" element={<Ledger />} />
        <Route path="/how-it-works" element={<HowItWorks />} />
        <Route path="/signin" element={<SignIn />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  )
}
