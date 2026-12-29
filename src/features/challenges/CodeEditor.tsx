import { cpp } from '@codemirror/lang-cpp';
import { go } from '@codemirror/lang-go';
import { java } from '@codemirror/lang-java';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { rust } from '@codemirror/lang-rust';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { useEffect, useRef } from 'react';
import { useTheme } from '../../components/theme/ThemeContext';
import type { SolutionLanguage } from './challengeValidation';

export interface CodeEditorProps {
  value: string;
  language: SolutionLanguage;
  readOnly?: boolean;
  onChange?: (nextValue: string) => void;
  ariaLabel?: string;
}

function languageExtension(language: SolutionLanguage): Extension {
  switch (language) {
    case 'cpp':
    case 'c':
      return cpp();
    case 'python':
      return python();
    case 'java':
      return java();
    case 'javascript':
      return javascript();
    case 'typescript':
      return javascript({ typescript: true });
    case 'rust':
      return rust();
    case 'go':
      return go();
    case 'other':
      return [];
  }
}

const baseTheme = EditorView.theme({
  '&': {
    fontSize: '13px',
    fontFamily:
      'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
    height: '100%',
  },
  '.cm-scroller': {
    overflow: 'auto',
    maxHeight: '560px',
    minHeight: '320px',
    lineHeight: '1.55',
  },
  '.cm-content': {
    padding: '10px 0',
  },
  '.cm-gutters': {
    borderRight: '1px solid var(--border-subtle)',
  },
});

const lightThemeExtension = EditorView.theme(
  {
    '&': {
      backgroundColor: 'var(--bg-surface-2)',
      color: 'var(--text-primary)',
    },
    '.cm-gutters': {
      backgroundColor: 'var(--bg-surface-1)',
      color: 'var(--text-muted)',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(15, 118, 110, 0.06)',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'rgba(15, 118, 110, 0.08)',
    },
  },
  { dark: false },
);

/**
 * Focused, controlled CodeMirror 6 wrapper for reading/writing/copying
 * competitive programming solutions. Zero execution or judge submission.
 */
export function CodeEditor({
  value,
  language,
  readOnly = false,
  onChange,
  ariaLabel = 'Solution source code',
}: CodeEditorProps) {
  const { theme } = useTheme();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const langComp = useRef(new Compartment());
  const themeComp = useRef(new Compartment());
  const readOnlyComp = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const isSyncingRef = useRef(false);

  onChangeRef.current = onChange;

  useEffect(() => {
    if (!hostRef.current) return;

    const state = EditorState.create({
      doc: value,
      extensions: [
        basicSetup,
        baseTheme,
        EditorView.contentAttributes.of({ 'aria-label': ariaLabel }),
        langComp.current.of(languageExtension(language)),
        themeComp.current.of(theme === 'dark' ? oneDark : lightThemeExtension),
        readOnlyComp.current.of([
          EditorState.readOnly.of(readOnly),
          EditorView.editable.of(!readOnly),
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !isSyncingRef.current) {
            onChangeRef.current?.(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: hostRef.current,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reconfigure language dynamically.
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: langComp.current.reconfigure(languageExtension(language)),
    });
  }, [language]);

  // Reconfigure theme dynamically.
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: themeComp.current.reconfigure(
        theme === 'dark' ? oneDark : lightThemeExtension,
      ),
    });
  }, [theme]);

  // Reconfigure readOnly dynamically.
  useEffect(() => {
    viewRef.current?.dispatch({
      effects: readOnlyComp.current.reconfigure([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
    });
  }, [readOnly]);

  // Keep controlled value in sync without clobbering cursor during local typing.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === value) return;
    isSyncingRef.current = true;
    view.dispatch({
      changes: { from: 0, to: current.length, insert: value },
    });
    isSyncingRef.current = false;
  }, [value]);

  return (
    <div
      ref={hostRef}
      className="overflow-hidden rounded-control border border-line-subtle bg-surface-2 focus-within:border-accent"
    />
  );
}
