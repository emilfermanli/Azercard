import type { MiddlewareAPI, Middleware } from '@reduxjs/toolkit';

import { isRejectedWithValue } from '@reduxjs/toolkit';
import { toast } from '@/hooks/useToast';
import { parseApiErrorMessage, parseApiErrorStatusCode } from '@/utils/api-error';
import { handleSessionExpired } from '@/utils/fetchBaseQuery';

type RejectedPayload = {
  status?: number | string;
  originalStatus?: number;
  data?: unknown;
};

const locallyHandledErrorEndpoints = new Set(['createRole', 'registerUser', 'editUser']);

export const ErrorMiddleware: Middleware =
  (api: MiddlewareAPI) => (next) => (action: any) => {
    if (isRejectedWithValue(action)) {
      const payload = action.payload as RejectedPayload;
      const data = payload?.data;
      const errorMsg = action.error?.message as string | undefined;
      const endpointName = action.meta?.arg?.endpointName as string | undefined;
      const httpStatus =
        payload?.status === 'PARSING_ERROR'
          ? payload?.originalStatus
          : typeof payload?.status === 'number'
            ? payload.status
            : undefined;
      const status = parseApiErrorStatusCode(data, httpStatus);
      const isLoginMutation = endpointName === 'login';

      if (status === 401 && !isLoginMutation) {
        handleSessionExpired(api.dispatch);
        return next(action);
      }

      const apiMessage = parseApiErrorMessage(data);
      const description =
        apiMessage ||
        (errorMsg && errorMsg !== 'Rejected'
          ? errorMsg
          : `${payload?.status ?? 'Xəta'}: Xəta baş verdi${
              import.meta.env.DEV && action.meta?.arg?.endpointName
                ? ` [${action.meta.arg.endpointName}()]`
                : ''
            }`);

      if (!endpointName || !locallyHandledErrorEndpoints.has(endpointName)) {
        toast({ description, variant: 'destructive' });
      }
    }

    return next(action);
  };
