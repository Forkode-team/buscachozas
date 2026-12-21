import nodemailer from 'nodemailer';
import { getSecurityLevel, parseSecurityScore, type SecurityLevel } from './parser';
import { formatSecurity } from './presentation';
import {
  HOMICIDE_ALERT_META,
  formatShortDate,
  getHomicideAlert,
  homicideAlertText,
  type HomicideAlertLevel,
} from './security-alerts';
import type { WeeklyReportItem, WeeklySummary } from './types';

function escapeHtml(s: unknown): string {
  return String(s ?? '').replace(/[&<>"]/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] || c
  );
}

function safeHref(url: unknown): string {
  const raw = String(url ?? '').trim();
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return escapeHtml(parsed.href);
    }
  } catch {
    // ignore invalid URL
  }
  return '#';
}

function formatPriceCell(value: string | number | undefined): string {
  const raw = String(value ?? '').replace(/[^\d.,]/g, '');
  const numeric = Number(raw.replace(/[.,](?=\d{3}(?:[.,]|$))/g, '').replace(',', '.'));
  if (Number.isFinite(numeric) && numeric > 0) {
    return `₡${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(numeric)}`;
  }
  return `₡${escapeHtml(value ?? '')}`;
}

// Only higher incidence gets a color. A lower index is not "safe", so it stays
// in the regular text color.
const SEC_COLORS: Partial<Record<SecurityLevel, string>> = {
  high: '#991b1b',
  warn: '#854d0e',
};
const ALERT_COLORS: Record<HomicideAlertLevel, string> = {
  fuerte: '#991b1b',
  sobre_pais: '#854d0e',
};

function renderRows(
  items: WeeklyReportItem[],
  extraCol: (item: WeeklyReportItem) => string,
  showSecurity = true
): string {
  return items
    .map((x) => {
      const extraText = extraCol(x);
      // Read the score only from the security text, never from the phone or
      // the fit percentage that share the cell.
      const secText = String(x.indice_seguridad ?? '');
      const secLevel = showSecurity && secText
        ? getSecurityLevel(parseSecurityScore(secText), secText)
        : 'none';
      const secColor = SEC_COLORS[secLevel];
      const alert = showSecurity
        ? getHomicideAlert({
            secDetail: x.detalle_criminalidad,
            zone: x.zona_exacta,
            canton: x.canton,
          })
        : null;
      const alertHtml = alert
        ? `<br><strong style="color:${ALERT_COLORS[alert.level]}">⚠ ${escapeHtml(homicideAlertText(alert))} · ${escapeHtml(alert.district)}</strong>`
        : '';
      const extraHtml = (secColor
        ? `<span style="color:${secColor};font-weight:700">${escapeHtml(extraText)}</span>`
        : escapeHtml(extraText)) + alertHtml;
      return (
        `<tr>` +
        `<td style="padding:8px 10px;border:1px solid #d0d7de">${escapeHtml(x.zona_exacta)}</td>` +
        `<td style="padding:8px 10px;border:1px solid #d0d7de;white-space:nowrap">${formatPriceCell(x.precio_crc)}</td>` +
        `<td style="padding:8px 10px;border:1px solid #d0d7de">${extraHtml}</td>` +
        `<td style="padding:8px 10px;border:1px solid #d0d7de;white-space:nowrap"><a href="${safeHref(x.url)}" style="color:#1172a1;font-weight:600">Ver anuncio</a></td>` +
        `</tr>`
      );
    })
    .join('');
}

