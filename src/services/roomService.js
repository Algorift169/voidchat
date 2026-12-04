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
    .select('room_id, rooms(id, room_name, room_code, room_avatar_url, owner_id, created_at)')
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

export async function updateRoomProfile(roomId, updates) {
  const { data, error } = await supabase
    .from('rooms')
    .update(updates)
    .eq('id', roomId)
    .select('id, room_name, room_code, room_avatar_url, owner_id, created_at')
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function leaveRoom(roomId) {
  const { error } = await supabase.rpc('leave_room', { p_room_id: roomId });
  if (error) throw error;
}

export async function deleteRoom(roomId) {
  const { error } = await supabase.rpc('delete_room', { p_room_id: roomId });
  if (error) throw error;
}

export async function uploadRoomAvatar(roomId, file) {
  if (!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)) throw new Error('Choose a JPG, PNG, WebP, or GIF image.');
  if (file.size > 5 * 1024 * 1024) throw new Error('Room images must be 5 MB or smaller.');
  const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const path = `${roomId}/room-avatar-${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from('room-avatars').upload(path, file, { upsert: false, contentType: file.type });
  if (error) throw error;
  return supabase.storage.from('room-avatars').getPublicUrl(path).data.publicUrl;
}

export async function getRoomMembers(roomId) {
  const { data, error } = await supabase
    .from('room_members')
    .select('user_id, profiles(id, username, display_name, avatar_url)')
    .eq('room_id', roomId);
  if (error) throw error;
  return (data || []).map((row) => row.profiles).filter(Boolean);
}

