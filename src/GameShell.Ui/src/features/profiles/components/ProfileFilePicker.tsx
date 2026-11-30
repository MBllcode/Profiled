import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sendBridgeCommand } from '../../../bridge/webViewBridge';
import { ProfileItemIcon, useProfileItemIcons } from '../../../shared/ui/ProfileItemIcon';

type SearchResult = { paths: string[]; scanning: boolean; limited: boolean; indexedCount: number };
type ApplicationSuggestion = { name: string; path: string };

const fileName = (path: string) => path.split(/[\\/]/).pop() || path;

export function ProfileFilePicker({ alreadyAssigned, onPick, onClose }: {
  alreadyAssigned: readonly string[];
  onPick: (path: string) => void;
  onClose: () => void;
}) {
  const { i18n } = useTranslation();
  const pl = i18n.language.startsWith('pl');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [suggestions, setSuggestions] = useState<ApplicationSuggestion[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const resultsRegion = useRef<HTMLDivElement>(null);
  const trimmedQuery = query.trim();
  const typedPath = /^(?:[a-z]:[\\/]|\\\\)/i.test(trimmedQuery.replace(/^"|"$/g, ''));
  const searching = trimmedQuery.length >= 2 && !typedPath;
  useEffect(() => { dialog.current?.showModal(); searchInput.current?.focus(); }, []);
  useEffect(() => {
    let cancelled = false;
    void sendBridgeCommand<ApplicationSuggestion[]>('getProfileApplicationSuggestions').then(
      items => { if (!cancelled) setSuggestions(items); },
      () => { if (!cancelled) setSuggestions([]); }
    );
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (!searching) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const search = async () => {
      try {
        const next = await sendBridgeCommand<SearchResult>('searchProfileFiles', { query: trimmedQuery });
        if (!cancelled) {
          setResult(next);
          if (next.scanning) timer = setTimeout(() => void search(), 1200);
        }
      } catch {
        if (!cancelled) {
          setResult({ paths: [], scanning: false, limited: false, indexedCount: 0 });
          setError(pl ? 'Wyszukiwanie jest niedostępne.' : 'Search is unavailable.');
        }
      }
    };
    timer = setTimeout(() => void search(), 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [searching, trimmedQuery, pl]);
  const choose = async (path: string) => {
    setBusy(true); setError('');
    try { onPick(await sendBridgeCommand<string>('validateProfileFile', { path })); }
    catch { setError(pl ? 'Plik nie istnieje lub jest niedostępny. Sprawdź pełną ścieżkę.' : 'File not found. Check its full path.'); }
    finally { setBusy(false); }
  };
  const browse = async () => {
    try { const path = await sendBridgeCommand<string>('selectProfileExecutable'); if (path) await choose(path); }
    catch { setError(pl ? 'Nie udało się otworzyć wyboru pliku.' : 'Could not open the file picker.'); }
  };
  const candidate = selected || (typedPath ? trimmedQuery : '');
  const excluded = new Set(alreadyAssigned.map(path => path.toLowerCase()));
  const queryText = trimmedQuery.toLowerCase();
  const terms = queryText.split(/\s+/);
  const quickChoices = (suggestions ?? []).filter(item => {
    if (excluded.has(item.path.toLowerCase())) return false;
    const name = item.name.toLowerCase();
    const baseName = fileName(item.path).toLowerCase();
    return terms.every(term => name.includes(term) || baseName.includes(term));
  });
  const matches = new Map<string, ApplicationSuggestion>();
  for (const path of result?.paths ?? []) {
    if (!excluded.has(path.toLowerCase())) matches.set(path.toLowerCase(), { name: fileName(path), path });
  }
  for (const item of quickChoices) matches.set(item.path.toLowerCase(), item);
  const matchingRank = (item: ApplicationSuggestion) => {
    const names = [item.name, fileName(item.path), fileName(item.path).replace(/\.[^.]+$/, '')].map(name => name.toLowerCase());
    if (names.includes(queryText)) return 0;
    if (names.some(name => name.startsWith(queryText))) return 1;
    return names.some(name => name.includes(queryText)) ? 2 : 3;
  };
  const entries = searching
    ? [...matches.values()].sort((left, right) => matchingRank(left) - matchingRank(right)).slice(0, 40)
    : quickChoices.slice(0, 8);
  const icons = useProfileItemIcons(typedPath ? [] : entries.map(entry => entry.path), 'getProfilePickerIcons');
  return <dialog ref={dialog} className="profile-file-picker" onCancel={event => { event.preventDefault(); onClose(); }} aria-labelledby="file-picker-title">
    <form onSubmit={event => { event.preventDefault(); if (candidate && !busy) void choose(candidate); }}>
      <header><h2 id="file-picker-title">{pl ? 'Dodaj aplikację lub plik' : 'Add an application or file'}</h2><button type="button" className="file-picker-close" aria-label={pl ? 'Zamknij' : 'Close'} onClick={onClose}>×</button></header>
      <label className="file-picker-search">
        <span>{pl ? 'Wyszukaj po nazwie lub wklej ścieżkę' : 'Search by name or paste a path'}</span>
        <input ref={searchInput} value={query}
          onChange={event => { setQuery(event.target.value); setSelected(''); setResult(null); setError(''); }}
          onKeyDown={event => {
            const first = resultsRegion.current?.querySelector<HTMLButtonElement>('button:not(:disabled)');
            if (event.key === 'ArrowDown' && first) { event.preventDefault(); first.focus(); }
          }}
          placeholder={pl ? 'np. Chrome, Steam...' : 'e.g. Chrome, Steam...'} autoComplete="off" />
      </label>
      <div className="file-picker-results" ref={resultsRegion}>
        {!searching && !typedPath && entries.length > 0 ? <p className="file-picker-suggestions-label">{pl ? 'Szybki wybór aplikacji' : 'Quick app picks'}</p> : null}
        {!typedPath ? entries.map(({ name, path }) => <button className="file-picker-result" type="button" key={path} disabled={busy} aria-pressed={selected === path}
          onClick={() => setSelected(path)}
          onDoubleClick={() => { if (!busy) void choose(path); }}
          onKeyDown={event => {
            if (event.key === 'Enter' && !busy) { event.preventDefault(); void choose(path); }
          }}>
          <ProfileItemIcon item={{ location: path, kind: /\.exe$/i.test(path) ? 'application' : 'file' }} icons={icons} size={24} />
          <span className="file-picker-result-label"><strong>{name}</strong><small>{path}</small></span>
          <span className="file-picker-check" aria-hidden="true">{selected === path ? '✓' : '+'}</span>
        </button>) : null}
        {!searching && !typedPath && entries.length === 0 ? <div className="file-picker-empty" role="status">{
          suggestions === null
            ? (pl ? 'Pobieranie podpowiedzi…' : 'Loading suggestions…')
            : (pl ? 'Wpisz co najmniej dwa znaki lub wybierz plik ręcznie.' : 'Enter at least two characters or choose a file manually.')
        }</div> : null}
        {typedPath ? <div className="file-picker-empty">{pl ? 'Zatwierdź ścieżkę przyciskiem Dodaj.' : 'Confirm this path with Add.'}</div> : null}
        {searching && (!result || result.scanning) ? <p className="file-picker-status" role="status">{pl ? 'Wyszukiwanie na dyskach…' : 'Searching drives…'}</p> : null}
        {searching && result && !result.scanning && entries.length === 0 && !error ? <div className="file-picker-empty"><strong>{pl ? 'Nie znaleziono pliku' : 'No files found'}</strong><span>{pl ? 'Spróbuj innej nazwy lub wybierz plik ręcznie.' : 'Try another name or choose the file manually.'}</span></div> : null}
      </div>
      {searching && result?.limited && !result.scanning ? <p className="file-picker-status">{pl ? 'Część plików może być niedostępna. Możesz wskazać plik ręcznie.' : 'Some files may be unavailable. You can choose a file manually.'}</p> : null}
      {error ? <p role="alert" className="error-line">{error}</p> : null}
      <footer className="file-picker-footer"><button type="button" className="secondary-button" disabled={busy} onClick={() => void browse()}>{pl ? 'Wybierz plik…' : 'Choose file…'}</button><div><button type="button" className="secondary-button" onClick={onClose}>{pl ? 'Anuluj' : 'Cancel'}</button><button type="submit" className="primary-button" disabled={busy || !candidate}>{busy ? (pl ? 'Dodawanie…' : 'Adding…') : (pl ? 'Dodaj' : 'Add')}</button></div></footer>
    </form>
  </dialog>;
}
