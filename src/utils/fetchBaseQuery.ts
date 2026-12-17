import { toast } from '@/hooks/useToast';
import type { RootState } from '@/store';
import { login, logout } from '@/store/features/auth.slice';
import type { Auth } from '@/types/auth.type';
import { FRONTEND_CACHE_ENABLED } from '@/utils/cache-config';
import { isAccessTokenExpired } from '@/utils/jwt';
import {
  isAuthLoginApiResponse,
  mapAuthLoginApiResponseToAuth,
} from '@/utils/map-auth-login-response';
import {
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
  fetchBaseQuery,
} from '@reduxjs/toolkit/query';
import type { ThunkDispatch, UnknownAction } from '@reduxjs/toolkit';

type AnyDispatch = ThunkDispatch<unknown, unknown, UnknownAction>;

const PUBLIC_AUTH_PATHS = [
  'auth/login',
  'auth/refresh',
  'auth/register',
  'auth/resetpassword',
  'auth/sendresetotp',
  'auth/logout',
];

function isPublicAuthUrl(url: string): boolean {
  const normalized = url.trim().toLowerCase().replace(/^\/+/, '');
  return PUBLIC_AUTH_PATHS.some((p) => normalized.endsWith(p));
}

function isUnauthorizedError(error?: FetchBaseQueryError): boolean {
  if (!error) return false;
  return (
    error.status === 401 ||
    (error.status === 'PARSING_ERROR' && error.originalStatus === 401)
  );
}

let lastSessionExpiredAt = 0;

export function handleSessionExpired(dispatch: AnyDispatch): void {
  const now = Date.now();
  dispatch(logout());

  if (now - lastSessionExpiredAt > 3000) {
    lastSessionExpiredAt = now;
    toast({
      description: 'Sessiyanızın müddəti bitib. Yenidən daxil olun.',
      variant: 'destructive',
    });
  }

  if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
    window.location.replace('/login');
  }
}

let inflightRefresh: Promise<boolean> | null = null;

export function refreshAccessToken(
  dispatch: AnyDispatch,
  getState: () => RootState,
): Promise<boolean> {
  if (inflightRefresh) {
    return inflightRefresh;
  }

  inflightRefresh = (async () => {
    const currentAuth = getState().auth?.data;
    const currentRefreshToken = currentAuth?.refreshToken;
    if (!currentRefreshToken) {
      handleSessionExpired(dispatch);
      return false;
    }

    try {
      const rawBase = String(import.meta.env.VITE_APP_API ?? '/api/').replace(
        /\/+$/,
        '',
      );
      const response = await fetch(`${rawBase}/Auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: currentRefreshToken }),
      });

      if (!response.ok) {
        handleSessionExpired(dispatch);
        return false;
      }

      const rawJson: unknown = await response.json();
      const payload =
        rawJson &&
        typeof rawJson === 'object' &&
        'data' in rawJson &&
        (rawJson as { data?: unknown }).data != null
          ? (rawJson as { data: unknown }).data
          : rawJson;

      if (!isAuthLoginApiResponse(payload)) {
        handleSessionExpired(dispatch);
        return false;
      }

      const mapped = mapAuthLoginApiResponseToAuth(
        payload,
        currentAuth.user?.email ?? '',
      );
      const updatedAuth: Auth = {
        ...mapped,
        user: currentAuth.user ?? mapped.user,
      };
      dispatch(login(updatedAuth));
      return true;
    } catch {
      handleSessionExpired(dispatch);
      return false;
    }
  })().finally(() => {
    inflightRefresh = null;
  });

  return inflightRefresh;
}

/**
 * Massiv query parametrlərini təkrarlanan açar kimi serialize edir
 * (`?k=a&k=b`) — ASP.NET `string[]` model-binding məhz bunu gözləyir.
 * Skalyar dəyərlər üçün davranış dəyişmir.
 */
function paramsSerializer(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null && item !== '') {
          search.append(key, String(item));
        }
      }
    } else {
      search.append(key, String(value));
    }
  }
  return search.toString();
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: import.meta.env.VITE_APP_API,
  paramsSerializer,
  prepareHeaders: (headers, api) => {
    const state = api.getState() as RootState;
    const auth = state.auth;

    // If we have a token set in state, let's assume that we should be passing it.
    if (auth?.data?.accessToken) {
      headers.set('authorization', `Bearer ${auth.data.accessToken}`);
    }

    if (!FRONTEND_CACHE_ENABLED) {
      headers.set('cache-control', 'no-cache');
      headers.set('pragma', 'no-cache');
    }

    return headers;
  },
});

export const baseQuery: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const url = typeof args === 'string' ? args : args.url;
  const isPublic = isPublicAuthUrl(url);
  const getState = api.getState as () => RootState;

  if (!isPublic) {
    const authData = getState().auth?.data;
    const expired = isAccessTokenExpired(
      authData?.accessToken,
      authData?.accessTokenExpireDate,
    );

    if (!authData?.accessToken || expired) {
      if (authData?.refreshToken) {
        const refreshed = await refreshAccessToken(api.dispatch, getState);
        if (!refreshed) {
          return {
            error: {
              status: 401,
              data: {
                statusCode: 401,
                message: 'Sessiyanızın müddəti bitib',
              },
            },
          };
        }
      } else {
        if (authData) {
          handleSessionExpired(api.dispatch);
        }
        return {
          error: {
            status: 401,
            data: {
              statusCode: 401,
              message: 'Sessiyanızın müddəti bitib',
            },
          },
        };
      }
    }
  }

  let result = await rawBaseQuery(args, api, extraOptions);

  if (!isPublic && isUnauthorizedError(result.error)) {
    const authData = getState().auth?.data;
    if (authData?.refreshToken) {
      const refreshed = await refreshAccessToken(api.dispatch, getState);
      if (refreshed) {
        result = await rawBaseQuery(args, api, extraOptions);
        if (isUnauthorizedError(result.error)) {
          handleSessionExpired(api.dispatch);
        }
      }
    } else if (authData?.accessToken) {
      handleSessionExpired(api.dispatch);
    }
  }

  return result;
};
