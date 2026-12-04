import { supabase } from '@/src/lib/supabase';
import type { ActivityItem } from '@/src/types/app';

 

export async function getActivity(meId: string): Promise<ActivityItem[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('id, type, actor_id, data, read_at, created_at, actor:profiles!notifications_actor_id_fkey ( display_name, avatar_color )')
    .eq('recipient_id', meId)
    .order('created_at', { ascending: false })
    .limit(60);
  if (error) throw error;

  // Tier-ups and vouches only carry a skill id; resolve the names in one query.
  const skillIds = [
    ...new Set((data ?? []).map((row: any) => row.data?.skill_id).filter((id: unknown): id is string => typeof id === 'string')),
  ];
  const skillNames = new Map<string, string>();
  if (skillIds.length > 0) {
    const { data: skills } = await supabase.from('skills').select('id, name').in('id', skillIds);
    for (const s of skills ?? []) skillNames.set(s.id, s.name);
  }

  return (data ?? []).map((row: any) => {
    const skillName = row.data?.skill_id ? skillNames.get(row.data.skill_id) : undefined;
    return {
      id: row.id,
      type: row.type,
      actorId: row.actor_id,
      actorName: row.actor?.display_name ?? null,
      actorColor: row.actor?.avatar_color ?? null,
      data: { ...(skillName ? { skill_name: skillName } : null), ...(row.data ?? {}) },
      at: row.created_at,
      unread: row.read_at === null,
    };
  });
}

export async function getUnreadCount(meId: string): Promise<number> {
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('recipient_id', meId)
    .is('read_at', null);
  if (error) throw error;
  return count ?? 0;
}

export async function markAllRead(): Promise<void> {
  const { error } = await supabase.rpc('mark_notifications_read');
  if (error) throw error;
}
