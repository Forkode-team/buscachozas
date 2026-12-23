import { CircleAlert, CircleHelp, Info, TriangleAlert } from 'lucide-react';
import {
  DIM_LABELS,
  DIM_ORDER,
  MODEL_META,
  formatRR,
  formatRatio,
  formatShortDate,
  HISTORY_LABELS,
  historyPointLabel,
  historyText,
  robustnessText,
  verdictLabel, securityContext,
  type DimLevel,
  type DistrictModel,
  type HistoryCode,
  type SecurityAssessment,
} from '@/lib/security-model';
import { changesFor, formatYearMonth, type FreshnessReport } from '@/lib/security-freshness';

const ICONS = { alta: TriangleAlert, inter: CircleAlert, sin: CircleHelp, fav: Info };
const LEVEL_CLASS: Record<DimLevel, string> = {
  Alta: 'lvl-alta',
  Media: 'lvl-media',
  Baja: 'lvl-baja',
  Incierta: 'lvl-incierta',
};

export function SecurityChip({ a }: { a: SecurityAssessment }) {
  const Icon = ICONS[a.slug];
  return (
    <div className={`row v-chip v-${a.slug}`}>
      <Icon size={16} aria-hidden="true" />
      <span>
        <strong>{verdictLabel(a.verdict)}</strong>
        {/* Only low confidence changes what to do, so only that one is said. */}
        {a.confidence === 'Baja' && ' · Datos poco seguros'}
        <br />{securityContext(a)}
      </span>
    </div>
  );
}

const HISTORY_ORDER: HistoryCode[] = ['L', 'A', 'I', 'S', 'F'];

function HistoryStrip({ d }: { d: DistrictModel }) {
  const codes = [...d.historial.v] as HistoryCode[];
  if (!codes.length) return null;
  const used = HISTORY_ORDER.filter((c) => codes.includes(c));
  return (
    <figure className="v-hist">
      <figcaption>Veredicto de cada trimestre</figcaption>
      <div className="v-hist-strip" role="img" aria-label={historyText(d)}>
        {codes.map((c, i) => (
          <span key={i} className={`h-${c}`} title={`${historyPointLabel(i)}: ${HISTORY_LABELS[c]}`} />
        ))}
      </div>
      <div className="v-hist-axis" aria-hidden="true">
        <span>{historyPointLabel(0)}</span>
        <span>{historyPointLabel(codes.length - 1)}</span>
      </div>
      <ul className="v-hist-legend">
        {used.map((c) => (
          <li key={c}>
            <span className={`h-${c}`} aria-hidden="true" />
            {HISTORY_LABELS[c]}
          </li>
        ))}
      </ul>
    </figure>
  );
}

function RobustnessList({ d }: { d: DistrictModel }) {
  const r = d.robustez;
  return (
    <div className="v-robust">
      <p>
        {robustnessText(d)} Resultado base del modelo: {verdictLabel(r.base)}.
      </p>
      <ul>
        {Object.entries(r.variantes).map(([label, v]) => (
          <li key={label} className={v === r.base ? 'same' : 'diff'}>
            {label}: <b>{verdictLabel(v)}</b>
          </li>
        ))}
        {r.estabilidad !== null && (
          <li className={r.estabilidad >= 0.8 ? 'same' : 'diff'}>
            Sorteando los meses al azar, el resultado se repite en el{' '}
            <b>{Math.round(r.estabilidad * 100)} %</b> de los casos (se pide 80 %)
          </li>
        )}
      </ul>
    </div>
  );
}

function sourceLabel(url: string) {
  if (/inec\.cr/i.test(url)) {
    return url.endsWith('.xlsx') ? 'Población INEC (Excel)' : 'Proyección de población (INEC)';
  }
  return 'Registros del OIJ (Poder Judicial)';
}

function SourceLinks() {
  return (
    <nav className="security-links" aria-label="Fuentes de los datos de seguridad">
      {MODEL_META.sources.map((url) => (
        <a key={url} href={url} target="_blank" rel="noopener noreferrer">
          {sourceLabel(url)} ↗
        </a>
      ))}
    </nav>
  );
}

function VerifiedLine({ r }: { r: FreshnessReport | null }) {
  if (!r) return <> · sin verificación automática todavía</>;
  if (r.status === 'error') {
    return (
      <>
        {' '}
        · la última verificación contra el OIJ falló
        {r.ultimoOk ? ` (la última correcta fue el ${formatShortDate(r.ultimoOk)})` : ''}
      </>
    );
  }
  return (
    <>
      {' '}
      · verificado contra el OIJ el {formatShortDate(r.checkedAt)}
      {r.status === 'al_dia' ? ': sin cambios' : ''}
    </>
  );
}

