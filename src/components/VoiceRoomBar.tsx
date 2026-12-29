import { useCallback, useEffect, useRef, useState } from 'react';
import {
  HeadphoneOff,
  Headphones,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  PhoneOff,
  Video,
  VideoOff,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { VoiceParticipant } from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

interface VoiceRoomBarProps {
  roomKey: string;
  label: string;
  sublabel: string;
  currentUserId: number;
  initialWithVideo?: boolean;
  participants: VoiceParticipant[];
  incomingSignal: {
    roomKey: string;
    fromUserId: number;
    signal: Record<string, unknown>;
  } | null;
  onSignalConsumed: () => void;
  onLeave: () => void;
}

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

interface PeerState {
  pc: RTCPeerConnection;
  makingOffer: boolean;
  ignoreOffer: boolean;
}

function RemoteVideoTile({
  stream,
  label,
  avatarUrl,
  muted,
  deafened,
}: {
  stream: MediaStream | null;
  label: string;
  avatarUrl: string | null;
  muted: boolean;
  deafened: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hasVideo = Boolean(stream && stream.getVideoTracks().some((t) => t.readyState === 'live'));

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.srcObject = stream;
    v.muted = deafened;
    if (stream) {
      void v.play().catch(() => {});
    }
  }, [stream, deafened]);

  return (
    <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#18191C]">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className={`h-full w-full object-contain bg-black ${hasVideo ? 'block' : 'hidden'}`}
      />
      {!hasVideo && (
        <div className="flex flex-col items-center gap-2">
          <Avatar src={avatarUrl} name={label} size="lg" />
          <span className="text-xs font-medium text-white/80">{label}</span>
        </div>
      )}
      <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-lg bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
        <span className="truncate max-w-[140px]">{label}</span>
        {muted && <MicOff className="h-3 w-3 text-[#F87171]" />}
      </div>
    </div>
  );
}

