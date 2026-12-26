'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';

const JobpostCacheContext = createContext(null);
export const cvParsingKey = userId => ['cv-parsing', userId];

export function isAccessFailure(response) {
  if (response.status === 401 || response.status === 403) return true;
  if (!response.redirected) return false;
  try { return new URL(response.url).pathname === '/'; } catch { return false; }
}

export async function readJobpostJson(response, denyAccess) {
  if (isAccessFailure(response)) {
    const error = new Error('Your session or access has changed. Please reload or sign in again.');
    error.accessFailure = true;
    denyAccess(error);
    throw error;
  }
  return response.json();
}

export function currentUserIdFromResponse(response, data) {
  if (!response.ok) throw new Error('Unable to load the current account.');
  const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
  if (!data || typeof data.id !== 'string' || !uuid.test(data.id) || data.user_id !== data.id) {
    throw new Error('Invalid current-account response.');
  }
  return data.user_id;
}

export async function invalidateCvParsing(queryClient, userId, isCurrentAccount = () => true) {
  if (!userId || !isCurrentAccount(userId)) return;
  const filter = { queryKey: cvParsingKey(userId), exact: true };
  await queryClient.cancelQueries(filter);
  if (isCurrentAccount(userId)) {
    await queryClient.invalidateQueries({ ...filter, refetchType: 'active' });
  }
}

// Account identity comes only from middleware headers read by the server layout.
export function JobpostCacheBoundary({ currentUserId, children }) {
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const mounted = useRef(true);
  const blocked = useRef(false);
  const parsingScroll = useRef(null);
  const [accessError, setAccessError] = useState(null);
  const denyAccess = useCallback(error => {
    if (!mounted.current) return;
    blocked.current = true;
    parsingScroll.current = null;
    queryClient.clear();
    setAccessError(error);
  }, [queryClient]);
  const resetAccount = useCallback(() => {
    if (!mounted.current) return;
    denyAccess(new Error('The account has changed. Reloading...'));
    window.location.reload();
  }, [denyAccess]);

  useEffect(() => {
    mounted.current = true;
    const onAccountChange = event => {
      // A reset notification only. Never read storage values as account identity.
      if (event.key === 'user' || event.key === null) resetAccount();
    };
    window.addEventListener('storage', onAccountChange);
    return () => {
      mounted.current = false;
      parsingScroll.current = null;
      window.removeEventListener('storage', onAccountChange);
      queryClient.clear();
    };
  }, [queryClient, resetAccount]);

  const isCurrentAccount = useCallback(userId => mounted.current &&
    !blocked.current && Boolean(currentUserId) && userId === currentUserId, [currentUserId]);
  const saveParsingScroll = useCallback(snapshot => {
    if (isCurrentAccount(currentUserId)) parsingScroll.current = { userId: currentUserId, snapshot };
  }, [currentUserId, isCurrentAccount]);
  const readParsingScroll = useCallback(() => isCurrentAccount(currentUserId) &&
    parsingScroll.current?.userId === currentUserId ? parsingScroll.current.snapshot : null,
  [currentUserId, isCurrentAccount]);
  const clearParsingScroll = useCallback(() => { parsingScroll.current = null; }, []);
  useEffect(() => {
    if (pathname !== '/jobpost/parsing' && !pathname.startsWith('/jobpost/parsing/history/')) {
      clearParsingScroll();
    }
  }, [pathname, clearParsingScroll]);
  const readResponse = useCallback(response => readJobpostJson(response, denyAccess), [denyAccess]);
  const invalidateCandidates = useCallback(userId =>
    invalidateCvParsing(queryClient, userId, isCurrentAccount), [queryClient, isCurrentAccount]);

  return (
    <JobpostCacheContext.Provider value={{ currentUserId, readResponse, invalidateCandidates, isCurrentAccount, resetAccount,
      saveParsingScroll, readParsingScroll, clearParsingScroll }}>
      {currentUserId && !accessError ? children : (
        <div role="alert" className="rounded-lg border border-red-200 bg-white p-4 text-sm text-red-700">
          <p>{accessError?.message || 'Account context is unavailable. Please reload or sign in again.'}</p>
          <button type="button" onClick={resetAccount} className="mt-2 underline">Reload</button>
        </div>
      )}
    </JobpostCacheContext.Provider>
  );
}

export function useJobpostCache() {
  const context = useContext(JobpostCacheContext);
  if (!context) throw new Error('Jobpost cache requires the Jobpost layout.');
  return context;
}
