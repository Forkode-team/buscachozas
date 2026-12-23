import nodemailer from 'nodemailer';
import { formatYearMonth, type FreshnessReport } from './security-freshness';
import {
  DIM_LABELS,
  MODEL_META,
  assessSecurity,
  formatShortDate,
  verdictLabel, securityContext,
  type DimKey,
  type SecurityAssessment,
} from './security-model';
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

// "Favorable relativo" uses the brand blue, never green: it compares with the
// national rate and does not mean the area is safe.
const VERDICT_COLORS: Record<SecurityAssessment['slug'], string> = {
  alta: '#991b1b',
  inter: '#854d0e',
  sin: '#475467',
  fav: '#1172a1',
};

function securityHtml(x: WeeklyReportItem): string {
  const a = assessSecurity(x.zona_exacta || '', x.canton || '', new Date(), x.id_hash);
  return (
    `<strong style="color:${VERDICT_COLORS[a.slug]}">${escapeHtml(verdictLabel(a.verdict))}</strong>` +
    ` · ${escapeHtml("Confianza " + a.confidence.toLowerCase() + " · " + securityContext(a))}` +
    (a.excluded
      ? `<br><strong style="color:#991b1b">⚠ Alerta fuerte de homicidios: oculta en la app por defecto</strong>`
      : '')
  );
}

