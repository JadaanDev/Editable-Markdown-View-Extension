import * as crypto from 'crypto';
import * as path from 'path';
import * as vscode from 'vscode';

const VIEW_TYPE = 'editableMarkdown.editor';

export function activate(context: vscode.ExtensionContext): void {
  const provider = new EditableMarkdownEditorProvider(context);

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(VIEW_TYPE, provider, {
      webviewOptions: {
        retainContextWhenHidden: true,
      },
      supportsMultipleEditorsPerDocument: false,
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('editableMarkdown.openEditor', async (uri?: vscode.Uri) => {
      const targetUri =
        uri ??
        vscode.window.activeTextEditor?.document.uri ??
        getActiveTabUri();

      if (!targetUri) {
        vscode.window.showWarningMessage('Select a Markdown (.md) file to open in Editable Markdown View.');
        return;
      }

      await vscode.commands.executeCommand('vscode.openWith', targetUri, VIEW_TYPE);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('editableMarkdown.openSource', async (uri?: vscode.Uri) => {
      const targetUri = uri ?? getActiveTabUri();
      if (!targetUri) {
        return;
      }
      await vscode.commands.executeCommand('vscode.openWith', targetUri, 'default');
    })
  );
}

export function deactivate(): void {}

function getActiveTabUri(): vscode.Uri | undefined {
  const activeTab = vscode.window.tabGroups.activeTabGroup.activeTab;
  const input = activeTab?.input as { uri?: vscode.Uri } | undefined;
  return input?.uri;
}

class EditableMarkdownEditorProvider implements vscode.CustomTextEditorProvider {
  constructor(private readonly context: vscode.ExtensionContext) {}

  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    const mediaRoot = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    webviewPanel.iconPath = vscode.Uri.joinPath(mediaRoot, 'tab-icon.svg');
    webviewPanel.title = `✦ ${path.basename(document.uri.fsPath)}`;
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [mediaRoot],
    };

    webviewPanel.webview.html = this.getHtmlForWebview(webviewPanel.webview);

    let lastSyncedFromWebview: string | null = null;
    let isApplyingEdit = false;

    const postDocumentToWebview = (type: 'init' | 'update') => {
      webviewPanel.webview.postMessage({
        type,
        text: document.getText(),
        fileName: path.basename(document.uri.fsPath),
        isDirty: document.isDirty,
      });
    };

    const changeDocSubscription = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() !== document.uri.toString()) {
        return;
      }
      if (isApplyingEdit) {
        return;
      }
      const currentText = document.getText();
      if (lastSyncedFromWebview !== null && currentText === lastSyncedFromWebview) {
        return;
      }
      lastSyncedFromWebview = null;
      postDocumentToWebview('update');
    });

    const saveDocSubscription = vscode.workspace.onDidSaveTextDocument((savedDoc) => {
      if (savedDoc.uri.toString() !== document.uri.toString()) {
        return;
      }
      webviewPanel.webview.postMessage({
        type: 'saved',
        isDirty: false,
      });
    });

    const messageSubscription = webviewPanel.webview.onDidReceiveMessage(async (message) => {
      switch (message?.type) {
        case 'ready': {
          postDocumentToWebview('init');
          break;
        }
        case 'edit': {
          if (typeof message.text !== 'string') {
            return;
          }
          const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
          const normalized = message.text.replace(/\r?\n/g, eol);
          const currentText = document.getText();

          if (normalized === currentText) {
            return;
          }

          lastSyncedFromWebview = normalized;
          isApplyingEdit = true;
          try {
            const edit = new vscode.WorkspaceEdit();
            const fullRange = new vscode.Range(
              new vscode.Position(0, 0),
              document.positionAt(currentText.length)
            );
            edit.replace(document.uri, fullRange, normalized);
            await vscode.workspace.applyEdit(edit);
            webviewPanel.webview.postMessage({
              type: 'dirty',
              isDirty: document.isDirty,
            });
          } finally {
            isApplyingEdit = false;
          }
          break;
        }
        case 'save': {
          await document.save();
          break;
        }
        case 'openSource': {
          await vscode.commands.executeCommand('vscode.openWith', document.uri, 'default');
          break;
        }
      }
    });

    webviewPanel.onDidDispose(() => {
      changeDocSubscription.dispose();
      saveDocSubscription.dispose();
      messageSubscription.dispose();
    });
  }

  private getHtmlForWebview(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'webview.js')
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'webview.css')
    );
    const nonce = crypto.randomBytes(16).toString('hex');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} https: data:; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
  <title>Editable Markdown View</title>
  <link rel="stylesheet" href="${styleUri}">
