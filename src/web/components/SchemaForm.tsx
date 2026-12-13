import React from 'react';
import type { JsonSchemaProperty, WidgetJsonSchema } from '../../core/types.ts';

type Props = {
  schema: WidgetJsonSchema;
  propsValue: Record<string, unknown>;
  onChange: (nextProps: Record<string, unknown>, fieldKey?: string, fieldTitle?: string) => void;
  validationError?: string | null;
};

function defaultForField(spec: JsonSchemaProperty): unknown {
  if (spec.default !== undefined) return spec.default;
  if (spec.type === 'number' || spec.type === 'integer') return spec.minimum ?? 0;
  if (spec.type === 'boolean') return false;
  if (spec.format === 'uri') return 'https://images.scrollcraft.local/sample-1.svg';
  return 'New item';
}

export function SchemaForm({ schema, propsValue, onChange, validationError }: Props) {
  const updateField = (key: string, val: unknown) => {
    onChange({ ...propsValue, [key]: val }, key, schema.properties[key]?.title || key);
  };

  return (
    <div style={{ display: 'grid', gap: '0.85rem' }}>
      {validationError && <div className="err-box">{validationError}</div>}
      {Object.entries(schema.properties).map(([key, spec]) => {
        const val = propsValue[key];

        if (spec.type === 'boolean') {
          return (
            <label key={key} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(val)}
                onChange={(e) => updateField(key, e.target.checked)}
              />
              <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>{spec.title}</span>
            </label>
          );
        }

        if (spec.type === 'integer' || spec.type === 'number') {
          return (
            <div key={key}>
              <label className="label">{spec.title}</label>
              <input
                type="number"
                className="input"
                value={typeof val === 'number' ? val : ''}
                min={spec.minimum}
                max={spec.maximum}
                step={spec.type === 'integer' ? 1 : 'any'}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (!Number.isNaN(n)) updateField(key, spec.type === 'integer' ? Math.round(n) : n);
                }}
              />
            </div>
          );
        }

        if (spec.type === 'string' && spec.enum) {
          return (
            <div key={key}>
              <label className="label">{spec.title}</label>
              <select
                className="select"
                value={String(val ?? spec.default ?? spec.enum[0])}
                onChange={(e) => updateField(key, e.target.value)}
              >
                {spec.enum.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>
          );
        }

        if (spec.type === 'string') {
          const isLong = (spec.maxLength ?? 0) > 180;
          return (
            <div key={key}>
              <label className="label">{spec.title}</label>
              {isLong ? (
                <textarea
                  className="textarea"
                  rows={3}
                  value={String(val ?? '')}
                  onChange={(e) => updateField(key, e.target.value)}
                />
              ) : (
                <input
                  className="input"
                  value={String(val ?? '')}
                  onChange={(e) => updateField(key, e.target.value)}
                  placeholder={spec.format === 'uri' ? 'https://...' : ''}
                />
              )}
            </div>
          );
        }

        if (spec.type === 'array' && spec.items) {
          const arr = Array.isArray(val) ? val : [];
          const minItems = spec.minItems ?? 0;
          const maxItems = spec.maxItems ?? 24;
          const isObjArray = 'properties' in spec.items && spec.items.type === 'object';

          return (
            <div key={key} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span className="label" style={{ margin: 0 }}>{spec.title} ({arr.length}/{maxItems})</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={arr.length >= maxItems}
                  onClick={() => {
                    if (isObjArray && spec.items && 'properties' in spec.items && spec.items.properties) {
                      const newItem: Record<string, unknown> = {};
                      for (const [sk, ss] of Object.entries(spec.items.properties)) {
                        newItem[sk] = defaultForField(ss);
                      }
                      updateField(key, [...arr, newItem]);
                    } else {
                      updateField(key, [...arr, 'New item']);
                    }
                  }}
                >
                  + Add
                </button>
              </div>
              <div style={{ display: 'grid', gap: '0.6rem' }}>
                {arr.map((item, idx) => (
                  <div key={idx} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '0.6rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                      <span style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>Item #{idx + 1}</span>
                      <div style={{ display: 'flex', gap: '0.25rem' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={idx === 0}
                          onClick={() => {
                            const copy = [...arr];
                            [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                            updateField(key, copy);
                          }}
                        >&#8593;</button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={idx === arr.length - 1}
                          onClick={() => {
                            const copy = [...arr];
                            [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                            updateField(key, copy);
                          }}
                        >&#8595;</button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={arr.length <= minItems}
                          onClick={() => updateField(key, arr.filter((_, i) => i !== idx))}
                        >x</button>
                      </div>
                    </div>

                    {isObjArray && spec.items && 'properties' in spec.items && spec.items.properties ? (
                      <div style={{ display: 'grid', gap: '0.45rem' }}>
                        {Object.entries(spec.items.properties).map(([sk, ss]) => {
                          const objItem = (item ?? {}) as Record<string, unknown>;
                          if (ss.type === 'array') {
                            return (
                              <div key={sk}>
                                <label className="label">{ss.title} (comma-separated)</label>
                                <input
                                  className="input"
                                  value={Array.isArray(objItem[sk]) ? (objItem[sk] as unknown[]).join(', ') : ''}
                                  onChange={(e) => {
                                    const nextArr = [...arr];
                                    const vals = e.target.value.split(',').map((v) => {
                                      const t = v.trim();
                                      const n = Number(t);
                                      return Number.isNaN(n) || t === '' ? t : n;
                                    });
                                    nextArr[idx] = { ...objItem, [sk]: vals };
                                    updateField(key, nextArr);
                                  }}
                                />
                              </div>
                            );
                          }
                          if (ss.type === 'number' || ss.type === 'integer') {
                            return (
                              <div key={sk}>
                                <label className="label">{ss.title}</label>
                                <input
                                  type="number"
                                  className="input"
                                  value={typeof objItem[sk] === 'number' ? Number(objItem[sk]) : ''}
                                  onChange={(e) => {
                                    const n = Number(e.target.value);
                                    if (!Number.isNaN(n)) {
                                      const nextArr = [...arr];
                                      nextArr[idx] = { ...objItem, [sk]: n };
                                      updateField(key, nextArr);
                                    }
                                  }}
                                />
                              </div>
                            );
                          }
                          return (
                            <div key={sk}>
                              <label className="label">{ss.title}</label>
                              <input
                                className="input"
                                value={String(objItem[sk] ?? '')}
                                onChange={(e) => {
                                  const nextArr = [...arr];
                                  nextArr[idx] = { ...objItem, [sk]: e.target.value };
                                  updateField(key, nextArr);
                                }}
                              />
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <input
                        className="input"
                        value={String(item ?? '')}
                        onChange={(e) => {
                          const nextArr = [...arr];
                          nextArr[idx] = e.target.value;
                          updateField(key, nextArr);
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}
