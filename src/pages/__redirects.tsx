import type { Path } from '@/router';

import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '@/store';
import { logout } from '@/store/features/auth.slice';
import { isAccessTokenExpired } from '@/utils/jwt';

const AUTH: Path[] = ['/login'];

export const Redirects: React.FC<React.PropsWithChildren> = ({ children }) => {
  const location = useLocation();
  const dispatch = useAppDispatch();
  const auth = useAppSelector((state) => state.auth);

  const hasToken = !!auth?.data?.accessToken;
  const tokenExpired =
    hasToken &&
    isAccessTokenExpired(
      auth?.data?.accessToken,
      auth?.data?.accessTokenExpireDate,
    );

  useEffect(() => {
    if (tokenExpired) {
      dispatch(logout());
    }
  }, [tokenExpired, dispatch]);

  const isLoggedIn = hasToken && !tokenExpired;

  const authenticatedOnPublicPath =
    isLoggedIn && AUTH.includes(location.pathname as Path);
  const unAuthenticatedOnPrivatePath =
    !isLoggedIn && !AUTH.includes(location.pathname as Path);

  if (authenticatedOnPublicPath) return <Navigate to="/istifadeciler" replace />;
  if (unAuthenticatedOnPrivatePath) return <Navigate to="/login" replace />;

  return children;
};
