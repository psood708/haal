import { Suspense } from 'react';
import { RecapView } from './RecapView';

// Dynamic per-visit page: Suspense lets the shell prerender while the id resolves at request time.
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense><RecapView params={params} /></Suspense>;
}
