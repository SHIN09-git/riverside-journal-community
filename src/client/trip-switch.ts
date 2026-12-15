// A failed request is not an instruction to end a trip. Only an explicit
// boolean from the local service can change an already accepted agreement.
export async function readTripSwitch(
  request: () => Promise<Response> = () => fetch('/api/health', {
    cache: 'no-store', signal: AbortSignal.timeout(2500)
  })
): Promise<boolean | undefined> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise<void>(resolve => setTimeout(resolve, 150 * attempt));
    try {
      const response = await request();
      if (!response.ok) continue;
      const value: unknown = (await response.json())?.trips;
      if (typeof value === 'boolean') return value;
    } catch { /* Offline, timed out, or an incomplete response: bounded retry. */ }
  }
  return undefined;
}

export function tripSwitchForSave(enabled: boolean | undefined, hasActiveTrip: boolean): boolean {
  if (enabled !== undefined) return enabled;
  if (hasActiveTrip) {
    throw Error('还没能确认本机的同行设置。原来的同行约定和存档已保留。请检查游戏服务，恢复后点「重新打开」。');
  }
  // Do not grant a new automatic itinerary while the server switch is unknown.
  return false;
}
