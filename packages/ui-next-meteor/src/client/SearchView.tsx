import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { getField, fieldLabel } from '../shared/model';
import { dateFilterOptions } from '../shared/dateFilter';
import {
  describeFacet,
  isDateOptionActive,
  isFilterActive,
  isGroupByActive,
  selectedDateOptions,
  suggestionsFor,
  type SearchFilterSpec,
} from '../shared/search';
import type { SearchModel } from './useSearch';

export interface SearchViewProps {
  search: SearchModel;
  placeholder?: string;
  className?: string;
}

const Icon = {
  search: (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path fill="currentColor" d="M6.5 1a5.5 5.5 0 0 1 4.38 8.82l3.65 3.65-1.06 1.06-3.65-3.65A5.5 5.5 0 1 1 6.5 1Zm0 1.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" />
    </svg>
  ),
  filter: (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path fill="currentColor" d="M1 2h14l-5.5 6.5V14l-3-1.5v-4L1 2Z" />
    </svg>
  ),
  layers: (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path fill="currentColor" d="m8 1 7 3.5-7 3.5-7-3.5L8 1Zm-5.4 6.3L8 10l5.4-2.7L15 8l-7 3.5L1 8l1.6-.7Zm0 3.5L8 13.5l5.4-2.7 1.6.7L8 15l-7-3.5 1.6-.7Z" />
    </svg>
  ),
  caret: (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path fill="currentColor" d="M3 6h10l-5 5-5-5Z" />
    </svg>
  ),
  close: (
    <svg viewBox="0 0 16 16" width="10" height="10" aria-hidden="true">
      <path fill="currentColor" d="M3.7 2.3 8 6.6l4.3-4.3 1.4 1.4L9.4 8l4.3 4.3-1.4 1.4L8 9.4l-4.3 4.3-1.4-1.4L6.6 8 2.3 3.7l1.4-1.4Z" />
    </svg>
  ),
};

/** Groups filters in spec order, so the panel shows separators between groups. */
function filterGroups(filters: SearchFilterSpec[] = []): SearchFilterSpec[][] {
  const groups: SearchFilterSpec[][] = [];
  const index = new Map<string, number>();
  for (const f of filters) {
    const key = f.group ?? 'default';
    if (!index.has(key)) {
      index.set(key, groups.length);
      groups.push([]);
    }
    groups[index.get(key)!].push(f);
  }
  return groups;
}

/**
 * Odoo-style search bar: facet chips and a text input with autocomplete, plus a
 * toggle that opens the Filters / Group By panel.
 */
