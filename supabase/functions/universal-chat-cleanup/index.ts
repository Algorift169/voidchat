import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

Deno.serve(async () => {
  const url = Deno.env.get('SUPABASE_URL')!;
  const serviceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(url, serviceRole, { auth: { persistSession: false } });
  const cutoff = new Date();
  cutoff.setUTCHours(0, 0, 0, 0);
  cutoff.setUTCDate(cutoff.getUTCDate() - 2);

  const { data: room } = await admin.from('chat_rooms').select('id').eq('name', 'Global Chat').maybeSingle();
  if (!room) return new Response(JSON.stringify({ deleted: 0 }), { status: 200, headers: { 'Content-Type':'application/json' } });

  const { data, error } = await admin.from('messages').delete().eq('room_id', room.id).lt('created_at', cutoff.toISOString()).select('id');
  if (error) return new Response(JSON.stringify({ error: 'Cleanup failed.' }), { status: 500, headers: { 'Content-Type':'application/json' } });
  return new Response(JSON.stringify({ deleted: data?.length || 0, cutoff: cutoff.toISOString() }), { status: 200, headers: { 'Content-Type':'application/json' } });
});