</head>
<body>
  <div id="app">
    <header class="toolbar" role="toolbar" aria-label="Markdown formatting toolbar">
      <span class="ext-badge" title="Editable Markdown View">✦ Rich</span>
      <span class="tb-sep"></span>
      <div class="toolbar-group">
        <button type="button" class="tb-btn" data-cmd="h1" title="Heading 1">H1</button>
        <button type="button" class="tb-btn" data-cmd="h2" title="Heading 2">H2</button>
        <button type="button" class="tb-btn" data-cmd="h3" title="Heading 3">H3</button>
      </div>
      <span class="tb-sep"></span>
      <div class="toolbar-group">
        <button type="button" class="tb-btn" data-cmd="bold" title="Bold (Ctrl+B)"><b>B</b></button>
        <button type="button" class="tb-btn" data-cmd="italic" title="Italic (Ctrl+I)"><i>I</i></button>
        <button type="button" class="tb-btn" data-cmd="strike" title="Strikethrough"><s>S</s></button>
        <button type="button" class="tb-btn" data-cmd="code" title="Inline Code">&lt;/&gt;</button>
        <button type="button" class="tb-btn" data-cmd="link" title="Insert / Edit Link">Link</button>
      </div>
      <span class="tb-sep"></span>
      <div class="toolbar-group">
        <button type="button" class="tb-btn" data-cmd="bulletList" title="Bullet List">• List</button>
        <button type="button" class="tb-btn" data-cmd="orderedList" title="Numbered List">1. List</button>
        <button type="button" class="tb-btn" data-cmd="taskList" title="Task List">☑ Task</button>
        <button type="button" class="tb-btn" data-cmd="blockquote" title="Quote">❝</button>
        <button type="button" class="tb-btn" data-cmd="codeBlock" title="Code Block">{ }</button>
        <button type="button" class="tb-btn" data-cmd="insertTable" title="Insert Table">Table</button>
      </div>
      <div id="tableTools" class="toolbar-group table-tools hidden">
        <span class="tb-sep"></span>
        <button type="button" class="tb-btn" data-cmd="addRowAfter" title="Add Row Below">+Row</button>
        <button type="button" class="tb-btn" data-cmd="deleteRow" title="Delete Row">-Row</button>
        <button type="button" class="tb-btn" data-cmd="addColumnAfter" title="Add Column Right">+Col</button>
        <button type="button" class="tb-btn" data-cmd="deleteColumn" title="Delete Column">-Col</button>
        <button type="button" class="tb-btn tb-danger" data-cmd="deleteTable" title="Delete Table">×Table</button>
      </div>
      <div class="toolbar-spacer"></div>
      <div class="toolbar-group">
        <button type="button" class="tb-btn" data-cmd="dirMode" id="dirModeBtn" title="Toggle Direction Mode (Auto / RTL / LTR)">Auto</button>
        <span class="tb-sep"></span>
        <span id="saveStatus" class="status-pill">Saved</span>
        <button type="button" class="tb-btn tb-primary" data-cmd="save" title="Save File (Ctrl+S)">Save</button>
        <button type="button" class="tb-btn" data-cmd="openSource" title="Open Raw Markdown Source">Source</button>
      </div>
    </header>
    <main class="editor-scroll">
      <div id="editor" class="markdown-body"></div>
    </main>
  </div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}
