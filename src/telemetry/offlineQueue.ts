import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { telemetry } from '../api/endpoints';
import { TelemetryEvent } from './telemetryStore';

const QUEUE_KEY = 'telemetry_offline_queue';
let isFlushing = false;

export async function enqueue(event: TelemetryEvent): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    const queue: TelemetryEvent[] = raw ? JSON.parse(raw) : [];
    queue.push(event);
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    console.log('[OfflineQueue] Saved event, queue size:', queue.length);
  } catch (e) {
    console.log('[OfflineQueue] Failed to save event:', e);
  }
}

export async function flushQueue(): Promise<void> {
  if (isFlushing) return;
  isFlushing = true;

  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    const queue: TelemetryEvent[] = raw ? JSON.parse(raw) : [];
    if (queue.length === 0) return;

    console.log('[OfflineQueue] Flushing', queue.length, 'queued events...');
    const failed: TelemetryEvent[] = [];

    for (const event of queue) {
      try {
        await telemetry.logPhone(event);
        console.log('[OfflineQueue] Sent queued event:', event.event_type);
      } catch {
        failed.push(event);
      }
    }

    // Keep only the ones that still failed
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(failed));
    console.log('[OfflineQueue] Flush complete. Remaining:', failed.length);
  } catch (e) {
    console.log('[OfflineQueue] Flush error:', e);
  } finally {
    isFlushing = false;
  }
}

// Listen for connection returning and auto-flush
export function startNetworkListener(): () => void {
  const unsubscribe = NetInfo.addEventListener((state) => {
    if (state.isConnected) {
      flushQueue();
    }
  });
  return unsubscribe;
}
