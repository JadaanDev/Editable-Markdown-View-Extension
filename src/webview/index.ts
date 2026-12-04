import { Editor, Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { Table } from '@tiptap/extension-table';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';
import { TableRow } from '@tiptap/extension-table-row';
import { TaskItem } from '@tiptap/extension-task-item';
import { TaskList } from '@tiptap/extension-task-list';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from 'tiptap-markdown';

declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
};

const vscode = acquireVsCodeApi();

const editorEl = document.getElementById('editor') as HTMLElement;
const saveStatusEl = document.getElementById('saveStatus') as HTMLElement;
const tableToolsEl = document.getElementById('tableTools') as HTMLElement;
const dirModeBtn = document.getElementById('dirModeBtn') as HTMLButtonElement | null;

type DirMode = 'auto' | 'rtl' | 'ltr';
let dirMode: DirMode = 'auto';

const RTL_CHAR_RE = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/g;
const LTR_CHAR_RE = /[A-Za-z]/g;

function detectTextDirection(text: string): 'rtl' | 'ltr' {
  const rtlMatches = text.match(RTL_CHAR_RE);
  const ltrMatches = text.match(LTR_CHAR_RE);
  const rtlCount = rtlMatches ? rtlMatches.length : 0;
  const ltrCount = ltrMatches ? ltrMatches.length : 0;
  if (rtlCount === 0) return 'ltr';
  if (rtlCount >= 3 || rtlCount >= ltrCount) return 'rtl';
  return 'ltr';
}

const DIRECTIONAL_TYPES = new Set([
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'taskList',
  'listItem',
  'taskItem',
  'blockquote',
  'table',
  'tableCell',
  'tableHeader',
]);

// Native ProseMirror attribute + appendTransaction plugin:
// Computes 'rtl' or 'ltr' from node.textContent and stores it in node.attrs.dir
// so <ul>, <ol>, <li>, <p>, <h1-h6>, <blockquote>, <table> always render dir="rtl" cleanly.
const AutoDirExtension = Extension.create({
  name: 'autoDir',
  addGlobalAttributes() {
    return [
      {
        types: Array.from(DIRECTIONAL_TYPES),
        attributes: {
          dir: {
            default: null,
            parseHTML: (element) => element.getAttribute('dir'),
            renderHTML: (attributes) => {
              return attributes && attributes.dir ? { dir: attributes.dir } : {};
            },
          },
        },
      },
    ];
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('autoDirPlugin'),
        appendTransaction(_transactions, _oldState, newState) {
          const tr = newState.tr;
          let modified = false;

          newState.doc.descendants((node, pos) => {
            if (!DIRECTIONAL_TYPES.has(node.type.name)) {
              return;
            }
            const desired = detectTextDirection(node.textContent || '');
            if (node.attrs.dir !== desired) {
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, dir: desired });
              modified = true;
            }
          });

          if (!modified) {
            return null;
          }
          tr.setMeta('addToHistory', false);
          return tr;
        },
      }),
    ];
  },
});

function applyDirModeToWrapper(): void {
  if (dirMode === 'auto') {
    editorEl.removeAttribute('data-dir-mode');
  } else {
    editorEl.setAttribute('data-dir-mode', dirMode);
  }
}

let isApplyingExternalUpdate = false;
let syncTimer: number | undefined;
let lastSentMarkdown = '';

const editor = new Editor({
  element: editorEl,
  extensions: [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] },
    }),
    Link.configure({
      openOnClick: false,
      autolink: true,
      HTMLAttributes: {
        rel: 'noopener noreferrer',
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    Placeholder.configure({
      placeholder: 'Start writing Markdown...',
    }),
    Markdown.configure({
      html: true,
      tightLists: true,
      bulletListMarker: '-',
      linkify: true,
      breaks: false,
      transformPastedText: true,
      transformCopiedText: true,
    }) as any,
    AutoDirExtension,
  ],
  content: '',
  onCreate() {
    applyDirModeToWrapper();
  },
  onUpdate() {
    if (isApplyingExternalUpdate) {
      return;
    }
    setSaveStatus(true);
    scheduleSync();
    updateToolbarState();
  },
  onSelectionUpdate() {
    updateToolbarState();
  },
  onBlur() {
    flushSync();
  },
});

function getMarkdown(): string {
  const storage = editor.storage as unknown as { markdown?: { getMarkdown(): string } };
  return storage.markdown ? storage.markdown.getMarkdown() : '';
}

function scheduleSync(): void {
  if (syncTimer !== undefined) {
    window.clearTimeout(syncTimer);
  }
  syncTimer = window.setTimeout(() => {
    flushSync();
  }, 160);
}

function flushSync(): void {
  if (syncTimer !== undefined) {
    window.clearTimeout(syncTimer);
    syncTimer = undefined;
  }
  const md = getMarkdown();
  if (md !== lastSentMarkdown) {
    lastSentMarkdown = md;
    vscode.postMessage({ type: 'edit', text: md });
  }
}

function setSaveStatus(isDirty: boolean): void {
  if (!saveStatusEl) return;
  saveStatusEl.textContent = isDirty ? 'Unsaved ●' : 'Saved';
  saveStatusEl.classList.toggle('is-dirty', isDirty);
}

