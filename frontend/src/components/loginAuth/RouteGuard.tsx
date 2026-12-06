import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './authContext';

export default function RouteGuard() {
  const { owner, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <main className="shell" role="status">Opening InvoiceLedger…</main>;
  return owner ? <Outlet /> : <Navigate to="/" replace state={{ from: location.pathname }} />;
}
