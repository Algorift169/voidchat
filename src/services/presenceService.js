import { supabase } from '../lib/supabaseClient.js';

export function createPresence(roomId, profile, onSync) {
  const channel = supabase.channel(`presence:${roomId}`, {
    config: { presence: { key: profile.id } }
  });

  channel
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const users = Object.values(state).flat().map((item) => item.profile);
      onSync(users);
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({ profile: { id: profile.id, username: profile.username, display_name: profile.display_name, avatar_url: profile.avatar_url } });
      }
    });

  return channel;
}
