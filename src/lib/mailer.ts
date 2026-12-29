export interface SendVerificationCodeResult {
  delivered: boolean;
  devPreviewCode?: string;
}

const SANDBOX_FROM = 'Hilo <onboarding@resend.dev>';

const UNVERIFIABLE_FREE_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.es',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
]);

function extractSenderDomain(fromHeader: string): string | null {
  const angleMatch = fromHeader.match(/<([^>]+)>/);
  const addr = (angleMatch ? angleMatch[1] : fromHeader)?.trim() || '';
  const atIdx = addr.lastIndexOf('@');
  if (atIdx < 0) return null;
  const domain = addr.slice(atIdx + 1).trim().toLowerCase();
  return domain || null;
}

function resolveSenderAddress(): { from: string; usedFallbackForFreeDomain: string | null } {
  const configured = process.env['MAIL_FROM']?.trim();
  if (!configured) {
    return { from: SANDBOX_FROM, usedFallbackForFreeDomain: null };
  }
  const domain = extractSenderDomain(configured);
  if (domain && UNVERIFIABLE_FREE_DOMAINS.has(domain)) {
    return { from: SANDBOX_FROM, usedFallbackForFreeDomain: domain };
  }
  return { from: configured, usedFallbackForFreeDomain: null };
}

export function isEmailDeliveryConfigured(): boolean {
  return Boolean(process.env['RESEND_API_KEY']?.trim());
}

async function postResendEmail(params: {
  apiKey: string;
  from: string;
  toEmail: string;
  subject: string;
  text: string;
  html: string;
}): Promise<Response> {
  return fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: params.from,
      to: [params.toEmail],
      subject: params.subject,
      text: params.text,
      html: params.html,
    }),
  });
}

export async function sendVerificationCodeEmail(
  toEmail: string,
  code: string,
): Promise<SendVerificationCodeResult> {
  const apiKey = process.env['RESEND_API_KEY']?.trim();
  const { from: initialFrom, usedFallbackForFreeDomain } = resolveSenderAddress();

  if (!apiKey) {
    // Email provider is not configured in this environment yet; surface code for testing preview only.
    console.info(`[Hilo Email Preview] Código para ${toEmail}: ${code}`);
    return {
      delivered: false,
      devPreviewCode: code,
    };
  }

  if (usedFallbackForFreeDomain) {
    console.warn(
      `[Hilo Mailer] MAIL_FROM usa @${usedFallbackForFreeDomain}, que no se puede verificar en Resend. Usando ${SANDBOX_FROM} automáticamente.`,
    );
  }

  const subject = `${code} es tu código de verificación de Hilo`;
  const text = `Hola,\n\nTu código de verificación de 4 dígitos para acceder a Hilo es: ${code}\n\nEste código vence en 10 minutos. Si no creaste esta cuenta, puedes ignorar este correo.`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 440px; margin: 0 auto; padding: 32px 24px; color: #111827;">
      <p style="font-size: 18px; font-weight: 700; letter-spacing: -0.02em; margin: 0 0 16px;">Hilo</p>
      <p style="font-size: 15px; line-height: 1.5; color: #374151; margin: 0 0 24px;">
        Usa este código de 4 dígitos para verificar tu correo y activar tu cuenta:
      </p>
      <div style="background: #F3F4F6; border-radius: 12px; padding: 20px; text-align: center; font-family: monospace; font-size: 32px; font-weight: 700; letter-spacing: 0.35em; color: #0F766E; margin: 0 0 24px;">
        ${code}
      </div>
      <p style="font-size: 13px; color: #6B7280; margin: 0;">
        Este código vence en 10 minutos. Si no solicitaste esta cuenta, ignora este mensaje.
      </p>
    </div>
  `;

  try {
    let activeFrom = initialFrom;
    let response = await postResendEmail({
      apiKey,
      from: activeFrom,
      toEmail,
      subject,
      text,
      html,
    });

    if (!response.ok) {
      let errorText = await response.text().catch(() => '');
      let lower = errorText.toLowerCase();

      // If a custom MAIL_FROM domain is not verified yet, retry once with Resend's sandbox sender.
      if (
        response.status === 403 &&
        activeFrom !== SANDBOX_FROM &&
        (lower.includes('domain is not verified') || lower.includes('verify a domain'))
      ) {
        console.warn(
          `[Hilo Mailer] Dominio de MAIL_FROM no verificado en Resend; reintentando con ${SANDBOX_FROM}.`,
        );
        activeFrom = SANDBOX_FROM;
        response = await postResendEmail({
          apiKey,
          from: activeFrom,
          toEmail,
          subject,
          text,
          html,
        });
        if (response.ok) {
          return { delivered: true };
        }
        errorText = await response.text().catch(() => '');
        lower = errorText.toLowerCase();
      }

      console.error('Resend API rejected email:', response.status, errorText);
      if (
        response.status === 403 &&
        (lower.includes('only send testing emails') ||
          lower.includes('verify a domain') ||
          lower.includes('domain is not verified'))
      ) {
        throw new Error(
          'Resend no puede usar correos personales (como @gmail.com) como remitente y en modo de prueba solo envía al correo dueño de tu cuenta de Resend. Para enviar a cualquier persona, verifica un dominio propio en resend.com/domains y configúralo en MAIL_FROM.',
        );
      }
      throw new Error('No se pudo enviar el correo de verificación.');
    }

    return { delivered: true };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Resend ')) {
      throw error;
    }
    console.error('Failed to send verification email:', error);
    throw new Error('No se pudo enviar el correo de verificación.', {
      cause: error,
    });
  }
}
