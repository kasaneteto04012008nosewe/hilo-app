import { getFirebaseIdToken } from './firebase.ts';
import type { WsServerEvent } from './types.ts';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'HiloApp');

  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!headers.has('Authorization')) {
    const firebaseToken = await getFirebaseIdToken().catch(() => null);
    if (firebaseToken) {
      headers.set('Authorization', `Bearer ${firebaseToken}`);
    }
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch (err) {
    const isLocalBundle =
      typeof window !== 'undefined' &&
      (window.location.protocol === 'file:' ||
        window.location.protocol === 'capacitor:' ||
        window.location.protocol === 'ionic:');
    if (isLocalBundle) {
      throw new ApiError(
        'Esta versión compilada no está conectada al servidor de Hilo. Vuelve a publicar y compilar desde Hilo o usa la versión web.',
        0,
      );
    }
    throw new ApiError(
      err instanceof Error && err.message && err.message !== 'Failed to fetch'
        ? err.message
        : 'No se pudo conectar con el servidor de Hilo. Verifica tu conexión o espera unos segundos.',
      0,
    );
  }

  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
    [key: string]: unknown;
  };

  if (!response.ok) {
    throw new ApiError(
      data.error || 'Ocurrió un error inesperado.',
      response.status,
    );
  }

  return data as T;
}

export interface UploadedMedia {
  url: string;
  type: 'image' | 'gif' | 'video' | 'audio';
  animated: boolean;
  name: string;
  size: number;
}

export async function uploadMediaFile(file: File): Promise<UploadedMedia> {
  const headers = new Headers();
  headers.set('X-Requested-With', 'HiloApp');
  headers.set('Content-Type', file.type || 'application/octet-stream');
  headers.set('X-File-Name', encodeURIComponent(file.name));

  const firebaseToken = await getFirebaseIdToken().catch(() => null);
  if (firebaseToken) {
    headers.set('Authorization', `Bearer ${firebaseToken}`);
  }

  const response = await fetch('/api/uploads', {
    method: 'POST',
    headers,
    credentials: 'include',
    body: file,
  });

  const data = (await response.json().catch(() => ({}))) as UploadedMedia & {
    error?: string;
  };

  if (!response.ok) {
    throw new ApiError(data.error || 'No se pudo subir el archivo.', response.status);
  }

  return data;
}

// Persistent SSE real-time stream (works reliably through Cloud Run & iframe proxies!)
export function subscribeRealtimeStream(
  onEvent: (event: WsServerEvent) => void,
  onConnected?: () => void,
): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let retryAttempt = 0;

  async function run() {
    while (!stopped) {
      controller = new AbortController();
      try {
        const headers = new Headers();
        headers.set('Accept', 'text/event-stream');
        headers.set('X-Requested-With', 'HiloApp');
        const firebaseToken = await getFirebaseIdToken().catch(() => null);
        if (firebaseToken) {
          headers.set('Authorization', `Bearer ${firebaseToken}`);
        }

        const resp = await fetch('/api/events', {
          method: 'GET',
          headers,
          credentials: 'include',
          signal: controller.signal,
          cache: 'no-store',
        });

        if (!resp.ok || !resp.body) {
          throw new Error(`SSE status ${resp.status}`);
        }

        retryAttempt = 0;
        onConnected?.();

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!stopped) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let boundary = buffer.indexOf('\n\n');
          while (boundary !== -1) {
            const chunk = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);

            for (const line of chunk.split('\n')) {
              if (line.startsWith('data: ')) {
                try {
                  const parsed = JSON.parse(line.slice(6)) as WsServerEvent;
                  onEvent(parsed);
                } catch {
                  // Ignore malformed SSE event.
                }
              }
            }
            boundary = buffer.indexOf('\n\n');
          }
        }
      } catch {
        // Reconnect below unless stopped.
      }

      if (stopped) break;
      retryAttempt += 1;
      const delay = Math.min(800 * Math.pow(1.4, retryAttempt), 6000);
      await new Promise((resolve) => window.setTimeout(resolve, delay));
    }
  }

  void run();

  return () => {
    stopped = true;
    controller?.abort();
  };
}
