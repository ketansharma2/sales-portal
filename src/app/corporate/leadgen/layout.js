import QueryProvider from '@/components/providers/QueryProvider';

export default function LeadgenLayout({ children }) {
  return (
    <QueryProvider>
      {children}
    </QueryProvider>
  );
}