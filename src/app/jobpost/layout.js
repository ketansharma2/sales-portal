import { headers } from 'next/headers';
import QueryProvider from '@/components/providers/QueryProvider';
import { JobpostCacheBoundary } from './cv-parsing-cache';

export default async function JobpostLayout({ children }) {
  const requestHeaders = await headers();
  const currentUserId = requestHeaders.get('x-user-id');
  const hasAccountContext = Boolean(currentUserId && requestHeaders.get('x-user-email'));
  return (
    <QueryProvider key={hasAccountContext ? currentUserId : 'missing-account'}>
      <JobpostCacheBoundary currentUserId={hasAccountContext ? currentUserId : null}>{children}</JobpostCacheBoundary>
    </QueryProvider>
  );
}
