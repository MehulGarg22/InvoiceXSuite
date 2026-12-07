import { LoadingScreen } from '../invoices/LoadingScreen';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './authContext';

export default function RouteGuard() {
  const { owner, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <LoadingScreen />;
  return owner ? <Outlet /> : <Navigate to="/" replace state={{ from: location.pathname }} />;
}
