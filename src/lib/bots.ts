export interface BuiltinBotSpec {
  botKey: string;
  name: string;
  category: 'Moderación' | 'Bienvenidas' | 'Minijuegos' | 'Utilidades' | 'Registros' | 'Social';
  description: string;
  avatarColor: string;
  emoji: string;
  commands: Array<{ cmd: string; desc: string }>;
  defaultConfig: Record<string, unknown>;
}

export const BUILTIN_BOTS: BuiltinBotSpec[] = [
  {
    botKey: 'centinela',
    name: 'Centinela',
    category: 'Moderación',
    description:
      'Auto-moderación en tiempo real: filtra palabras prohibidas, exceso de mayúsculas y spam, lleva conteo de advertencias y limpia mensajes.',
    avatarColor: '#EF4444',
    emoji: '🛡️',
    commands: [
      { cmd: '!warn @usuario [motivo]', desc: 'Añade una advertencia al miembro.' },
      { cmd: '!warns [@usuario]', desc: 'Consulta advertencias acumuladas.' },
      { cmd: '!limpiar <1-25>', desc: 'Borra los últimos mensajes del canal.' },
      { cmd: '!reglas', desc: 'Publica las reglas configuradas del servidor.' },
    ],
    defaultConfig: {
      blockedWords: ['spam', 'scam'],
      filterCaps: false,
      rulesText: '1. Respeta a todos.\n2. Sin spam ni enlaces maliciosos.\n3. Usa cada canal para su tema.',
    },
  },
  {
    botKey: 'anfitrion',
    name: 'Anfitrión',
    category: 'Bienvenidas',
    description:
      'Da la bienvenida automática a cada nuevo miembro con mensajes personalizables y puede asignar un rol inicial automáticamente.',
    avatarColor: '#10B981',
    emoji: '👋',
    commands: [
      { cmd: '!bienvenida', desc: 'Prueba el mensaje de bienvenida configurado.' },
    ],
    defaultConfig: {
      welcomeMessage: '¡Bienvenido/a {usuario} a {servidor}! Pásala increíble por aquí.',
      autoRoleId: null,
    },
  },
  {
    botKey: 'chispas',
    name: 'Chispas',
    category: 'Minijuegos',
    description:
      'Juegos rápidos para el chat con tabla de puntos por servidor: dados, moneda, bola mágica, trivia, piedra-papel-tijera y conteo.',
    avatarColor: '#F59E0B',
    emoji: '🎲',
    commands: [
      { cmd: '!dado [caras]', desc: 'Lanza un dado (por defecto 6 caras).' },
      { cmd: '!moneda', desc: 'Cara o cruz.' },
      { cmd: '!8ball <pregunta>', desc: 'Oráculo rápido.' },
      { cmd: '!ppt <piedra|papel|tijera>', desc: 'Juega contra el bot (+10 pts).' },
      { cmd: '!trivia', desc: 'Lanza una pregunta rápida.' },
      { cmd: '!ranking', desc: 'Muestra el top de puntos del servidor.' },
    ],
    defaultConfig: {},
  },
  {
    botKey: 'reloj',
    name: 'Reloj',
    category: 'Utilidades',
    description:
      'Herramientas rápidas para organizar el servidor: crear encuestas por comando, elegir opciones al azar y consultar la hora.',
    avatarColor: '#6366F1',
    emoji: '⏱️',
    commands: [
      { cmd: '!elegir op1, op2, op3', desc: 'Elige una opción al azar.' },
      { cmd: '!encuesta Pregunta | Op1 | Op2', desc: 'Crea una encuesta interactiva.' },
      { cmd: '!hora', desc: 'Muestra la fecha y hora actual.' },
    ],
    defaultConfig: {},
  },
  {
    botKey: 'cronica',
    name: 'Crónica',
    category: 'Registros',
    description:
      'Guarda un historial automático de eventos del servidor: mensajes eliminados, nuevos miembros, canales creados y cambios de roles.',
    avatarColor: '#3B82F6',
    emoji: '📜',
    commands: [{ cmd: '!estado', desc: 'Confirma que el registro está activo.' }],
    defaultConfig: {
      logDeletes: true,
      logJoins: true,
      logChannels: true,
    },
  },
  {
    botKey: 'ritmo',
    name: 'Ritmo',
    category: 'Social',
    description:
      'Dinámicas para romper el hielo: frases del día, retos creativos y compatibilidad entre amigos.',
    avatarColor: '#EC4899',
    emoji: '✨',
    commands: [
      { cmd: '!frase', desc: 'Comparte una frase aleatoria.' },
      { cmd: '!reto', desc: 'Propone un reto rápido para el grupo.' },
      { cmd: '!ship @u1 @u2', desc: 'Calcula la compatibilidad de dos personas.' },
    ],
    defaultConfig: {},
  },
];

export function getBuiltinBotSpec(botKey: string): BuiltinBotSpec | undefined {
  return BUILTIN_BOTS.find((b) => b.botKey === botKey);
}