function renderRows(
  items: WeeklyReportItem[],
  extraCol: (item: WeeklyReportItem) => string,
  showSecurity = true
): string {
  return items
    .map((x) => {
      const extraText = extraCol(x);
      const extraHtml = showSecurity
        ? `${securityHtml(x)}${extraText ? `<br>${escapeHtml(extraText)}` : ''}`
        : escapeHtml(extraText);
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
    <h2 style="margin:0 0 8px;color:#0e1d29">Resumen · Alquileres Costa Rica</h2>
    <p style="margin:0 0 14px;color:#475467">
      Agregadas estrictas: <strong>${est.length}</strong> ·
      Agregadas flexibles (≥60%): <strong>${flex.length}</strong> ·
      Bajas detectadas: <strong>${bajas.length}</strong>
    </p>
    <p style="margin:0 0 20px">
      <a href="${safeHref(appUrl)}" style="background:#1172a1;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block">Abrir Visor Web</a>
    </p>
    ${
      est.length
        ? `<h3 style="margin:18px 0 8px;color:#0e1d29">Opciones agregadas Estrictas (100%)</h3>
           <table style="border-collapse:collapse;width:100%;font-size:14px">
             <thead><tr style="background:#f0f6f9;text-align:left">
               <th style="padding:8px 10px;border:1px solid #d0d7de">Zona</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Precio</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Seguridad · Tel</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Link</th>
             </tr></thead>
             <tbody>${renderRows(est, (x) => x.telefono_contacto || '')}</tbody>
           </table>`
        : ''
    }
    ${
      flex.length
        ? `<h3 style="margin:18px 0 8px;color:#0e1d29">Opciones agregadas Flexibles (≥60%)</h3>
           <table style="border-collapse:collapse;width:100%;font-size:14px">
             <thead><tr style="background:#f0f6f9;text-align:left">
               <th style="padding:8px 10px;border:1px solid #d0d7de">Zona</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Precio</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Ajuste y Seguridad</th>
               <th style="padding:8px 10px;border:1px solid #d0d7de">Link</th>
             </tr></thead>
             <tbody>${renderRows(flex, (x) => x.porcentaje_ajuste ? `Ajuste ${x.porcentaje_ajuste}` : '')}</tbody>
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
      Enviado desde Buscachozas (Next.js + Gmail SMTP) · Seguridad: modelo auditado por distrito con registros del OIJ de ${escapeHtml(MODEL_META.window.texto)}, comparados con la tasa nacional.
      «Pocos casos registrados» no significa seguro: puede haber delitos sin denunciar. Si la ubicación es ambigua se usa el peor distrito posible. Datos actualizados el ${escapeHtml(formatShortDate(MODEL_META.generated))}; vencen el ${escapeHtml(formatShortDate(MODEL_META.expires))}.
    </p>
  </div>`;

  return { subject, html };
}

function mailConfig() {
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
  return { user, pass, recipients };
}

async function sendMail(subject: string, html: string): Promise<{ accepted: string[]; messageId: string }> {
  const { user, pass, recipients } = mailConfig();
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

export async function sendWeeklyReportEmail(
  summary: WeeklySummary,
  appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://buscachozas-one.vercel.app'
): Promise<{ accepted: string[]; messageId: string }> {
  const { subject, html } = buildWeeklyReportHtml(summary, appUrl);
  return sendMail(subject, html);
}

const MAX_CHANGE_ROWS = 40;

export function buildSecurityFreshnessHtml(r: FreshnessReport, appUrl: string): {
  subject: string;
  html: string;
} {
  const revised = r.cambios.length > 0 || r.nacional.length > 0;
  const subject = revised
    ? 'BuscaChozas: el OIJ revisó datos que usan los veredictos de seguridad'
    : `BuscaChozas: hay datos nuevos del OIJ hasta ${formatYearMonth(r.ultimoMesCompleto)}`;
  // Homicides and assaults first: they decide the verdict.
  const order: DimKey[] = ['hom', 'asalto_p', 'peaton', 'vivienda', 'moto', 'vehiculo'];
  const rows = [...r.cambios]
    .sort((a, b) => order.indexOf(a.dim) - order.indexOf(b.dim) || a.distrito.localeCompare(b.distrito))
    .slice(0, MAX_CHANGE_ROWS);
  const cell = 'padding:6px 10px;border:1px solid #d0d7de';
  const html = `
  <div style="font-family:Inter,Arial,sans-serif;color:#0e1d29;max-width:760px;line-height:1.45">
    <h2 style="margin:0 0 8px;color:#0e1d29">Datos de seguridad: hay que recalcular</h2>
    <p style="margin:0 0 10px">
      Los veredictos de la app usan registros del OIJ de <strong>${escapeHtml(MODEL_META.window.texto)}</strong>.
      La verificación automática del ${escapeHtml(formatShortDate(r.checkedAt))} encontró:
    </p>
    <ul style="margin:0 0 14px;padding-left:20px">
      ${r.mesesNuevos > 0 ? `<li>Datos nuevos hasta <strong>${escapeHtml(formatYearMonth(r.ultimoMesCompleto))}</strong> (${r.mesesNuevos} ${r.mesesNuevos === 1 ? 'mes completo' : 'meses completos'} más). Último registro: ${escapeHtml(formatShortDate(r.fechaMax || ''))}.</li>` : ''}
      ${revised ? `<li><strong>Revisiones del OIJ</strong> en meses que ya usa el modelo: ${r.cambios.length} conteos distintos en los distritos del catálogo${r.nacional.length ? ` y ${r.nacional.length} totales nacionales distintos` : ''}. Mientras no se recalcule, la app lo indica en cada propiedad afectada.</li>` : ''}
    </ul>
    ${
      rows.length
        ? `<table style="border-collapse:collapse;width:100%;font-size:14px;margin-bottom:12px">
             <thead><tr style="background:#f0f6f9;text-align:left">
               <th style="${cell}">Distrito</th><th style="${cell}">Delito</th>
               <th style="${cell}">Usado</th><th style="${cell}">OIJ hoy</th>
             </tr></thead>
             <tbody>${rows
               .map(
                 (c) => `<tr><td style="${cell}">${escapeHtml(c.distrito)}</td><td style="${cell}">${escapeHtml(DIM_LABELS[c.dim])}</td><td style="${cell}">${c.antes}</td><td style="${cell}">${c.ahora}</td></tr>`
               )
               .join('')}</tbody>
           </table>${r.cambios.length > rows.length ? `<p style="margin:0 0 12px;color:#475467">Y ${r.cambios.length - rows.length} cambios más.</p>` : ''}`
        : ''
    }
    <p style="margin:0 0 14px">
      La actualización automática corre todos los días a las 5:00 a. m. Si este aviso llegó, todavía no
      pudo publicar el modelo nuevo: revisá en GitHub Actions «Actualizar modelo de seguridad» (si un control
      lo bloqueó, ahí está el motivo y hay un issue abierto). A mano, desde <code>web/</code>:
      <code>python -I model/update.py</code>, <code>npx tsx model/verify.ts</code>, <code>npm test</code>,
      commit de <code>src/lib/security-model*.json</code> y <code>vercel deploy --prod</code>.
    </p>
    <p style="margin:0 0 20px">
      <a href="${safeHref(appUrl)}" style="background:#1172a1;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block">Abrir BuscaChozas</a>
    </p>
    <p style="margin-top:20px;font-size:12px;color:#667085">
      Aviso automático de BuscaChozas. Solo se envía cuando aparece algo nuevo; las fallas de descarga se muestran en la app.
    </p>
  </div>`;
  return { subject, html };
}

export async function sendSecurityFreshnessEmail(
  report: FreshnessReport,
  appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://buscachozas-one.vercel.app'
): Promise<{ accepted: string[]; messageId: string }> {
  const { subject, html } = buildSecurityFreshnessHtml(report, appUrl);
  return sendMail(subject, html);
}
