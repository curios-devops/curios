import { useEffect, useState } from 'react';
import { runSocialSearch, type SocialResult } from './socialService';

export interface SocialSearchState {
  results: SocialResult[];
  loading: boolean; // some source has not answered yet
  done: boolean; // every source answered (results may be empty)
}

const IDLE: SocialSearchState = { results: [], loading: false, done: false };

/** Social results for a question; shared by the Social page and the Social tab in Search. */
export function useSocialSearch(query: string, enabled = true): SocialSearchState {
  const [state, setState] = useState<SocialSearchState>(IDLE);

  useEffect(() => {
    const q = query.trim();
    if (!enabled || !q) {
      setState(IDLE);
      return;
    }
    let live = true;
    setState({ results: [], loading: true, done: false });
    runSocialSearch(q, (results, pending) => {
      if (live) setState({ results, loading: pending > 0, done: pending === 0 });
    }).then((results) => {
      if (live) setState({ results, loading: false, done: true });
    });
    return () => { live = false; };
  }, [query, enabled]);

  return state;
}
