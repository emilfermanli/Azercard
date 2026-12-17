import type { Path } from '@/router';

import { useEffect } from 'react';
import { useStore } from 'react-redux';
import { Navigate, useLocation } from 'react-router-dom';
import { LoadingSpinner } from '@/components';
import { type RootState, useAppDispatch, useAppSelector } from '@/store';
import { logout } from '@/store/features/auth.slice';
import { handleSessionExpired, refreshAccessToken } from '@/utils/fetchBaseQuery';
import { getAccessTokenRemainingMs, isAccessTokenExpired } from '@/utils/jwt';

const AUTH: Path[] = ['/login'];

export const Redirects: React.FC<React.PropsWithChildren> = ({ children }) => {
  const location = useLocation();
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const auth = useAppSelector((state) => state.auth);

  const accessToken = auth?.data?.accessToken;
  const expireDate = auth?.data?.accessTokenExpireDate;
  const hasToken = !!accessToken;
  const hasRefreshToken = !!auth?.data?.refreshToken;
  const tokenExpired =
    hasToken && isAccessTokenExpired(accessToken, expireDate);

  useEffect(() => {
    if (!hasToken) return;

    if (tokenExpired) {
      if (hasRefreshToken) {
        void refreshAccessToken(dispatch, store.getState);
      } else {
        dispatch(logout());
      }
      return;
    }

    const ensureFresh = () => {
      const current = store.getState().auth?.data;
      if (!current?.accessToken) return;
      if (
        isAccessTokenExpired(
          current.accessToken,
          current.accessTokenExpireDate,
          35,
        )
      ) {
        if (current.refreshToken) {
          void refreshAccessToken(dispatch, store.getState);
        } else {
          handleSessionExpired(dispatch);
        }
      }
    };

    const remainingMs = getAccessTokenRemainingMs(accessToken, expireDate, 30);
    const timer =
      remainingMs !== null
        ? window.setTimeout(ensureFresh, Math.min(remainingMs, 2_147_483_647))
        : undefined;

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        ensureFresh();
      }
    };

    window.addEventListener('focus', ensureFresh);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
      window.removeEventListener('focus', ensureFresh);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [hasToken, hasRefreshToken, tokenExpired, accessToken, expireDate, dispatch, store]);

  const isPublicAuthPath = AUTH.includes(location.pathname as Path);

  if (hasToken && tokenExpired && hasRefreshToken && !isPublicAuthPath) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-slate-950 text-slate-300">
        <LoadingSpinner size="lg" className="text-slate-400" />
        <span className="text-sm font-medium">Sessiya yenilənir...</span>
      </div>
    );
  }

  const isLoggedIn = hasToken && !tokenExpired;

  const authenticatedOnPublicPath = isLoggedIn && isPublicAuthPath;
  const unAuthenticatedOnPrivatePath = !isLoggedIn && !isPublicAuthPath;

  if (authenticatedOnPublicPath) return <Navigate to="/istifadeciler" replace />;
  if (unAuthenticatedOnPrivatePath) return <Navigate to="/login" replace />;

  return children;
};
