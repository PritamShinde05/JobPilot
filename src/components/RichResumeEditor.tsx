import { useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Italic, List } from 'lucide-react';

interface RichResumeEditorProps {
  value: string;
  onChange: (plainText: string) => void;
  ariaLabel: string;
  readOnly?: boolean;
}

function textToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return escaped
    .split('\n')
    .map((line) => `<p>${line || '<br>'}</p>`)
    .join('');
}

export function RichResumeEditor({ value, onChange, ariaLabel, readOnly = false }: RichResumeEditorProps) {
  const editor = useEditor({
    extensions: [StarterKit],
    content: textToHtml(value),
    editable: !readOnly,
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getText({ blockSeparator: '\n' }).trim());
    },
  });

  useEffect(() => {
    if (editor && editor.getText({ blockSeparator: '\n' }).trim() !== value.trim()) {
      editor.commands.setContent(textToHtml(value), { emitUpdate: false });
    }
  }, [value, editor]);

  if (!editor) return null;

  return (
    <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
      {!readOnly && (
        <div className="flex items-center gap-1 px-2.5 py-1.5 border-b border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBold().run()}
            aria-label="Bold"
            className={`p-1.5 rounded text-slate-600 hover:bg-slate-200 transition-colors ${
              editor.isActive('bold') ? 'bg-slate-200 text-slate-900' : ''
            }`}
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            aria-label="Italic"
            className={`p-1.5 rounded text-slate-600 hover:bg-slate-200 transition-colors ${
              editor.isActive('italic') ? 'bg-slate-200 text-slate-900' : ''
            }`}
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            aria-label="Bullet list"
            className={`p-1.5 rounded text-slate-600 hover:bg-slate-200 transition-colors ${
              editor.isActive('bulletList') ? 'bg-slate-200 text-slate-900' : ''
            }`}
          >
            <List className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      <div className="tiptap-editor p-3 text-sm text-slate-800 leading-relaxed" aria-label={ariaLabel}>
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
