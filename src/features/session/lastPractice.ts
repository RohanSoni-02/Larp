import { useQuery } from '@tanstack/react-query';

import { isSupabaseConfigured } from '@/src/lib/env';
import { supabase } from '@/src/lib/supabase';
import type { Database } from '@/src/types/database.types';

export type LastPractice = Pick<
  Database['public']['Tables']['sessions']['Row'],
  'skill_id' | 'started_at' | 'duration_sec' | 'note' | 'node_id'
>;

/** No skill filter on first open: lead with the most recently practised skill, not the highest tier. */
export async function getLastPractice(userId: string, skillId: string | null): Promise<LastPractice | null> {
  let query = supabase
    .from('sessions')
    .select('skill_id, started_at, duration_sec, note, node_id')
    .eq('user_id', userId);
  if (skillId) query = query.eq('skill_id', skillId);
  const { data, error } = await query.order('started_at', { ascending: false }).order('id').limit(1).maybeSingle();
  if (error) throw error;
  return data;
}

export function useLastPractice(userId: string | undefined, skillId: string | null) {
  return useQuery({
    queryKey: ['last-practice', userId, skillId],
    enabled: isSupabaseConfigured && !!userId,
    queryFn: () => getLastPractice(userId!, skillId),
  });
}