export function buildWeeklyReportHtml(summary: WeeklySummary, appUrl: string): {
  subject: string;
  html: string;
} {
  const est = Array.isArray(summary.nuevas_estrictas) ? summary.nuevas_estrictas : [];
  const flex = Array.isArray(summary.nuevas_flexibles) ? summary.nuevas_flexibles : [];
  const bajas = Array.isArray(summary.bajas_detectadas) ? summary.bajas_detectadas : [];

  const subject = `Alquileres CR: ${est.length} estrictas, ${flex.length} flexibles y ${bajas.length} bajas`;

  const html = `
  <div style="font-family:Inter,Arial,sans-serif;color:#0e1d29;max-width:760px;line-height:1.45">
    <h2 style="margin:0 0 8px;color:#0e1d29">Resumen Semanal · Alquileres Costa Rica</h2>
    <p style="margin:0 0 14px;color:#475467">
      Nuevas estrictas: <strong>${est.length}</strong> ·
      Nuevas flexibles (≥60%): <strong>${flex.length}</strong> ·
      Bajas detectadas: <strong>${bajas.length}</strong>
    </p>
    <p style="margin:0 0 20px">
      <a href="${safeHref(appUrl)}" style="background:#1172a1;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block">Abrir Visor Web</a>
    </p>
    ${
      est.length
        ? `<h3 style="margin:18px 0 8px;color:#0e1d29">Nuevas Opciones Estrictas (100%)</h3>
           <table style="border-collapse:collapse;width:100%;font-size:14px">
             <thead><tr style="background:#f0f6f9;text-align:left">
               <th style="padding:8px 10px;border:1px solid #d0d7de">Zona</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Precio</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Seguridad / Tel</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Link</th>
             </tr></thead>
             <tbody>${renderRows(est, (x) => `${formatSecurity(x.indice_seguridad || '')} · ${x.telefono_contacto || ''}`)}</tbody>
           </table>`
        : ''
    }
    ${
      flex.length
        ? `<h3 style="margin:18px 0 8px;color:#0e1d29">Nuevas Opciones Flexibles (≥60%)</h3>
           <table style="border-collapse:collapse;width:100%;font-size:14px">
             <thead><tr style="background:#f0f6f9;text-align:left">
               <th style="padding:8px 10px;border:1px solid #d0d7de">Zona</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Precio</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Ajuste y Seguridad</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Link</th>
             </tr></thead>
             <tbody>${renderRows(flex, (x) => `${x.porcentaje_ajuste || ''} · ${formatSecurity(x.indice_seguridad || '')}`)}</tbody>
           </table>`
        : ''
    }
    ${
      bajas.length
        ? `<h3 style="margin:18px 0 8px;color:#912018">Publicaciones Desactivadas / Caídas</h3>
           <table style="border-collapse:collapse;width:100%;font-size:14px">
             <thead><tr style="background:#fef3f2;text-align:left">
               <th style="padding:8px 10px;border:1px solid #d0d7de">Zona</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Precio</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Motivo</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Link</th>
             </tr></thead>
             <tbody>${renderRows(bajas, (x) => `${x.favorita ? '[FAVORITA] ' : ''}${x.motivo || 'Inactivo'}`, false)}</tbody>
           </table>`
        : ''
    }
    <p style="margin-top:20px;font-size:12px;color:#667085">
      Enviado desde Buscachozas (Next.js + Gmail SMTP) · Incidencia distrital · Índice interno de BuscaChozas con registros del OIJ y población base INEC 2022. Consultá el período y el método en el detalle de cada propiedad.
      Una menor incidencia total no significa que la zona sea segura: el índice no mide violencia letal.
      Las alertas de homicidios vienen de la auditoría del ${escapeHtml(formatShortDate(HOMICIDE_ALERT_META.audited))} y vencen el ${escapeHtml(formatShortDate(HOMICIDE_ALERT_META.expires))}.
    </p>
  </div>`;

  return { subject, html };
}

export async function sendWeeklyReportEmail(
  summary: WeeklySummary,
  appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://buscachozas-one.vercel.app'
): Promise<{ accepted: string[]; messageId: string }> {
  const user = (process.env.GMAIL_USER || '').trim();
  const pass = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  const recipients = (process.env.REPORT_RECIPIENTS || user)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (!user || !pass) {
    throw new Error('GMAIL_USER o GMAIL_APP_PASSWORD no están configuradas.');
  }
  if (!recipients.length) {
    throw new Error('REPORT_RECIPIENTS no tiene destinatarios válidos.');
  }

  const { subject, html } = buildWeeklyReportHtml(summary, appUrl);

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass },
  });

  const info = await transporter.sendMail({
    from: `"Alquileres CR" <${user}>`,
    to: recipients.join(', '),
    subject,
    html,
  });

  return {
    accepted: (info.accepted || []).map(String),
    messageId: info.messageId || '',
  };
}