export function SearchView({ search, placeholder = 'Search...', className }: SearchViewProps) {
  const { model, spec, facets } = search;
  const [text, setText] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [panelOpen, setPanelOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [openDate, setOpenDate] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const suggestions = useMemo(() => suggestionsFor(model, spec, text), [model, spec, text]);
  const groups = useMemo(() => filterGroups(spec.filters), [spec.filters]);
  const dateOptions = useMemo(() => (panelOpen ? dateFilterOptions(new Date()) : []), [panelOpen]);

  useEffect(() => setHighlight(0), [text]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setPanelOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const choose = (i: number) => {
    const s = suggestions[i];
    if (!s) return;
    search.addFieldValue(s.field, s.value);
    setText('');
    inputRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && suggestions.length) {
      e.preventDefault();
      setHighlight((h) => (h + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp' && suggestions.length) {
      e.preventDefault();
      setHighlight((h) => (h - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(highlight);
    } else if (e.key === 'Backspace' && text === '' && facets.length) {
      search.removeFacet(facets.length - 1);
    } else if (e.key === 'Escape') {
      setText('');
      setPanelOpen(false);
    }
  };

  const showSuggestions = focused && suggestions.length > 0;

  return (
    <div ref={rootRef} className={`uin-searchview${className ? ` ${className}` : ''}`}>
      <div className="uin-searchview-bar">
        <div className="uin-searchview-input-wrap" onClick={() => inputRef.current?.focus()}>
          <span className="uin-searchview-icon">{Icon.search}</span>
          {facets.map((facet, i) => {
            const { title, values } = describeFacet(model, spec, facet);
            const icon = facet.type === 'filter' ? Icon.filter : facet.type === 'groupBy' ? Icon.layers : null;
            return (
              <span key={i} className={`uin-facet uin-facet-${facet.type}`}>
                <span className="uin-facet-title" title={title}>
                  {icon ?? title}
                </span>
                <span className="uin-facet-values">
                  {values.map((v, j) => (
                    <React.Fragment key={j}>
                      {j > 0 && <em className="uin-facet-sep">{facet.type === 'groupBy' ? ' > ' : ' or '}</em>}
                      {v}
                    </React.Fragment>
                  ))}
                </span>
                <button
                  type="button"
                  className="uin-facet-remove"
                  aria-label={`Remove ${title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    search.removeFacet(i);
                  }}
                >
                  {Icon.close}
                </button>
              </span>
            );
          })}
          <input
            ref={inputRef}
            className="uin-searchview-input"
            value={text}
            placeholder={facets.length ? '' : placeholder}
            onChange={(e) => {
              setText(e.target.value);
              setPanelOpen(false);
            }}
            onKeyDown={onKeyDown}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            role="combobox"
            aria-expanded={showSuggestions}
            aria-controls={listId}
            aria-autocomplete="list"
          />
        </div>
        <button
          type="button"
          className={`uin-searchview-toggle${panelOpen ? ' is-open' : ''}`}
          aria-label="Toggle search panel"
          aria-expanded={panelOpen}
          onClick={() => setPanelOpen((o) => !o)}
        >
          {Icon.caret}
        </button>
      </div>

      {showSuggestions && (
        <ul id={listId} role="listbox" className="uin-dropdown uin-autocomplete">
          {suggestions.map((s, i) => (
            <li
              key={`${s.field}-${String(s.value.value)}`}
              role="option"
              aria-selected={i === highlight}
              className={i === highlight ? 'is-active' : undefined}
              onMouseEnter={() => setHighlight(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(i);
              }}
            >
              {s.text}
            </li>
          ))}
        </ul>
      )}

      {panelOpen && (
        <div className="uin-dropdown uin-searchpanel">
          {groups.length > 0 && (
            <div className="uin-searchpanel-col uin-searchpanel-filters">
              <h6>
                {Icon.filter} Filters
              </h6>
              {groups.map((group, gi) => (
                <React.Fragment key={gi}>
                  {gi > 0 && <hr />}
                  {group.map((f) =>
                    f.date ? (
                      <React.Fragment key={f.name}>
                        <button
                          type="button"
                          className={`uin-searchpanel-item uin-searchpanel-date${
                            selectedDateOptions(facets, f.name).length ? ' is-checked' : ''
                          }${openDate === f.name ? ' is-open' : ''}`}
                          aria-expanded={openDate === f.name}
                          onClick={() => setOpenDate((o) => (o === f.name ? null : f.name))}
                        >
                          {f.label}
                          <span className="uin-searchpanel-caret">{Icon.caret}</span>
                        </button>
                        {openDate === f.name && (
                          <div className="uin-searchpanel-options" role="group" aria-label={f.label}>
                            {dateOptions.map((o, i) => (
                              <React.Fragment key={o.id}>
                                {i > 0 && dateOptions[i - 1].kind !== o.kind && <hr />}
                                <button
                                  type="button"
                                  className={`uin-searchpanel-item uin-searchpanel-option${
                                    isDateOptionActive(facets, f.name, o.id) ? ' is-checked' : ''
                                  }`}
                                  onClick={() => search.toggleDateOption(f.name, o.id)}
                                >
                                  {o.label}
                                </button>
                              </React.Fragment>
                            ))}
                          </div>
                        )}
                      </React.Fragment>
                    ) : (
                      <button
                        type="button"
                        key={f.name}
                        className={`uin-searchpanel-item${isFilterActive(facets, f.name) ? ' is-checked' : ''}`}
                        onClick={() => search.toggleFilter(f.name)}
                      >
                        {f.label}
                      </button>
                    ),
                  )}
                </React.Fragment>
              ))}
            </div>
          )}
          {(spec.groupBy?.length ?? 0) > 0 && (
            <div className="uin-searchpanel-col uin-searchpanel-groupby">
              <h6>
                {Icon.layers} Group By
              </h6>
              {spec.groupBy!.map((g) => {
                const field = getField(model, g.field);
                return (
                  <button
                    type="button"
                    key={g.field}
                    className={`uin-searchpanel-item${isGroupByActive(facets, g.field) ? ' is-checked' : ''}`}
                    onClick={() => search.toggleGroupBy(g.field)}
                  >
                    {g.label ?? (field ? fieldLabel(field) : g.field)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