export function SecurityDetail({
  a,
  freshness = null,
}: {
  a: SecurityAssessment;
  freshness?: FreshnessReport | null;
}) {
  const lethal = a.candidates.filter((d) => d.alerta_letal).map((d) => d.distrito);
  const current = freshness && freshness.modelVersion === MODEL_META.version ? freshness : null;
  const revised = changesFor(
    freshness,
    a.candidates.map((d) => d.key),
    MODEL_META.version
  );
  const nat = MODEL_META.nationalRates;
  return (
    <section className={`sec-box v-box v-box-${a.slug}`} aria-label="Seguridad de la zona">
      <h3>Seguridad de la zona</h3>
      <SecurityChip a={a} />
      <p className="v-note">Son datos del distrito, no de la casa. Vale la pena ir a ver la zona.</p>
      {a.notices.map(n => (
        <p className="v-note" key={n.key + n.date}>
          Reporte distrital posterior al corte estadístico. No se suma a las cifras del OIJ.{' '}
          {n.sources.map(s => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">{s.name} ↗{' '}</a>)}
        </p>
      ))}
      {a.worst && (
        <p className="v-history-line">
          {a.candidates.length > 1 ? <b>{a.worst.distrito}: </b> : null}
          {historyText(a.worst)} {robustnessText(a.worst)}
        </p>
      )}
      {a.excluded && (
        <p className="v-note">
          Hay alerta fuerte de homicidios en {lethal.join(' y ')}: el límite inferior del intervalo
          alcanza al menos 1,5 veces la tasa nacional. Por eso esta propiedad se oculta del listado por defecto.
        </p>
      )}
      {a.expired && (
        <p className="v-note">
          Estos datos vencieron el {formatShortDate(MODEL_META.expires)}. Hay que regenerar el modelo
          con los registros más recientes del OIJ.
        </p>
      )}
      {revised.length > 0 && (
        <div className="v-note v-revised">
          <p>
            El OIJ revisó datos de {revised.length === 1 ? 'este distrito' : 'estos distritos'} después
            de calcular el veredicto. Está pendiente de recalcular:
          </p>
          <ul>
            {revised.map((c) => (
              <li key={c.key + c.dim}>
                {c.distrito}, {DIM_LABELS[c.dim].toLowerCase()}: {c.antes} → {c.ahora} casos
              </li>
            ))}
          </ul>
        </div>
      )}
      <details className="v-more">
        <summary>Ver datos por tipo de delito y fuentes</summary>
      <dl className="v-meta">
        <dt>Ubicación</dt>
        <dd>
          {a.precisionLabel}. {a.evidence}
        </dd>
        <dt>Confianza</dt>
        <dd>
          {a.confidence}
          {a.confidence === 'Baja' ? ' (ver avisos abajo)' : ''}
        </dd>
        <dt>Datos</dt>
        <dd>
          OIJ {MODEL_META.window.texto} ({MODEL_META.window.meses} meses) · actualizado el{' '}
          {formatShortDate(MODEL_META.generated)}
          <VerifiedLine r={freshness} />
          {current && current.mesesNuevos > 0 && (
            <> · el OIJ ya tiene datos hasta {formatYearMonth(current.ultimoMesCompleto)}</>
          )}
        </dd>
      </dl>

      {a.candidates.map((d) => (
        <div key={d.key} className="v-district">
          <h4>
            {d.distrito} · {d.canton} <small>{verdictLabel(d.veredicto)}</small>
          </h4>
          <div className="v-table-wrap">
            <table className="v-dims">
              <thead>
                <tr>
                  <th scope="col">Dimensión</th>
                  <th scope="col">Nivel</th>
                  <th scope="col">Casos</th>
                  <th scope="col">Frente al país</th>
                </tr>
              </thead>
              <tbody>
                {DIM_ORDER.map((k) => {
                  const s = d.dims[k];
                  return (
                    <tr key={k} className={LEVEL_CLASS[s.nivel]}>
                      <th scope="row">{DIM_LABELS[k]}</th>
                      <td>{s.nivel}</td>
                      <td>{s.n}</td>
                      <td>{formatRR(s.rr)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="v-trend">
            Tendencia de homicidios y asaltos (últimos 12 meses frente a los 24 previos): {d.tendencia}
          </p>
          <HistoryStrip d={d} />
          <RobustnessList d={d} />
        </div>
      ))}

      {a.alerts.length > 0 && (
        <ul className="v-alerts">
          {a.alerts.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}

      <details>
        <summary>¿Cómo se calcula?</summary>
        <p>{MODEL_META.method}</p>
        <p>
          «Frente al país» es la tasa del distrito dividida entre la tasa nacional: 1× es igual al
          país. El primer número es la estimación central y el rango es un intervalo del 90 %. Con
          pocos casos el rango es amplio y el nivel queda «Incierta».
        </p>
        <ul>
          <li>Alta: {MODEL_META.criteria.alta}</li>
          <li>Baja: {MODEL_META.criteria.baja}</li>
          <li>Incierta: {MODEL_META.criteria.incierta}</li>
          <li>Alerta fuerte de homicidios: {MODEL_META.criteria.alerta_letal}</li>
        </ul>
        <p>
          «Precaución alta» sale con alerta de homicidios, con homicidios o asaltos a personas altos,
          o con un pico reciente de homicidios. «Pocos casos registrados» exige homicidios y asaltos bajos,
          ninguna dimensión alta, sin empeoramiento y que el resultado se sostenga con otra población
          y otra ventana. Si la ubicación es ambigua, se usa el peor distrito posible.
        </p>
        <p>
          Pruebas de robustez: {MODEL_META.robustness.pruebas.join('; ')}. {MODEL_META.robustness.regla}
        </p>
        <p>Historial: {MODEL_META.history.nota}</p>
        <p>
          Tasas nacionales por 100.000 habitantes al año: homicidios {formatRatio(nat.hom)}, asaltos a
          personas {formatRatio(nat.asalto_p)}, delitos contra viviendas {formatRatio(nat.vivienda)},
          robo y tacha de motos {formatRatio(nat.moto)}.
        </p>
        <p>
          No mide: la hora de los hechos, los delitos que no se denuncian ni la calle exacta. La
          unidad es el distrito, no la vivienda. Población: {MODEL_META.population}.
          «Pocos casos registrados» solo dice que el OIJ tiene pocas denuncias ahí: no significa que la
          zona sea segura, porque en algunas zonas mucha gente no denuncia.
        </p>
      </details>
      <SourceLinks />
      </details>
    </section>
  );
}
