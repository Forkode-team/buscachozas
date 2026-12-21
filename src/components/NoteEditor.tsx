'use client';

import { useEffect, useState } from 'react';

type Draft = { base: string; text: string };

function readDraft(key: string): Draft | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (typeof draft?.text === 'string' && typeof draft.base === 'string') return draft;
  } catch {
    // Session storage may be unavailable.
  }
  return null;
}

function storeDraft(key: string, draft: Draft | null) {
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

interface NoteEditorProps {
  storageKey: string;
  saved: string;
  disabled: boolean;
  onSave: (text: string, base: string) => Promise<{ ok: boolean; error?: string }>;
}

// Keyed by property and person so pending responses can't edit another note.
export function NoteEditor({ storageKey, saved, disabled, onSave }: NoteEditorProps) {
  const [draft, setDraft] = useState(() => readDraft(storageKey));
  const [hint, setHint] = useState('Borrador recuperado');
  const [saving, setSaving] = useState(false);
  const dirty = draft !== null && draft.text !== saved;
  const conflict = dirty && draft.base !== saved;

  useEffect(() => {
    if (draft && draft.text === saved) {
      storeDraft(storageKey, null);
      setDraft(null);
    }
  }, [draft, saved, storageKey]);

  const change = (text: string, base: string) => {
    const next = text === saved ? null : { text, base };
    setDraft(next);
    setHint(storeDraft(storageKey, next)
      ? 'Sin guardar · Borrador en esta pestaña'
      : 'Sin guardar · El borrador se perderá al cerrar');
  };

  const save = async () => {
    if (!draft || conflict || saving) return;
    setSaving(true);
    const result = await onSave(draft.text, draft.base);
    setSaving(false);
    if (!result.ok) {
      setHint(result.error || 'No se pudo guardar. Intentá de nuevo.');
      return;
    }
    if (readDraft(storageKey)?.text === draft.text) storeDraft(storageKey, null);
    setDraft(null);
  };

  return (
    <>
      {conflict && (
        <div className="note-conflict" role="alert">
          <strong>La nota cambió en otra sesión</strong>
          <p>Versión guardada: {saved || 'Sin texto'}</p>
          <button type="button" onClick={() => change(draft.text, saved)}>
            Revisé los cambios y quiero usar mi borrador
          </button>
        </div>
      )}
      <textarea
        id="memoText"
        rows={3}
        maxLength={1200}
        value={draft?.text ?? saved}
        disabled={saving}
        placeholder="Disponibilidad, depósito, próxima llamada…"
        onChange={(e) => change(e.target.value, draft?.base ?? saved)}
      />
      <div className="row between">
        <small role="status">
          {dirty && <span className="unsaved-dot" aria-hidden="true" />}
          {saving ? 'Guardando…' : dirty ? hint : saved ? 'Guardada' : 'Hasta 1200 caracteres'}
        </small>
        {dirty && (
          <button type="button" className="plain" disabled={saving} onClick={() => change(saved, saved)}>
            Descartar borrador
          </button>
        )}
        <button
          type="button"
          className="primary"
          disabled={disabled || !dirty || saving || conflict}
          onClick={save}
        >
          Guardar nota
        </button>
      </div>
    </>
  );
}
