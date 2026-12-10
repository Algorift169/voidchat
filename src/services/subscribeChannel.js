const SUBSCRIPTION_TIMEOUT_MS = 15000;

export function subscribeChannel(channel) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error('Realtime connection timed out. Please try again.'));
    }, SUBSCRIPTION_TIMEOUT_MS);

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timeout);
        resolve(channel);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        clearTimeout(timeout);
        reject(new Error('Unable to connect to realtime messaging. Please try again.'));
      }
    });
  }).catch(async (error) => {
    await channel.unsubscribe();
    throw error;
  });
}
