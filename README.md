# Editable Markdown View

Right-click any `.md` or `.markdown` file in **VS Code** or **Antigravity IDE** to open it in a live, **editable rendered Markdown view** (WYSIWYG) — not a read-only preview — that syncs and saves directly back to the real `.md` file on disk.

## Key Features

- **Right-Click to Edit Rendered Markdown:** Right-click any `.md` file in the Explorer (or click the **Open in Editable Markdown View** icon in the Markdown editor title bar) to launch it in a dedicated rich editor tab.
- **Saves Directly to the Real File:** Backed by VS Code's `CustomTextEditorProvider` and `TextDocument`, every edit updates the underlying document with preserved line endings (`LF` / `CRLF`), native dirty-tab indicators (`●`), `Ctrl+S` / `Cmd+S` saving, and external change synchronization.
- **Full Rich Markdown & Interactive Tables:** Edit headings (`H1`–`H6`), bold, italic, strikethrough, inline code, fenced code blocks, blockquotes, links, bullet/numbered lists, task checklists (`- [ ]`), and **GFM tables** (with `+Row`, `-Row`, `+Col`, `-Col`, and `Delete Table` controls).
- **Automatic RTL & LTR (`dir="auto"`):** Mixed Arabic and English paragraphs, headings, lists, and table cells automatically align in their natural reading direction.
- **Distinct Visual Tab Identity:** Editable Markdown tabs are clearly marked with a custom cyan `M↓` tab icon, a `✦` tab title prefix, a `2px` cyan accent top border, and a `✦ Rich` toolbar badge, plus a one-click **Source** button to jump back to raw Markdown anytime.

## Usage

1. Right-click any `.md` / `.markdown` file in the Explorer and select **Open in Editable Markdown View**.
2. Edit the rendered headings, text, lists, or table cells directly.
3. Press `Ctrl+S` (`Cmd+S` on macOS) or click **Save** in the toolbar to save directly to the `.md` file.
4. Click **Source** (or the code icon in the editor title bar) to switch back to the raw Markdown source editor.

## Development & Packaging

```bash
npm install
npm run typecheck
npm run build
npm run package
```

To install the generated `.vsix` locally:

```bash
code --install-extension editable-markdown-view-1.0.2.vsix --force
# or in Antigravity IDE:
antigravity-ide --install-extension editable-markdown-view-1.0.2.vsix --force
```

## Repository & License

- **Repository:** https://github.com/JadaanDev/Editable-Markdown-View-Extension
- **License:** [MIT](LICENSE) — © 2026 Mohammed Jadaan (`@JadaanDev`)
