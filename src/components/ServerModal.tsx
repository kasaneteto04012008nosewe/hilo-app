import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bot,
  Check,
  Copy,
  Download,
  Hash,
  ImagePlus,
  Info,
  Megaphone,
  Plus,
  Server,
  Shield,
  Trash2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { apiFetch, uploadMediaFile } from '../lib/api.ts';
import { BUILTIN_BOTS } from '../lib/bots.ts';
import {
  CHANNEL_OVERRIDE_PERMISSIONS,
  PERMISSION_LIST,
  ROLE_COLOR_PRESETS,
} from '../lib/permissions.ts';
import type {
  ChannelSummary,
  ChannelType,
  ServerBotSummary,
  ServerDetail,
  ServerRole,
} from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

interface ServerModalProps {
  mode: 'create-or-join' | 'create-channel' | 'settings';
  server?: ServerDetail | null;
  initialSettingsTab?: 'overview' | 'roles' | 'channels' | 'members' | 'bots' | 'discord';
  discordBotTokenConfigured?: boolean;
  onClose: () => void;
  onServerReady?: (server: ServerDetail) => void;
  onChannelCreated?: (channel: ChannelSummary) => void;
  onRefreshServer?: (serverId: number) => Promise<void>;
}

export function ServerModal({
  mode,
  server,
  initialSettingsTab = 'overview',
  discordBotTokenConfigured = false,
  onClose,
  onServerReady,
  onChannelCreated,
  onRefreshServer,
}: ServerModalProps) {
  const [createTab, setCreateTab] = useState<'create' | 'join' | 'import'>('create');
  const [settingsTab, setSettingsTab] = useState<
    'overview' | 'roles' | 'channels' | 'members' | 'bots' | 'discord'
  >(initialSettingsTab);

  // Overview state
  const [name, setName] = useState(mode === 'settings' ? server?.name || '' : '');
  const [description, setDescription] = useState(
    mode === 'settings' ? server?.description || '' : '',
  );
  const [iconUrl, setIconUrl] = useState<string | null>(
    mode === 'settings' ? server?.iconUrl || null : null,
  );
  const [bannerUrl, setBannerUrl] = useState<string | null>(
    mode === 'settings' ? server?.bannerUrl || null : null,
  );
  const [inviteCode, setInviteCode] = useState('');

  // Create channel state
  const [chName, setChName] = useState('');
  const [chTopic, setChTopic] = useState('');
  const [chCategory, setChCategory] = useState('Texto');
  const [chType, setChType] = useState<ChannelType>('text');

  // Roles editor state (Foto 1)
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(
    server?.roles[0]?.id ?? null,
  );
  const selectedRole: ServerRole | undefined = server?.roles.find(
    (r) => r.id === selectedRoleId,
  );
  const [roleName, setRoleName] = useState(selectedRole?.name || '');
  const [roleColor, setRoleColor] = useState(selectedRole?.color || '');
  const [roleMentionable, setRoleMentionable] = useState(
    selectedRole?.mentionable ?? true,
  );
  const [rolePerms, setRolePerms] = useState<Record<string, boolean>>(
    selectedRole?.permissions ?? {},
  );

  // Channel overrides state
  const [permChannelId, setPermChannelId] = useState<number | null>(
    server?.channels[0]?.id ?? null,
  );
  const [permRoleId, setPermRoleId] = useState<number | null>(
    server?.roles[0]?.id ?? null,
  );

  // Bots state
  const [newBotName, setNewBotName] = useState('');
  const [newBotDesc, setNewBotDesc] = useState('');
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [welcomeDraft, setWelcomeDraft] = useState<Record<number, string>>({});
  const [wordsDraft, setWordsDraft] = useState<Record<number, string>>({});

  // Discord importer state
  const [discordToken, setDiscordToken] = useState('');
  const [discordGuildId, setDiscordGuildId] = useState('');
  const [discordAppId, setDiscordAppId] = useState('');
  const [importMsgs, setImportMsgs] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const iconRef = useRef<HTMLInputElement | null>(null);
  const bannerRef = useRef<HTMLInputElement | null>(null);

  function selectRole(r: ServerRole) {
    setSelectedRoleId(r.id);
    setRoleName(r.name);
    setRoleColor(r.color || '');
    setRoleMentionable(r.mentionable);
    setRolePerms({ ...r.permissions });
    setStatusMsg(null);
    setError(null);
  }

  async function handleUpload(
    e: ChangeEvent<HTMLInputElement>,
    setter: (url: string) => void,
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const up = await uploadMediaFile(file);
      if (up.type === 'video' || up.type === 'audio') {
        throw new Error('Usa imagen o GIF animado.');
      }
      setter(up.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir la imagen.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function refresh() {
    if (server && onRefreshServer) await onRefreshServer(server.id);
  }

  async function handleCreateRole() {
    if (!server) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ role: ServerRole }>(
        `/api/servers/${server.id}/roles`,
        {
          method: 'POST',
          body: JSON.stringify({ name: 'nuevo rol', color: '#A855F7' }),
        },
      );
      await refresh();
      selectRole(res.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear rol.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveRole() {
    if (!server || !selectedRole) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/servers/${server.id}/roles/${selectedRole.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: roleName.trim() || selectedRole.name,
          color: roleColor,
          mentionable: roleMentionable,
          permissions: rolePerms,
        }),
      });
      await refresh();
      setStatusMsg('Rol guardado.');
      window.setTimeout(() => setStatusMsg(null), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el rol.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRole() {
    if (!server || !selectedRole || selectedRole.isDefault) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/servers/${server.id}/roles/${selectedRole.id}`, {
        method: 'DELETE',
      });
      await refresh();
      setSelectedRoleId(server.roles.find((r) => r.isDefault)?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo borrar el rol.');
    } finally {
      setSaving(false);
    }
  }

  async function handleMoveChannel(idx: number, dir: -1 | 1) {
    if (!server) return;
    const sorted = [...server.channels].sort((a, b) => a.position - b.position);
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;
    const tmp = sorted[idx]!;
    sorted[idx] = sorted[targetIdx]!;
    sorted[targetIdx] = tmp;
    const items = sorted.map((c, i) => ({ id: c.id, position: i }));
    await apiFetch(`/api/servers/${server.id}/channels/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ items }),
    });
    await refresh();
  }

  async function handleDeleteChannel(channelId: number) {
    if (!server) return;
    await apiFetch(`/api/servers/${server.id}/channels/${channelId}`, {
      method: 'DELETE',
    });
    await refresh();
  }

  async function handleSetChannelOverride(
    channelId: number,
    roleId: number,
    permKey: string,
    state: 'allow' | 'inherit' | 'deny',
  ) {
    if (!server) return;
    const ch = server.channels.find((c) => c.id === channelId);
    const existing = ch?.overrides?.find((o) => o.roleId === roleId);
    const allow = new Set(existing?.allow ?? []);
    const deny = new Set(existing?.deny ?? []);
    allow.delete(permKey);
    deny.delete(permKey);
    if (state === 'allow') allow.add(permKey);
    if (state === 'deny') deny.add(permKey);

    await apiFetch(
      `/api/servers/${server.id}/channels/${channelId}/permissions`,
      {
        method: 'PUT',
        body: JSON.stringify({
          roleId,
          allow: Array.from(allow),
          deny: Array.from(deny),
        }),
      },
    );
    await refresh();
  }

  async function handleToggleMemberRole(
    userId: number,
    roleId: number,
    currentRoleIds: number[],
  ) {
    if (!server) return;
    const next = currentRoleIds.includes(roleId)
      ? currentRoleIds.filter((id) => id !== roleId)
      : [...currentRoleIds, roleId];
    await apiFetch(`/api/servers/${server.id}/members/${userId}/roles`, {
      method: 'PUT',
      body: JSON.stringify({ roleIds: next }),
    });
    await refresh();
  }

  async function handleKickBan(userId: number, ban: boolean) {
    if (!server) return;
    await apiFetch(
      `/api/servers/${server.id}/members/${userId}/${ban ? 'ban' : 'kick'}`,
      { method: 'POST', body: JSON.stringify({}) },
    );
    await refresh();
  }

  async function handleUpdateBot(bot: ServerBotSummary, patch: Record<string, unknown>) {
    if (!server) return;
    setError(null);
    setStatusMsg(null);
    try {
      await apiFetch(`/api/servers/${server.id}/bots/${bot.id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      await refresh();
      setStatusMsg(
        patch['enabled'] === true
          ? `${bot.name} activado. Prueba !ayuda o sus comandos en un canal de texto.`
          : patch['enabled'] === false
            ? `${bot.name} desactivado.`
            : `Configuración de ${bot.name} guardada.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el bot.');
    }
  }

  async function handleTestBot(bot: ServerBotSummary) {
    if (!server) return;
    setError(null);
    setStatusMsg(null);
    try {
      await apiFetch(`/api/servers/${server.id}/bots/${bot.id}/test`, {
        method: 'POST',
      });
      setStatusMsg(`Mensaje de prueba enviado por ${bot.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo probar el bot.');
    }
  }

  async function handleCreateCustomBot() {
    if (!server || newBotName.trim().length < 2) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ bot: ServerBotSummary; token: string }>(
        `/api/servers/${server.id}/bots/custom`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: newBotName.trim(),
            description: newBotDesc.trim(),
          }),
        },
      );
      setRevealedToken(res.token);
      setNewBotName('');
      setNewBotDesc('');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el bot.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDiscordImport() {
    if (!discordGuildId.trim()) {
      setError('Ingresa el ID del servidor (Guild ID) de Discord.');
      return;
    }
    if (!discordBotTokenConfigured && !discordToken.trim()) {
      setError('Agrega DISCORD_BOT_TOKEN en Secretos o pega temporalmente el Bot Token.');
      return;
    }
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{
        server: ServerDetail;
        report: { name: string; rolesCount: number; channelsCount: number; messagesCount: number };
      }>('/api/servers/import-discord', {
        method: 'POST',
        body: JSON.stringify({
          botToken: discordToken.trim() || undefined,
          guildId: discordGuildId.trim(),
          importMessages: importMsgs,
        }),
      });
      setDiscordToken(''); // Clear token immediately from memory!
      setStatusMsg(
        `Importado "${res.report.name}": ${res.report.rolesCount} roles, ${res.report.channelsCount} canales, ${res.report.messagesCount} mensajes.`,
      );
      onServerReady?.(res.server);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo importar el servidor.');
    } finally {
      setSaving(false);
    }
  }

  async function handleMainSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      if (mode === 'create-or-join' && createTab === 'create') {
        const res = await apiFetch<{ server: ServerDetail }>('/api/servers', {
          method: 'POST',
          body: JSON.stringify({ name, description, iconUrl, bannerUrl }),
        });
        onServerReady?.(res.server);
        onClose();
      } else if (mode === 'create-or-join' && createTab === 'join') {
        const res = await apiFetch<{ server: ServerDetail }>('/api/servers/join', {
          method: 'POST',
          body: JSON.stringify({ inviteCode: inviteCode.trim() }),
        });
        onServerReady?.(res.server);
        onClose();
      } else if (mode === 'settings' && server && settingsTab === 'overview') {
        const res = await apiFetch<{ server: ServerDetail }>(
          `/api/servers/${server.id}`,
          {
            method: 'PUT',
            body: JSON.stringify({ name, description, iconUrl, bannerUrl }),
          },
        );
        onServerReady?.(res.server);
        setStatusMsg('Cambios guardados.');
      } else if (mode === 'create-channel' && server) {
        const defaultCategory =
          chType === 'voice'
            ? 'Voz'
            : chType === 'info' || chType === 'announcement'
              ? 'Información'
              : chCategory || 'Texto';
        const res = await apiFetch<{ channel: ChannelSummary }>(
          `/api/servers/${server.id}/channels`,
          {
            method: 'POST',
            body: JSON.stringify({
              name: chName,
              topic: chTopic || null,
              category: defaultCategory,
              type: chType,
            }),
          },
        );
        onChannelCreated?.(res.channel);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ocurrió un error.');
    } finally {
      setSaving(false);
    }
  }

  const cleanAppId = discordAppId.trim().replace(/\D/g, '');
  const generatedInviteUrl =
    cleanAppId.length >= 15
      ? `https://discord.com/oauth2/authorize?client_id=${cleanAppId}&permissions=66560&scope=bot`
      : '';

  const discordInstructions = (
    <div className="space-y-3 text-xs text-[#B5BAC1]">
      <div className="rounded-xl border border-[#5865F2]/40 bg-[#5865F2]/10 p-3.5 space-y-1.5 text-[#E0E7FF]">
        <p className="font-bold text-white">Cómo configurar el bot de Discord:</p>
        <ol className="list-decimal space-y-1.5 pl-4 leading-relaxed">
          <li>
            En el portal de desarrolladores de Discord, crea una app. En{' '}
            <strong>General Information</strong> copia el <strong>Application ID</strong>.
          </li>
          <li>
            Ve a <strong>Bot</strong> → pulsa <strong>Reset Token</strong> y guarda ese token en{' '}
            <strong>AI Studio → Secretos</strong> con el nombre{' '}
            <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-[#93C5FD]">
              DISCORD_BOT_TOKEN
            </code>{' '}
            (así no lo pegas aquí).
          </li>
          <li>
            En <strong>Bot → Privileged Gateway Intents</strong>, activa{' '}
            <strong>Message Content Intent</strong> si también quieres importar mensajes.
          </li>
          <li>
            Para invitarlo con permisos sin pelearte con OAuth2: pega tu{' '}
            <strong>Application ID</strong> abajo para generar el enlace directo (incluye{' '}
            <em>View Channels</em> y <em>Read Message History</em>). En el portal moderno de
            Discord, los permisos solo aparecen en <strong>OAuth2 → URL Generator</strong>{' '}
            después de marcar la casilla <strong>bot</strong> en <em>Scopes</em>.
          </li>
          <li>
            En Discord activa <em>Ajustes → Avanzado → Modo desarrollador</em>, clic derecho en
            tu servidor y elige <strong>Copiar ID del servidor</strong> (Guild ID).
          </li>
        </ol>
      </div>

      {/* Built-in OAuth2 invite URL generator */}
      <div className="rounded-xl border border-white/10 bg-[#1E1F22] p-3 space-y-2">
        <label className="block font-semibold text-[#E5E7EB]">
          Generador rápido de invitación (Application ID / Client ID)
        </label>
        <input
          type="text"
          value={discordAppId}
          onChange={(e) => setDiscordAppId(e.target.value)}
          placeholder="Ej: 123456789012345678"
          className="h-9 w-full rounded-lg bg-[#2B2D31] px-3 font-mono text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
        />
        {generatedInviteUrl ? (
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={generatedInviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center rounded-lg bg-[#5865F2] px-3 text-xs font-semibold text-white hover:bg-[#4752C4]"
            >
              Abrir enlace para invitar bot
            </a>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(generatedInviteUrl).catch(() => {});
                setInviteCopied(true);
                window.setTimeout(() => setInviteCopied(false), 1500);
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/15 px-2.5 text-xs text-[#E5E7EB] hover:bg-white/10"
            >
              {inviteCopied ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{inviteCopied ? 'Copiado' : 'Copiar link'}</span>
            </button>
          </div>
        ) : (
          <p className="text-[11px] text-[#949BA4]">
            Pega el Application ID para crear automáticamente el link de OAuth2 con los permisos exactos.
          </p>
        )}
      </div>

      {discordBotTokenConfigured ? (
        <p className="rounded-lg border border-[#22C55E]/35 bg-[#22C55E]/10 px-3 py-2 text-[11px] font-medium text-[#86EFAC]">
          ✓ Token detectado automáticamente desde Secretos (<code className="font-mono">DISCORD_BOT_TOKEN</code>). No necesitas pegarlo aquí.
        </p>
      ) : (
        <p className="text-[11px] text-[#FCD34D]">
          Tip: Agrega <code className="font-mono">DISCORD_BOT_TOKEN</code> en AI Studio → Secretos para no pegarlo dentro de la app.
        </p>
      )}

      <div>
        <label className="mb-1 block font-semibold text-[#E5E7EB]">
          ID del servidor (Guild ID)
        </label>
        <input
          type="text"
          value={discordGuildId}
          onChange={(e) => setDiscordGuildId(e.target.value)}
          placeholder="Ej: 123456789012345678"
          className="h-10 w-full rounded-xl bg-[#1E1F22] px-3 font-mono text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
        />
      </div>

      {!discordBotTokenConfigured && (
        <div>
          <label className="mb-1 block font-semibold text-[#E5E7EB]">
            Bot Token (opcional si ya lo pusiste en Secretos)
          </label>
          <input
            type="password"
            value={discordToken}
            onChange={(e) => setDiscordToken(e.target.value)}
            placeholder="Pega aquí el token solo para esta importación"
            autoComplete="off"
            className="h-10 w-full rounded-xl bg-[#1E1F22] px-3 font-mono text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#5865F2]"
          />
        </div>
      )}

      <label className="flex items-center gap-2 text-xs text-[#E5E7EB]">
        <input
          type="checkbox"
          checked={importMsgs}
          onChange={(e) => setImportMsgs(e.target.checked)}
          className="rounded accent-[#5865F2]"
        />
        <span>Importar también los últimos mensajes de cada canal de texto</span>
      </label>

      <button
        type="button"
        disabled={saving}
        onClick={() => void handleDiscordImport()}
        className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#5865F2] text-sm font-semibold text-white hover:bg-[#4752C4] disabled:opacity-50"
      >
        <Download className="h-4 w-4" />
        <span>{saving ? 'Importando servidor…' : 'Importar servidor de Discord'}</span>
      </button>
    </div>
  );

  // Full Settings modal (matching Foto 1 layout!)
  if (mode === 'settings' && server) {
    const sortedChannels = [...server.channels].sort((a, b) => a.position - b.position);
    const activePermCh = sortedChannels.find((c) => c.id === permChannelId) ?? sortedChannels[0];
    const activePermRole = server.roles.find((r) => r.id === permRoleId) ?? server.roles[0];
    const activeOverride = activePermCh?.overrides?.find((o) => o.roleId === activePermRole?.id);

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-5 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="flex h-[88vh] w-full max-w-[900px] overflow-hidden rounded-2xl border border-white/10 bg-[#232428] text-[#F2F3F5] shadow-2xl">
          {/* Left Settings Nav */}
          <aside className="flex w-40 shrink-0 flex-col border-r border-white/10 bg-[#1E1F22] p-3 sm:w-52">
            <p className="mb-3 truncate px-2 text-[11px] font-bold uppercase tracking-wider text-[#949BA4]">
              {server.name}
            </p>
            <nav className="space-y-1">
              {(
                [
                  { id: 'overview', label: 'Resumen', icon: Server },
                  { id: 'roles', label: 'Roles', icon: Shield },
                  { id: 'channels', label: 'Canales y permisos', icon: Hash },
                  { id: 'members', label: 'Miembros', icon: Users },
                  { id: 'bots', label: 'Bots', icon: Bot },
                  { id: 'discord', label: 'Importar Discord', icon: Download },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setSettingsTab(id);
                    setError(null);
                    setStatusMsg(null);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                    settingsTab === id
                      ? 'bg-[#35373C] text-white'
                      : 'text-[#949BA4] hover:bg-white/5 hover:text-[#E5E7EB]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </nav>
          </aside>

          {/* Main Settings Content */}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
              <h2 className="font-display text-lg font-bold capitalize">
                {settingsTab === 'overview'
                  ? 'Resumen'
                  : settingsTab === 'roles'
                    ? 'Roles'
                    : settingsTab === 'channels'
                      ? 'Canales y permisos'
                      : settingsTab === 'members'
                        ? 'Miembros'
                        : settingsTab === 'bots'
                          ? 'Bots del servidor'
                          : 'Importar desde Discord'}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#949BA4] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="chat-scroll flex-1 overflow-y-auto p-5">
              {error && (
                <div className="mb-4 rounded-xl bg-red-500/15 px-3.5 py-2 text-xs text-red-300">
                  {error}
                </div>
              )}
              {statusMsg && (
                <div className="mb-4 rounded-xl bg-[#14B8A6]/15 px-3.5 py-2 text-xs text-[#5EEAD4]">
                  {statusMsg}
                </div>
              )}

              {/* OVERVIEW */}
              {settingsTab === 'overview' && (
                <form onSubmit={(e) => void handleMainSubmit(e)} className="max-w-lg space-y-4">
                  <div className="relative h-28 overflow-hidden rounded-xl bg-[#14171A]">
                    {bannerUrl && (
                      <img src={bannerUrl} alt="" className="h-full w-full object-cover" />
                    )}
                    <button
                      type="button"
                      onClick={() => bannerRef.current?.click()}
                      disabled={uploading}
                      className="absolute right-2 top-2 rounded-lg bg-black/60 px-2.5 py-1 text-xs font-medium text-white"
                    >
                      {bannerUrl ? 'Cambiar banner' : 'Banner / GIF'}
                    </button>
                    <input
                      ref={bannerRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={(e) => void handleUpload(e, setBannerUrl)}
                      className="hidden"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => iconRef.current?.click()}
                      className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-white/20 bg-[#1E1F22]"
                    >
                      {iconUrl ? (
                        <img src={iconUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <ImagePlus className="h-5 w-5 text-[#949BA4]" />
                      )}
                    </button>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="h-10 flex-1 rounded-xl bg-[#1E1F22] px-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
                    />
                    <input
                      ref={iconRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={(e) => void handleUpload(e, setIconUrl)}
                      className="hidden"
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Descripción del servidor..."
                    className="w-full rounded-xl bg-[#1E1F22] p-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
                  />
                  <div className="flex items-center justify-between rounded-xl bg-[#1E1F22] px-3.5 py-2.5 text-xs">
                    <span>
                      Código de invitación:{' '}
                      <strong className="font-mono text-[#2DD4BF]">{server.inviteCode}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(server.inviteCode).catch(() => {});
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1200);
                      }}
                      className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-1 hover:bg-white/20"
                    >
                      {copied ? <Check className="h-3 w-3 text-[#4ADE80]" /> : <Copy className="h-3 w-3" />}
                      <span>{copied ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-10 rounded-xl bg-[#F97316] px-5 text-sm font-semibold text-white hover:bg-[#EA580C]"
                  >
                    {saving ? 'Guardando…' : 'Guardar cambios'}
                  </button>
                </form>
              )}

              {/* ROLES (Matching Foto 1 + expanded permissions!) */}
              {settingsTab === 'roles' && (
                <div>
                  <p className="mb-4 text-xs text-[#949BA4]">
                    Los roles dan colores y poderes. El rol más alto muestra su color primero.
                  </p>
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-[200px_1fr]">
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => void handleCreateRole()}
                        className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#F97316] text-xs font-bold text-white hover:bg-[#EA580C]"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Crear rol</span>
                      </button>
                      <div className="space-y-1">
                        {server.roles.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => selectRole(r)}
                            className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                              selectedRoleId === r.id
                                ? 'bg-[#35373C] text-white'
                                : 'text-[#B5BAC1] hover:bg-white/5'
                            }`}
                          >
                            <span
                              className="h-3 w-3 shrink-0 rounded-full border border-white/15"
                              style={{ backgroundColor: r.color || '#6B7280' }}
                            />
                            <span className="truncate">{r.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {selectedRole ? (
                      <div className="space-y-4">
                        <div>
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#949BA4]">
                            Nombre del rol
                          </label>
                          <input
                            type="text"
                            value={roleName}
                            disabled={selectedRole.isDefault}
                            onChange={(e) => setRoleName(e.target.value)}
                            className="mt-1.5 h-10 w-full rounded-xl bg-[#1E1F22] px-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#F97316] disabled:opacity-60"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#949BA4]">
                            Color del rol
                          </label>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {ROLE_COLOR_PRESETS.map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                onClick={() => setRoleColor(hex)}
                                className={`h-8 w-8 rounded-lg transition-transform ${
                                  roleColor.toLowerCase() === hex.toLowerCase()
                                    ? 'scale-110 ring-2 ring-white'
                                    : ''
                                }`}
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                            <input
                              type="color"
                              value={roleColor || '#F97316'}
                              onChange={(e) => setRoleColor(e.target.value)}
                              title="Color personalizado"
                              className="h-8 w-8 cursor-pointer rounded-lg border-0 bg-transparent"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => setRoleColor('')}
                            className="mt-2 text-xs text-[#B5BAC1] hover:text-white"
                          >
                            Sin color
                          </button>
                          <p
                            className="mt-1.5 text-sm font-bold"
                            style={{ color: roleColor || '#F2F3F5' }}
                          >
                            {roleName || selectedRole.name}
                          </p>
                        </div>

                        <div className="flex items-center justify-between rounded-xl bg-[#1E1F22] px-3.5 py-2.5">
                          <span className="text-xs font-medium">Permitir mencionar este rol</span>
                          <button
                            type="button"
                            onClick={() => setRoleMentionable((v) => !v)}
                            className={`relative h-5 w-10 rounded-full transition-colors ${
                              roleMentionable ? 'bg-[#F97316]' : 'bg-[#4E5058]'
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                                roleMentionable ? 'left-[22px]' : 'left-0.5'
                              }`}
                            />
                          </button>
                        </div>

                        <div>
                          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#949BA4]">
                            Permisos ({PERMISSION_LIST.length})
                          </p>
                          <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#1E1F22]">
                            {PERMISSION_LIST.map((p) => {
                              const on = Boolean(rolePerms[p.key]);
                              return (
                                <div
                                  key={p.key}
                                  className="flex items-center justify-between gap-4 px-3.5 py-2.5"
                                >
                                  <div>
                                    <p className="text-xs font-bold uppercase tracking-wide text-white">
                                      {p.label}
                                    </p>
                                    <p className="text-[11px] text-[#949BA4]">{p.description}</p>
                                  </div>
                                  <button
                                    type="button"
                                    role="switch"
                                    aria-checked={on}
                                    onClick={() =>
                                      setRolePerms((prev) => ({ ...prev, [p.key]: !on }))
                                    }
                                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                                      on ? 'bg-[#14B8A6]' : 'bg-[#4E5058]'
                                    }`}
                                  >
                                    <span
                                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                                        on ? 'left-[22px]' : 'left-0.5'
                                      }`}
                                    />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-2">
                          {!selectedRole.isDefault ? (
                            <button
                              type="button"
                              onClick={() => void handleDeleteRole()}
                              className="text-xs font-semibold text-[#F87171] hover:underline"
                            >
                              Borrar rol
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#949BA4]">
                              Rol base del servidor
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleSaveRole()}
                            className="h-9 rounded-xl bg-[#F97316] px-5 text-xs font-bold text-white hover:bg-[#EA580C]"
                          >
                            {saving ? 'Guardando…' : 'Guardar cambios'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-[#949BA4]">Crea o selecciona un rol.</p>
                    )}
                  </div>
                </div>
              )}

              {/* CHANNELS: Reorder + Per-Role Overrides */}
              {settingsTab === 'channels' && (
                <div className="space-y-6">
                  <div>
                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#949BA4]">
                      Ordenar canales
                    </h3>
                    <div className="space-y-1.5">
                      {sortedChannels.map((ch, idx) => (
                        <div
                          key={ch.id}
                          className="flex items-center justify-between rounded-xl bg-[#1E1F22] px-3 py-2 text-sm"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {ch.type === 'voice' ? (
                              <Volume2 className="h-4 w-4 text-[#949BA4]" />
                            ) : ch.type === 'info' ? (
                              <Info className="h-4 w-4 text-[#949BA4]" />
                            ) : ch.type === 'announcement' ? (
                              <Megaphone className="h-4 w-4 text-[#949BA4]" />
                            ) : (
                              <Hash className="h-4 w-4 text-[#949BA4]" />
                            )}
                            <span className="truncate font-medium">{ch.name}</span>
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[#949BA4]">
                              {ch.category}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => void handleMoveChannel(idx, -1)}
                              aria-label="Subir canal"
                              className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/10 disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === sortedChannels.length - 1}
                              onClick={() => void handleMoveChannel(idx, 1)}
                              aria-label="Bajar canal"
                              className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/10 disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteChannel(ch.id)}
                              aria-label="Eliminar canal"
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-[#949BA4] hover:bg-red-500/20 hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {activePermCh && activePermRole && (
                    <div>
                      <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#949BA4]">
                        Permisos por canal
                      </h3>
                      <div className="mb-3 grid grid-cols-2 gap-2">
                        <select
                          value={activePermCh.id}
                          onChange={(e) => setPermChannelId(Number(e.target.value))}
                          className="h-10 rounded-xl bg-[#1E1F22] px-3 text-xs font-semibold text-white"
                        >
                          {sortedChannels.map((c) => (
                            <option key={c.id} value={c.id}>
                              #{c.name}
                            </option>
                          ))}
                        </select>
                        <select
                          value={activePermRole.id}
                          onChange={(e) => setPermRoleId(Number(e.target.value))}
                          className="h-10 rounded-xl bg-[#1E1F22] px-3 text-xs font-semibold text-white"
                        >
                          {server.roles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#1E1F22]">
                        {CHANNEL_OVERRIDE_PERMISSIONS.map((p) => {
                          const isAllow = Boolean(activeOverride?.allow.includes(p.key));
                          const isDeny = Boolean(activeOverride?.deny.includes(p.key));
                          return (
                            <div
                              key={p.key}
                              className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                            >
                              <span className="text-xs font-semibold">{p.label}</span>
                              <div className="inline-flex overflow-hidden rounded-lg border border-white/15">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleSetChannelOverride(
                                      activePermCh.id,
                                      activePermRole.id,
                                      p.key,
                                      'deny',
                                    )
                                  }
                                  className={`px-2.5 py-1 text-xs font-bold ${
                                    isDeny ? 'bg-red-500 text-white' : 'text-[#949BA4] hover:bg-white/10'
                                  }`}
                                >
                                  ✕
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleSetChannelOverride(
                                      activePermCh.id,
                                      activePermRole.id,
                                      p.key,
                                      'inherit',
                                    )
                                  }
                                  className={`px-2.5 py-1 text-xs font-bold ${
                                    !isAllow && !isDeny
                                      ? 'bg-[#4E5058] text-white'
                                      : 'text-[#949BA4] hover:bg-white/10'
                                  }`}
                                >
                                  /
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleSetChannelOverride(
                                      activePermCh.id,
                                      activePermRole.id,
                                      p.key,
                                      'allow',
                                    )
                                  }
                                  className={`px-2.5 py-1 text-xs font-bold ${
                                    isAllow ? 'bg-[#22C55E] text-white' : 'text-[#949BA4] hover:bg-white/10'
                                  }`}
                                >
                                  ✓
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* MEMBERS */}
              {settingsTab === 'members' && (
                <div className="space-y-2.5">
                  {server.members.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl border border-white/10 bg-[#1E1F22] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            src={m.user.avatarUrl}
                            name={m.user.displayName || m.user.username}
                            size="sm"
                            online={m.user.online}
                            showPresence
                          />
                          <div className="min-w-0">
                            <p
                              className="truncate text-sm font-bold"
                              style={m.topRoleColor ? { color: m.topRoleColor } : undefined}
                            >
                              {m.user.displayName || m.user.username}
                            </p>
                            <p className="text-[11px] text-[#949BA4]">
                              @{m.user.username} · {m.role}
                            </p>
                          </div>
                        </div>
                        {m.role !== 'owner' && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleKickBan(m.userId, false)}
                              className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/20"
                            >
                              Expulsar
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleKickBan(m.userId, true)}
                              className="rounded-lg bg-red-500/20 px-2.5 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-500/30"
                            >
                              Banear
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {server.roles
                          .filter((r) => !r.isDefault)
                          .map((r) => {
                            const has = m.roleIds.includes(r.id);
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => void handleToggleMemberRole(m.userId, r.id, m.roleIds)}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                                  has
                                    ? 'border-[#14B8A6] bg-[#14B8A6]/20 text-white'
                                    : 'border-white/10 text-[#949BA4]'
                                }`}
                              >
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: r.color || '#6B7280' }}
                                />
                                <span>{r.name}</span>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* BOTS */}
              {settingsTab === 'bots' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {server.bots.map((bot) => {
                      const catalog = BUILTIN_BOTS.find((b) => b.botKey === bot.botKey);
                      const textChannels = server.channels.filter((c) => c.type !== 'voice');
                      return (
                        <div
                          key={bot.id}
                          className="rounded-2xl border border-white/10 bg-[#1E1F22] p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <div
                                className="flex h-10 w-10 items-center justify-center rounded-xl text-xl"
                                style={{ backgroundColor: bot.avatarColor }}
                              >
                                {catalog?.emoji || '🤖'}
                              </div>
                              <div>
                                <p className="font-display text-sm font-bold text-white">
                                  {bot.name}
                                </p>
                                <p className="text-[11px] text-[#949BA4]">
                                  {catalog?.category || 'Bot propio'} · Prefijo{' '}
                                  <code className="text-[#2DD4BF]">{bot.prefix}</code>
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleUpdateBot(bot, { enabled: !bot.enabled })}
                              className={`relative h-6 w-11 rounded-full transition-colors ${
                                bot.enabled ? 'bg-[#14B8A6]' : 'bg-[#4E5058]'
                              }`}
                            >
                              <span
                                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                                  bot.enabled ? 'left-[22px]' : 'left-0.5'
                                }`}
                              />
                            </button>
                          </div>

                          <p className="text-xs text-[#B5BAC1]">{bot.description}</p>

                          {catalog && (
                            <div className="flex flex-wrap gap-1">
                              {catalog.commands.map((c) => (
                                <span
                                  key={c.cmd}
                                  title={c.desc}
                                  className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-[#2DD4BF]"
                                >
                                  {c.cmd}
                                </span>
                              ))}
                            </div>
                          )}

                          {(bot.botKey === 'anfitrion' ||
                            bot.botKey === 'cronica' ||
                            bot.botKey === 'centinela') && (
                            <select
                              value={bot.channelId ?? ''}
                              onChange={(e) =>
                                void handleUpdateBot(bot, {
                                  channelId: e.target.value ? Number(e.target.value) : null,
                                })
                              }
                              className="h-8 w-full rounded-lg bg-[#2B2D31] px-2 text-xs text-white"
                            >
                              <option value="">Canal automático / mismo canal</option>
                              {textChannels.map((c) => (
                                <option key={c.id} value={c.id}>
                                  #{c.name}
                                </option>
                              ))}
                            </select>
                          )}

                          {bot.botKey === 'anfitrion' && (
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                value={
                                  welcomeDraft[bot.id] ??
                                  String(bot.config?.['welcomeMessage'] || '¡Bienvenido/a {usuario} a {servidor}!')
                                }
                                onChange={(e) =>
                                  setWelcomeDraft((p) => ({ ...p, [bot.id]: e.target.value }))
                                }
                                className="h-8 flex-1 rounded-lg bg-[#2B2D31] px-2 text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const msgVal =
                                    welcomeDraft[bot.id] ??
                                    String(
                                      bot.config?.['welcomeMessage'] ||
                                        '¡Bienvenido/a {usuario} a {servidor}!',
                                    );
                                  void handleUpdateBot(bot, {
                                    config: {
                                      ...bot.config,
                                      welcomeMessage: msgVal,
                                    },
                                  });
                                }}
                                className="rounded-lg bg-[#14B8A6] px-2 text-[11px] font-semibold text-white"
                              >
                                OK
                              </button>
                            </div>
                          )}

                          {bot.botKey === 'centinela' && (
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                placeholder="Palabras bloqueadas (coma)"
                                value={
                                  wordsDraft[bot.id] ??
                                  (Array.isArray(bot.config?.['blockedWords'])
                                    ? bot.config['blockedWords'].join(', ')
                                    : '')
                                }
                                onChange={(e) =>
                                  setWordsDraft((p) => ({ ...p, [bot.id]: e.target.value }))
                                }
                                className="h-8 flex-1 rounded-lg bg-[#2B2D31] px-2 text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const rawWords =
                                    wordsDraft[bot.id] ??
                                    (Array.isArray(bot.config?.['blockedWords'])
                                      ? bot.config['blockedWords'].join(', ')
                                      : '');
                                  void handleUpdateBot(bot, {
                                    config: {
                                      ...bot.config,
                                      blockedWords: rawWords
                                        .split(',')
                                        .map((w) => w.trim())
                                        .filter(Boolean),
                                    },
                                  });
                                }}
                                className="rounded-lg bg-[#14B8A6] px-2 text-[11px] font-semibold text-white"
                              >
                                OK
                              </button>
                            </div>
                          )}

                          {bot.enabled && (
                            <button
                              type="button"
                              onClick={() => void handleTestBot(bot)}
                              className="h-7 w-full rounded-lg border border-[#14B8A6]/40 bg-[#14B8A6]/10 text-[11px] font-semibold text-[#5EEAD4] hover:bg-[#14B8A6]/20"
                            >
                              Probar bot en el canal
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Create custom bot */}
                  <div className="rounded-2xl border border-dashed border-white/20 bg-[#1E1F22] p-4 space-y-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                      Crear bot propio (Webhook / API)
                    </h4>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={newBotName}
                        onChange={(e) => setNewBotName(e.target.value)}
                        placeholder="Nombre del bot"
                        className="h-9 rounded-lg bg-[#2B2D31] px-3 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={newBotDesc}
                        onChange={(e) => setNewBotDesc(e.target.value)}
                        placeholder="Descripción corta"
                        className="h-9 rounded-lg bg-[#2B2D31] px-3 text-xs text-white"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCreateCustomBot()}
                      disabled={saving}
                      className="h-9 rounded-lg bg-[#14B8A6] px-4 text-xs font-semibold text-white hover:bg-[#0D9488]"
                    >
                      Generar bot y token
                    </button>
                    {revealedToken && (
                      <div className="rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-2.5 text-xs">
                        <p className="font-semibold text-[#FDE68A]">
                          Guarda este token ahora (no se volverá a mostrar):
                        </p>
                        <code className="mt-1 block break-all font-mono text-[11px] text-white">
                          {revealedToken}
                        </code>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* IMPORT DISCORD */}
              {settingsTab === 'discord' && discordInstructions}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Create/Join/Import OR Create Channel modal
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={(e) => void handleMainSubmit(e)}
        className="chat-scroll max-h-[90vh] w-full max-w-[490px] overflow-y-auto rounded-2xl border border-white/10 bg-[#232428] text-[#F2F3F5] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2">
            <Server className="h-5 w-5 text-[#14B8A6]" />
            <h2 className="font-display text-lg font-bold">
              {mode === 'create-channel' ? 'Crear canal' : 'Servidores'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#949BA4] hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {mode === 'create-or-join' && (
            <div className="grid grid-cols-3 rounded-xl bg-[#1E1F22] p-1">
              {(
                [
                  { id: 'create', label: 'Crear' },
                  { id: 'join', label: 'Unirme' },
                  { id: 'import', label: 'Importar Discord' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setCreateTab(t.id);
                    setError(null);
                    setStatusMsg(null);
                  }}
                  className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
                    createTab === t.id ? 'bg-[#35373C] text-white' : 'text-[#949BA4]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-500/15 px-3.5 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}
          {statusMsg && (
            <div className="rounded-xl bg-[#14B8A6]/15 px-3.5 py-2.5 text-xs text-[#5EEAD4]">
              {statusMsg}
            </div>
          )}

          {mode === 'create-or-join' && createTab === 'import' ? (
            discordInstructions
          ) : mode === 'create-or-join' && createTab === 'join' ? (
            <>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#B5BAC1]">
                  Código de invitación
                </label>
                <input
                  type="text"
                  required
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Ej: aB3xK9mQ"
                  className="h-11 w-full rounded-xl bg-[#1E1F22] px-3.5 font-mono text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="flex h-11 w-full items-center justify-center rounded-xl bg-[#14B8A6] text-sm font-semibold text-white hover:bg-[#0D9488]"
              >
                {saving ? 'Entrando…' : 'Unirse al servidor'}
              </button>
            </>
          ) : mode === 'create-channel' ? (
            <div className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'text', label: 'Texto', icon: Hash },
                    { id: 'voice', label: 'Voz', icon: Volume2 },
                    { id: 'info', label: 'Información', icon: Info },
                    { id: 'announcement', label: 'Anuncios', icon: Megaphone },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setChType(id);
                      setChCategory(
                        id === 'voice'
                          ? 'Voz'
                          : id === 'info' || id === 'announcement'
                            ? 'Información'
                            : 'Texto',
                      );
                    }}
                    className={`flex h-11 items-center gap-2 rounded-xl border px-3 text-xs font-semibold ${
                      chType === id
                        ? 'border-[#14B8A6] bg-[#14B8A6]/15 text-[#5EEAD4]'
                        : 'border-white/10 text-[#B5BAC1]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <input
                type="text"
                required
                value={chName}
                onChange={(e) => setChName(e.target.value)}
                placeholder={chType === 'voice' ? 'Sala gaming' : 'nuevo-canal'}
                maxLength={40}
                className="h-10 w-full rounded-xl bg-[#1E1F22] px-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
              />
              <input
                type="text"
                value={chCategory}
                onChange={(e) => setChCategory(e.target.value)}
                placeholder="Categoría"
                maxLength={32}
                className="h-10 w-full rounded-xl bg-[#1E1F22] px-3 text-sm text-white focus:outline-none"
              />
              <input
                type="text"
                value={chTopic}
                onChange={(e) => setChTopic(e.target.value)}
                placeholder="Tema (opcional)"
                maxLength={200}
                className="h-10 w-full rounded-xl bg-[#1E1F22] px-3 text-sm text-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={saving}
                className="flex h-11 w-full items-center justify-center rounded-xl bg-[#14B8A6] text-sm font-semibold text-white hover:bg-[#0D9488]"
              >
                {saving ? 'Creando…' : 'Crear canal'}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative h-24 overflow-hidden rounded-xl bg-[#0F2422]">
                {bannerUrl && (
                  <img src={bannerUrl} alt="" className="h-full w-full object-cover" />
                )}
                <button
                  type="button"
                  onClick={() => bannerRef.current?.click()}
                  disabled={uploading}
                  className="absolute right-2 top-2 rounded-lg bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white"
                >
                  {bannerUrl ? 'Cambiar banner' : 'Banner / GIF'}
                </button>
                <input
                  ref={bannerRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => void handleUpload(e, setBannerUrl)}
                  className="hidden"
                />
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => iconRef.current?.click()}
                  disabled={uploading}
                  className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-white/20 bg-[#1E1F22]"
                >
                  {iconUrl ? (
                    <img src={iconUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <ImagePlus className="h-5 w-5 text-[#949BA4]" />
                  )}
                </button>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej: La Banda"
                  maxLength={60}
                  className="h-10 flex-1 rounded-xl bg-[#1E1F22] px-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#14B8A6]"
                />
                <input
                  ref={iconRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => void handleUpload(e, setIconUrl)}
                  className="hidden"
                />
              </div>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descripción opcional..."
                maxLength={240}
                className="w-full resize-none rounded-xl bg-[#1E1F22] px-3 py-2 text-sm text-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={saving || uploading}
                className="flex h-11 w-full items-center justify-center rounded-xl bg-[#14B8A6] text-sm font-semibold text-white hover:bg-[#0D9488]"
              >
                {saving ? 'Creando…' : 'Crear servidor'}
              </button>
            </div>
          )}
        </div>
      </form>
    </div>
  );
}