function updateToolbarState(): void {
  const activeMap: Record<string, boolean> = {
    h1: editor.isActive('heading', { level: 1 }),
    h2: editor.isActive('heading', { level: 2 }),
    h3: editor.isActive('heading', { level: 3 }),
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    strike: editor.isActive('strike'),
    code: editor.isActive('code'),
    link: editor.isActive('link'),
    bulletList: editor.isActive('bulletList'),
    orderedList: editor.isActive('orderedList'),
    taskList: editor.isActive('taskList'),
    blockquote: editor.isActive('blockquote'),
    codeBlock: editor.isActive('codeBlock'),
  };

  document.querySelectorAll<HTMLButtonElement>('.tb-btn[data-cmd]').forEach((btn) => {
    const cmd = btn.dataset.cmd || '';
    if (cmd in activeMap) {
      btn.classList.toggle('is-active', activeMap[cmd]);
    }
  });

  if (tableToolsEl) {
    tableToolsEl.classList.toggle('hidden', !editor.isActive('table'));
  }
}

function handleToolbarAction(cmd: string): void {
  switch (cmd) {
    case 'h1':
      editor.chain().focus().toggleHeading({ level: 1 }).run();
      break;
    case 'h2':
      editor.chain().focus().toggleHeading({ level: 2 }).run();
      break;
    case 'h3':
      editor.chain().focus().toggleHeading({ level: 3 }).run();
      break;
    case 'bold':
      editor.chain().focus().toggleBold().run();
      break;
    case 'italic':
      editor.chain().focus().toggleItalic().run();
      break;
    case 'strike':
      editor.chain().focus().toggleStrike().run();
      break;
    case 'code':
      editor.chain().focus().toggleCode().run();
      break;
    case 'link': {
      const previousUrl = editor.getAttributes('link').href || '';
      const url = window.prompt('Enter URL (leave empty to remove link):', previousUrl);
      if (url === null) break;
      if (url.trim() === '') {
        editor.chain().focus().extendMarkRange('link').unsetLink().run();
      } else {
        editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
      }
      break;
    }
    case 'bulletList':
      editor.chain().focus().toggleBulletList().run();
      break;
    case 'orderedList':
      editor.chain().focus().toggleOrderedList().run();
      break;
    case 'taskList':
      editor.chain().focus().toggleTaskList().run();
      break;
    case 'blockquote':
      editor.chain().focus().toggleBlockquote().run();
      break;
    case 'codeBlock':
      editor.chain().focus().toggleCodeBlock().run();
      break;
    case 'insertTable':
      editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
      break;
    case 'addRowAfter':
      editor.chain().focus().addRowAfter().run();
      break;
    case 'deleteRow':
      editor.chain().focus().deleteRow().run();
      break;
    case 'addColumnAfter':
      editor.chain().focus().addColumnAfter().run();
      break;
    case 'deleteColumn':
      editor.chain().focus().deleteColumn().run();
      break;
    case 'deleteTable':
      editor.chain().focus().deleteTable().run();
      break;
    case 'dirMode': {
      dirMode = dirMode === 'auto' ? 'rtl' : dirMode === 'rtl' ? 'ltr' : 'auto';
      if (dirModeBtn) {
        dirModeBtn.textContent = dirMode === 'auto' ? 'Auto' : dirMode.toUpperCase();
        dirModeBtn.classList.toggle('is-active', dirMode !== 'auto');
      }
      applyDirModeToWrapper();
      break;
    }
    case 'save':
      flushSync();
      vscode.postMessage({ type: 'save' });
      break;
    case 'openSource':
      flushSync();
      vscode.postMessage({ type: 'openSource' });
      break;
  }
  updateToolbarState();
}

document.querySelectorAll<HTMLButtonElement>('.tb-btn[data-cmd]').forEach((btn) => {
  btn.addEventListener('mousedown', (e) => {
    e.preventDefault();
  });
  btn.addEventListener('click', () => {
    const cmd = btn.dataset.cmd;
    if (cmd) {
      handleToolbarAction(cmd);
    }
  });
});

window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    flushSync();
    vscode.postMessage({ type: 'save' });
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    handleToolbarAction('link');
  }
});

window.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'init' || msg.type === 'update') {
    const incoming = typeof msg.text === 'string' ? msg.text : '';
    const currentMd = getMarkdown();

    if (msg.type === 'update' && incoming === currentMd) {
      setSaveStatus(Boolean(msg.isDirty));
      return;
    }

    isApplyingExternalUpdate = true;
    try {
      editor.commands.setContent(incoming, { emitUpdate: false });
      lastSentMarkdown = getMarkdown();
      applyDirModeToWrapper();
    } finally {
      isApplyingExternalUpdate = false;
    }
    setSaveStatus(Boolean(msg.isDirty));
    updateToolbarState();
  } else if (msg.type === 'dirty') {
    setSaveStatus(Boolean(msg.isDirty));
  } else if (msg.type === 'saved') {
    setSaveStatus(false);
  }
});

vscode.postMessage({ type: 'ready' });
