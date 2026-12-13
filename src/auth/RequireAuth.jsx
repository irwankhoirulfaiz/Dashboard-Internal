import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthProvider.jsx';
import AuthOverlay from '../components/AuthOverlay.jsx';

export default function RequireAuth({ children }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <AuthOverlay />;
  if (status === 'out') {
    const redirect = location.pathname + location.search + location.hash;
    return <Navigate to={'/login?redirect=' + encodeURIComponent(redirect)} replace />;
  }
  return children;
}
