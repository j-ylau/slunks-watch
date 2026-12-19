const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function retryDelay(value, attempt, now = Date.now()) {
  if (!value) return 1000 * 2 ** attempt;
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now;
  return Number.isNaN(ms) ? 1000 * 2 ** attempt : Math.max(0, ms);
}

export async function publish(url, options, request = fetch, wait = sleep) {
  for (let attempt = 0; attempt < 3; attempt++) {
    let res;
    try {
      res = await request(url, { ...options, signal: AbortSignal.timeout(12000) });
    } catch {
      // Network errors can contain the topic URL. Never log them.
      if (attempt === 2) throw new Error("ntfy network failure");
      await wait(retryDelay(null, attempt));
      continue;
    }
    if (res.ok) return;
    if (res.status === 429) {
      const detail = await res.json().catch(() => null);
      if (detail?.code === 42908) throw new Error("ntfy daily quota reached");
    }
    const delay = retryDelay(res.headers.get("retry-after"), attempt);
    if (attempt === 2 || delay > 15000 ||
        (res.status < 500 && ![408, 429].includes(res.status))) {
      throw new Error("ntfy HTTP " + res.status);
    }
    await wait(delay);
  }
}

// Stop on the first outage. Keep only unacknowledged messages for the next poll.
export async function deliver(queue, send, wait = sleep) {
  for (const [index, message] of queue.entries()) {
    if (index) await wait(500);
    try {
      await send(message.text, message.options);
    } catch (error) {
      return { pending: queue.slice(index), error };
    }
  }
  return { pending: [] };
}
