"use client";

// Brief & Reference โน้ตเพิ่มเติม editor (round 61): the project's Tiptap (as
// components/ui/RichTextEditor.jsx) with B · I · U · bullet list · ordered list ·
// link, a placeholder and Ctrl/⌘ + Enter = submit. Emits HTML ("" when empty).
// The server re-sanitises it (lib/tasks/briefRef.js sanitizeNoteHtml). The
// content is read from `value` on mount only: remount (key) to reset it.

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { isHttpUrl } from "@/lib/projects/rules";

const btn =
  "flex min-h-8 min-w-8 items-center justify-center rounded-[8px] px-1.5 text-xs text-fg-muted transition-colors hover:bg-card-inset hover:text-fg focus-visible:outline-2 focus-visible:outline-brand-500 aria-pressed:bg-accent-soft aria-pressed:text-accent-fg";

export default function NoteEditor({ id, value = "", onChange, onSubmit, placeholder = "เขียนโน้ตเพิ่มเติม…", label, large = false, autoFocus = false }) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [href, setHref] = useState("");
  // The editor keeps the props it was created with: read the latest onSubmit via a ref.
  const submitRef = useRef(onSubmit);
  useEffect(() => {
    submitRef.current = onSubmit;
  });
  const editor = useEditor({
    immediatelyRender: false,
    autofocus: autoFocus ? "end" : false,
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        codeBlock: false,
        code: false,
        horizontalRule: false,
        strike: false,
        link: { openOnClick: false, autolink: true, protocols: ["http", "https"], HTMLAttributes: { rel: "noopener", target: "_blank" } },
      }),
      Placeholder.configure({ placeholder }),
    ],
    content: value || "",
    editorProps: {
      attributes: {
        id,
        role: "textbox",
        "aria-multiline": "true",
        ...(label ? { "aria-label": label } : {}),
        class: `rich-text ${large ? "min-h-24 text-base" : "min-h-20 text-sm"} px-3.5 py-3 text-fg outline-none`,
      },
      handleKeyDown: (_view, e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          submitRef.current?.();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? "" : e.getHTML()),
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            underline: e.isActive("underline"),
            bullet: e.isActive("bulletList"),
            ordered: e.isActive("orderedList"),
            link: e.isActive("link"),
          }
        : null,
  });

  const tools = [
    { key: "bold", label: "Bold", text: <b>B</b>, run: (c) => c.toggleBold() },
    { key: "italic", label: "Italic", text: <i>I</i>, run: (c) => c.toggleItalic() },
    { key: "underline", label: "Underline", text: <u>U</u>, run: (c) => c.toggleUnderline() },
    { key: "bullet", label: "รายการ", text: "• รายการ", run: (c) => c.toggleBulletList() },
    { key: "ordered", label: "ลำดับ", text: "1. ลำดับ", run: (c) => c.toggleOrderedList() },
  ];

  const openLink = () => {
    setHref(editor?.getAttributes("link").href ?? "");
    setLinkOpen(true);
  };
  const applyLink = () => {
    const url = href.trim();
    if (!editor) return;
    if (!url) editor.chain().focus().extendMarkRange("link").unsetLink().run();
    else if (isHttpUrl(url)) editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    else return;
    setLinkOpen(false);
  };

  return (
    <div>
      <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 border-b border-line-subtle bg-card-inset/60 p-1">
        {tools.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-label={t.label}
            title={t.label}
            aria-pressed={state ? !!state[t.key] : false}
            disabled={!editor}
            onClick={() => editor && t.run(editor.chain().focus()).run()}
            className={btn}
          >
            {t.text}
          </button>
        ))}
        <button type="button" aria-label="ลิงก์" aria-pressed={state ? !!state.link : false} aria-expanded={linkOpen} disabled={!editor} onClick={openLink} className={btn}>
          ลิงก์
        </button>
        {linkOpen && (
          <span className="flex min-w-0 flex-1 items-center gap-1">
            <input
              type="url"
              value={href}
              onChange={(e) => setHref(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyLink();
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setLinkOpen(false);
                }
              }}
              placeholder="https://"
              aria-label="ที่อยู่ลิงก์"
              aria-invalid={!!href.trim() && !isHttpUrl(href.trim()) ? true : undefined}
              autoFocus
              className="min-h-8 min-w-0 flex-1 rounded-[8px] border border-line bg-card px-2 text-xs text-fg outline-none focus:border-brand-500 aria-invalid:border-danger"
            />
            <button type="button" onClick={applyLink} className={`${btn} font-semibold text-accent-fg`}>
              {href.trim() ? "ใส่ลิงก์" : "เอาลิงก์ออก"}
            </button>
          </span>
        )}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
