import { Navigate } from 'react-router-dom'
import { Avatar, PageHeader } from '../components/ui'
import { useStore } from '../data/store'
import DonorDashboard from './dashboard/DonorDashboard'
import StudentDashboard from './dashboard/StudentDashboard'
import VerifierDashboard from './dashboard/VerifierDashboard'

const TITLES = { student: 'Your campaign', donor: 'Your impact', verifier: 'Review queue' } as const

export default function Dashboard() {
  const { me } = useStore()
  if (!me) return <Navigate to="/signin" replace />
  return (
    <>
      <PageHeader
        eyebrow={`${me.role} dashboard`}
        title={
          <span className="flex items-center gap-4">
            <Avatar profile={me} size={48} />
            {TITLES[me.role]}
          </span>
        }
      >
        Signed in as {me.displayName}.
      </PageHeader>
      <div className="mt-10">
        {me.role === 'student' && <StudentDashboard me={me} />}
        {me.role === 'donor' && <DonorDashboard me={me} />}
        {me.role === 'verifier' && <VerifierDashboard />}
      </div>
    </>
  )
}
