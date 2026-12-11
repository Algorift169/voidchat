export function isReplyColumnUnavailable(error) {
  const message = `${error?.message || ''} ${error?.details || ''}`.toLowerCase();
  return message.includes('reply_to_message_id')
    && (
      error?.code === '42703'
      || error?.code === 'PGRST204'
      || message.includes('does not exist')
      || message.includes('schema cache')
    );
}
