import { RootState } from '@/store';
import { logout } from '@/store/features/auth.slice';
import { FRONTEND_CACHE_ENABLED } from '@/utils/cache-config';
import {
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
  fetchBaseQuery,
} from '@reduxjs/toolkit/query';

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
  const result = await rawBaseQuery(args, api, extraOptions);

  const url = typeof args === 'string' ? args : args.url;
  const isLoginRequest = url.endsWith('Auth/login');

  if (result.error?.status === 401 && !isLoginRequest) {
    const state = api.getState() as RootState;
    if (state.auth?.data?.accessToken) {
      api.dispatch(logout());
    }
  }

  return result;
};
