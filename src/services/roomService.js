import { supabase } from '../lib/supabaseClient.js';

export function createRoomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '').slice(0, 32);
}

export async function createRoom(roomName) {
  const name = roomName.trim();
  if (!name) throw new Error('Room name is required.');
  if (name.length > 60) throw new Error('Room name must be 60 characters or fewer.');
  const { data, error } = await supabase.rpc('create_room', {
    p_room_name: name,
    p_room_code: createRoomCode()
  });
  if (error) throw error;
  return data;
}

export async function joinRoom(roomCode) {
  const code = roomCode.trim();
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) throw new Error('Enter a valid Room ID.');
  const { data, error } = await supabase.rpc('join_room', { p_room_code: code });
  if (error) throw error;
  return data;
}

export async function getMyRooms(profileId) {
  const { data, error } = await supabase
    .from('room_members')
    .select('room_id, rooms(id, room_name, room_code, owner_id, created_at)')
    .eq('user_id', profileId)
    .order('joined_at', { ascending: false });
  if (error) throw error;
  const rooms = (data || []).map((row) => row.rooms).filter(Boolean);
  const withCounts = await Promise.all(rooms.map(async (room) => {
    const { count } = await supabase
      .from('room_members')
      .select('*', { count: 'exact', head: true })
      .eq('room_id', room.id);
    return { ...room, member_count: count || 0 };
  }));
  return withCounts;
}

export async function getRoomMembers(roomId) {
  const { data, error } = await supabase
    .from('room_members')
    .select('user_id, profiles(id, username, display_name, avatar_url)')
    .eq('room_id', roomId);
  if (error) throw error;
  return (data || []).map((row) => row.profiles).filter(Boolean);
}

export async function loadRoomMessages(roomId, before) {
  let query = supabase
    .from('room_messages')
    .select('id, room_id, sender_id, content, created_at, is_deleted, profiles(username, display_name, avatar_url)')
    .eq('room_id', roomId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (before) query = query.lt('created_at', before);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).reverse().map((message) => ({ ...message, username: message.profiles?.username, display_name: message.profiles?.display_name, avatar_url: message.profiles?.avatar_url }));
}

export async function sendRoomMessage(roomId, content) {
  const { data, error } = await supabase.rpc('send_room_message', {
    p_room_id: roomId,
    p_content: content
  });
  if (error) throw error;
  return data;
}

export function subscribeToRoomMessages(roomId, onMessage) {
  const topic = `room-messages:${roomId}:${crypto.randomUUID()}`;
  return supabase.channel(topic)
    .on('postgres_changes', { event:'INSERT', schema:'public', table:'room_messages', filter:`room_id=eq.${roomId}` }, onMessage)
    .subscribe();
}