export function VoiceRoomBar({
  roomKey,
  label,
  sublabel,
  currentUserId,
  initialWithVideo = false,
  participants,
  incomingSignal,
  onSignalConsumed,
  onLeave,
}: VoiceRoomBarProps) {
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [stageOpen, setStageOpen] = useState(initialWithVideo);
  const [micStatus, setMicStatus] = useState<'connecting' | 'ready' | 'readonly'>('connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<number, MediaStream>>({});
  const [localPreviewStream, setLocalPreviewStream] = useState<MediaStream | null>(null);

  const micStreamRef = useRef<MediaStream | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<number, PeerState>>(new Map());
  const audioContainerRef = useRef<HTMLDivElement>(null);
  const audioElsRef = useRef<Map<number, HTMLAudioElement>>(new Map());
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const deafenedRef = useRef(deafened);
  deafenedRef.current = deafened;

  const sendSignal = useCallback(
    (targetUserId: number, signal: Record<string, unknown>) => {
      void apiFetch('/api/voice/signal', {
        method: 'POST',
        body: JSON.stringify({ roomKey, targetUserId, signal }),
      }).catch(() => {});
    },
    [roomKey],
  );

  const syncTracksToAllPeers = useCallback(() => {
    const activeAudio = micStreamRef.current?.getAudioTracks()[0] ?? null;
    const activeVideo =
      screenStreamRef.current?.getVideoTracks()[0] ??
      camStreamRef.current?.getVideoTracks()[0] ??
      null;

    for (const state of peersRef.current.values()) {
      const senders = state.pc.getSenders();
      const audioSender = senders.find((s) => s.track?.kind === 'audio');
      const videoSender = senders.find((s) => s.track?.kind === 'video');

      if (activeAudio) {
        if (audioSender) void audioSender.replaceTrack(activeAudio).catch(() => {});
        else if (micStreamRef.current) state.pc.addTrack(activeAudio, micStreamRef.current);
      }

      if (activeVideo) {
        const ownerStream = screenStreamRef.current ?? camStreamRef.current!;
        if (videoSender) void videoSender.replaceTrack(activeVideo).catch(() => {});
        else state.pc.addTrack(activeVideo, ownerStream);
      } else if (videoSender) {
        state.pc.removeTrack(videoSender);
      }
    }
  }, []);

  const ensurePeer = useCallback(
    (remoteUserId: number): PeerState => {
      const existing = peersRef.current.get(remoteUserId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(ICE_SERVERS);
      const state: PeerState = { pc, makingOffer: false, ignoreOffer: false };
      peersRef.current.set(remoteUserId, state);

      // Attach current local tracks
      const micTrack = micStreamRef.current?.getAudioTracks()[0];
      if (micTrack && micStreamRef.current) {
        pc.addTrack(micTrack, micStreamRef.current);
      }
      const videoStream = screenStreamRef.current ?? camStreamRef.current;
      const vidTrack = videoStream?.getVideoTracks()[0];
      if (vidTrack && videoStream) {
        pc.addTrack(vidTrack, videoStream);
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal(remoteUserId, { type: 'candidate', candidate: event.candidate });
        }
      };

      pc.onnegotiationneeded = async () => {
        try {
          state.makingOffer = true;
          await pc.setLocalDescription();
          if (pc.localDescription) {
            sendSignal(remoteUserId, { type: 'description', description: pc.localDescription });
          }
        } catch {
          // Ignore transient negotiation error.
        } finally {
          state.makingOffer = false;
        }
      };

      pc.ontrack = (event) => {
        const stream = event.streams[0];
        if (!stream) return;

        if (event.track.kind === 'audio') {
          let audio = audioElsRef.current.get(remoteUserId);
          if (!audio) {
            audio = document.createElement('audio');
            audio.autoplay = true;
            audio.setAttribute('playsinline', 'true');
            audioContainerRef.current?.appendChild(audio);
            audioElsRef.current.set(remoteUserId, audio);
          }
          audio.srcObject = stream;
          audio.muted = deafenedRef.current;
          void audio.play().catch(() => {});
        }

        setRemoteStreams((prev) => ({ ...prev, [remoteUserId]: stream }));
        event.track.onended = () => {
          setRemoteStreams((prev) => ({ ...prev, [remoteUserId]: new MediaStream(stream.getTracks().filter((t) => t.readyState === 'live')) }));
        };
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          peersRef.current.delete(remoteUserId);
          const audio = audioElsRef.current.get(remoteUserId);
          if (audio) {
            audio.srcObject = null;
            audio.remove();
            audioElsRef.current.delete(remoteUserId);
          }
          setRemoteStreams((prev) => {
            const copy = { ...prev };
            delete copy[remoteUserId];
            return copy;
          });
        }
      };

      return state;
    },
    [sendSignal],
  );

  // Sync local preview <video>
  useEffect(() => {
    const v = localVideoRef.current;
    if (!v) return;
    v.srcObject = localPreviewStream;
    if (localPreviewStream) void v.play().catch(() => {});
  }, [localPreviewStream, stageOpen]);

  // Acquire mic on mount & clean up on unmount
  useEffect(() => {
    let active = true;

    async function initMedia() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Tu navegador no permite acceso al micrófono en esta ventana.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        micStreamRef.current = stream;
        setMicStatus('ready');
        setErrorMsg(null);
        syncTracksToAllPeers();

        if (initialWithVideo) {
          void toggleCamera(true);
        }
      } catch {
        if (!active) return;
        setMicStatus('readonly');
        setErrorMsg('Solo escucha: revisa el permiso del micrófono.');
      }
    }

    void initMedia();

    return () => {
      active = false;
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
      camStreamRef.current = null;
      screenStreamRef.current = null;
      for (const s of peersRef.current.values()) s.pc.close();
      peersRef.current.clear();
      for (const a of audioElsRef.current.values()) {
        a.srcObject = null;
        a.remove();
      }
      audioElsRef.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomKey]);

  // Connect to any peer joining the room (avoids stale mount closure!)
  useEffect(() => {
    for (const p of participants) {
      if (p.userId === currentUserId) continue;
      ensurePeer(p.userId);
    }
    const activeIds = new Set(participants.map((p) => p.userId));
    for (const [id, state] of peersRef.current.entries()) {
      if (!activeIds.has(id)) {
        state.pc.close();
        peersRef.current.delete(id);
        const audio = audioElsRef.current.get(id);
        if (audio) {
          audio.srcObject = null;
          audio.remove();
          audioElsRef.current.delete(id);
        }
        setRemoteStreams((prev) => {
          const copy = { ...prev };
          delete copy[id];
          return copy;
        });
      }
    }
  }, [participants, currentUserId, ensurePeer]);

  // Perfect Negotiation signal handling
  useEffect(() => {
    if (!incomingSignal || incomingSignal.roomKey !== roomKey) return;
    const { fromUserId, signal } = incomingSignal;
    onSignalConsumed();

    void (async () => {
      const state = ensurePeer(fromUserId);
      const pc = state.pc;
      const polite = currentUserId < fromUserId;
      try {
        if (signal['type'] === 'description' && signal['description']) {
          const description = signal['description'] as RTCSessionDescriptionInit;
          const offerCollision =
            description.type === 'offer' &&
            (state.makingOffer || pc.signalingState !== 'stable');
          state.ignoreOffer = !polite && offerCollision;
          if (state.ignoreOffer) return;

          await pc.setRemoteDescription(description);
          if (description.type === 'offer') {
            await pc.setLocalDescription();
            if (pc.localDescription) {
              sendSignal(fromUserId, {
                type: 'description',
                description: pc.localDescription,
              });
            }
          }
        } else if (signal['type'] === 'candidate' && signal['candidate']) {
          try {
            await pc.addIceCandidate(signal['candidate'] as RTCIceCandidateInit);
          } catch (err) {
            if (!state.ignoreOffer) throw err;
          }
        }
      } catch {
        // Ignore transient WebRTC race errors.
      }
    })();
  }, [incomingSignal, roomKey, currentUserId, ensurePeer, onSignalConsumed, sendSignal]);

  // Sync mute, deafen, cam, screen state to backend & audio tracks
  useEffect(() => {
    if (micStreamRef.current) {
      micStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !muted && !deafened;
      });
    }
    for (const a of audioElsRef.current.values()) {
      a.muted = deafened;
    }
    void apiFetch('/api/voice/state', {
      method: 'POST',
      body: JSON.stringify({ roomKey, muted, deafened, camOn, screenOn }),
    }).catch(() => {});
  }, [muted, deafened, camOn, screenOn, roomKey]);

  async function toggleCamera(forceOn?: boolean) {
    const next = forceOn ?? !camOn;
    if (!next) {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
      setCamOn(false);
      setLocalPreviewStream(screenStreamRef.current ?? null);
      syncTracksToAllPeers();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      camStreamRef.current = stream;
      setCamOn(true);
      setStageOpen(true);
      setErrorMsg(null);
      if (!screenStreamRef.current) setLocalPreviewStream(stream);
      syncTracksToAllPeers();
    } catch {
      setErrorMsg('No se pudo activar la cámara.');
    }
  }

  async function toggleScreenShare() {
    if (screenOn) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenOn(false);
      setLocalPreviewStream(camStreamRef.current ?? null);
      syncTracksToAllPeers();
      return;
    }
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        setErrorMsg('Tu navegador no admite compartir pantalla.');
        return;
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      screenStreamRef.current = stream;
      setScreenOn(true);
      setStageOpen(true);
      setErrorMsg(null);
      setLocalPreviewStream(stream);
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          screenStreamRef.current = null;
          setScreenOn(false);
          setLocalPreviewStream(camStreamRef.current ?? null);
          syncTracksToAllPeers();
        };
      }
      syncTracksToAllPeers();
    } catch {
      setErrorMsg('Se canceló la transmisión de pantalla.');
    }
  }

  const remoteParticipants = participants.filter((p) => p.userId !== currentUserId);
  const anyVideoActive =
    camOn || screenOn || remoteParticipants.some((p) => p.camOn || p.screenOn);

  return (
    <>
      {/* DOM-mounted hidden audio container so browsers actually play remote voice! */}
      <div ref={audioContainerRef} className="hidden" aria-hidden="true" />

      {/* Expandable Video / Screen Share Stage */}
      {stageOpen && (
        <div className="fixed inset-x-4 bottom-24 top-16 z-40 mx-auto flex max-w-4xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#111214]/95 p-4 text-white shadow-2xl backdrop-blur-lg">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-bold">{label}</h3>
              <p className="text-[11px] text-[#949BA4]">
                {sublabel} · {participants.length}{' '}
                {participants.length === 1 ? 'persona' : 'personas'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStageOpen(false)}
              aria-label="Minimizar llamada"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20"
            >
              <Minimize2 className="h-4 w-4" />
            </button>
          </div>

          <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto sm:grid-cols-2 chat-scroll">
            {/* Local tile */}
            <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-2xl border border-[#14B8A6]/40 bg-[#18191C]">
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className={`h-full w-full object-contain bg-black ${localPreviewStream ? 'block' : 'hidden'}`}
              />
              {!localPreviewStream && (
                <div className="flex flex-col items-center gap-2">
                  <span className="text-xs font-semibold text-[#2DD4BF]">Tú</span>
                  <span className="text-[11px] text-[#949BA4]">
                    {muted ? 'Micrófono silenciado' : 'Cámara apagada'}
                  </span>
                </div>
              )}
              <span className="absolute bottom-2 left-2 rounded-lg bg-black/65 px-2 py-0.5 text-[11px] font-medium">
                {screenOn ? 'Tu pantalla' : 'Tú'}
              </span>
            </div>

            {remoteParticipants.map((p) => (
              <RemoteVideoTile
                key={p.userId}
                stream={remoteStreams[p.userId] ?? null}
                label={p.displayName || p.username}
                avatarUrl={p.avatarUrl}
                muted={p.muted}
                deafened={deafened}
              />
            ))}
          </div>
        </div>
      )}

      {/* Docked Voice Control Bar */}
      <div className="border-t border-white/10 bg-[#1E1F22] px-3 py-2.5 text-white">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-[#4ADE80]">
              {micStatus === 'connecting'
                ? 'Conectando voz…'
                : micStatus === 'readonly'
                  ? 'Conectado (solo escucha)'
                  : 'Voz conectada'}
            </p>
            <p className="truncate text-[11px] text-[#949BA4]">
              {label} · {sublabel}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {(anyVideoActive || remoteParticipants.length > 0) && (
              <button
                type="button"
                onClick={() => setStageOpen((v) => !v)}
                title={stageOpen ? 'Minimizar video' : 'Abrir vista de llamada'}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#B5BAC1] hover:bg-white/10 hover:text-white"
              >
                {stageOpen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
            )}
            <button
              type="button"
              onClick={onLeave}
              title="Desconectar"
              aria-label="Desconectar"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[#F87171] hover:bg-red-500/20"
            >
              <PhoneOff className="h-4 w-4" />
            </button>
          </div>
        </div>

        {errorMsg && (
          <p className="mt-1 text-[10px] leading-snug text-[#FCD34D]">{errorMsg}</p>
        )}

        <div className="mt-2 grid grid-cols-4 gap-1">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            title={muted ? 'Activar micro' : 'Silenciar micro'}
            className={`flex h-8 items-center justify-center rounded-lg transition-colors ${
              muted || deafened
                ? 'bg-red-500/20 text-[#F87171]'
                : 'bg-[#2B2D31] text-[#DBDEE1] hover:bg-[#35373C]'
            }`}
          >
            {muted || deafened ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setDeafened((d) => !d)}
            title={deafened ? 'Activar audio' : 'Ensordecer'}
            className={`flex h-8 items-center justify-center rounded-lg transition-colors ${
              deafened
                ? 'bg-red-500/20 text-[#F87171]'
                : 'bg-[#2B2D31] text-[#DBDEE1] hover:bg-[#35373C]'
            }`}
          >
            {deafened ? <HeadphoneOff className="h-3.5 w-3.5" /> : <Headphones className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => void toggleCamera()}
            title={camOn ? 'Apagar cámara' : 'Activar cámara'}
            className={`flex h-8 items-center justify-center rounded-lg transition-colors ${
              camOn
                ? 'bg-[#14B8A6] text-white'
                : 'bg-[#2B2D31] text-[#DBDEE1] hover:bg-[#35373C]'
            }`}
          >
            {camOn ? <Video className="h-3.5 w-3.5" /> : <VideoOff className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => void toggleScreenShare()}
            title={screenOn ? 'Dejar de compartir pantalla' : 'Compartir pantalla'}
            className={`flex h-8 items-center justify-center rounded-lg transition-colors ${
              screenOn
                ? 'bg-[#F97316] text-white'
                : 'bg-[#2B2D31] text-[#DBDEE1] hover:bg-[#35373C]'
            }`}
          >
            <MonitorUp className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </>
  );
}
