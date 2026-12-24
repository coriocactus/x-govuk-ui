"use client";
import type { LexicalEditor, NodeKey } from "lexical";
import { createStore, type EditorUpload } from "./editor-context";

// What an attachment is, and what each editor keeps of its attachments outside the document. That
// is the uploads in progress, each upload's result, and which attachment's caption or description
// is open.

/** What an attachment is, with where its file is, what kind it is, and what is said of it. */
export type AttachmentData = {
  /** Where the file is, as the service stores it. */
  src: string;
  contentType: string;
  fileName: string;
  fileSize: number | null;
  altText: string;
  caption: string;
  width: number | null;
  height: number | null;
  /** An image of a file that is not an image, such as a PDF's first page. */
  preview: string | null;
  /** The service's own name for the file. */
  id: string | null;
  /** The upload this is waiting on, while its file is stored. */
  upload: string | null;
};

/** An attachment with nothing said of it, which reading an attachment fills in. @internal */
export const blank: AttachmentData = {
  src: "",
  contentType: "",
  fileName: "",
  fileSize: null,
  altText: "",
  caption: "",
  width: null,
  height: null,
  preview: null,
  id: null,
  upload: null,
};

/** Images the browser draws, other than SVG, which may contain script. */
export const isImageType = (type: string) => type.startsWith("image/") && !type.includes("svg");
/** Video the browser plays. @internal */
export const isVideoType = (type: string) => type.startsWith("video/");

/**
 * What kind of attachment a file is. It is an image, shown as itself or by its preview, a video, or
 * any other file. @internal
 */
export function attachmentKind({
  contentType,
  preview,
}: Pick<AttachmentData, "contentType" | "preview">): "image" | "video" | "file" {
  if (isImageType(contentType) || preview) {
    return "image";
  }
  if (isVideoType(contentType)) {
    return "video";
  }
  return "file";
}

/** An attachment's file size, as users read one. */
export function humanSize(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const units = ["KB", "MB", "GB", "TB"];
  let size = bytes / 1024;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit++;
  }
  return `${size.toFixed(size < 10 ? 1 : 0)} ${units[unit]}`;
}

/** A file name's extension, as a file attachment shows its type. @internal */
export function extension(name: string) {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** A number from an attribute, such as an image's width, or null. @internal */
export const number = (value: string | null | undefined) => {
  const parsed = value ? Number.parseInt(value, 10) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
};

// What each editor keeps of its attachments outside the document.

/**
 * Where a file given to the editor has got to. A `stored` file is where its store says, and a
 * `stopped` one's attachment went while it was being stored. Both are kept for an attachment that
 * Undo brings back, which takes the stored file, or has the stopped one stored again. @internal
 */
export type Upload =
  | {
      status: "storing";
      file: File;
      /** The file's own address in the page, for an image, which shows meanwhile. */
      preview: string | null;
      /** How much of the file has been sent, from 0 to 100. */
      progress: number;
      controller: AbortController;
    }
  | { status: "stored"; result: EditorUpload }
  | { status: "failed" }
  | { status: "stopped"; file: File };

/** What an editor keeps of its attachments outside the document. */
type AttachmentState = {
  /** Each file given to the editor, by the key that its attachment waits on. */
  uploads: ReturnType<typeof createStore<ReadonlyMap<string, Upload>>>;
  /** The attachment whose caption, or description, is being written. */
  caption: ReturnType<typeof createStore<NodeKey | null>>;
  alt: ReturnType<typeof createStore<NodeKey | null>>;
  /** Whether the editor takes attachments, and of which types. */
  enabled: boolean;
  permitted: readonly string[] | null;
  accept: (file: File) => boolean;
  /** Starts storing a file, for a node made to wait on it. */
  start: (key: string) => void;
  /** Stops storing a file, as the last node waiting on it goes. */
  stop: (key: string) => void;
};

const states = new WeakMap<LexicalEditor, AttachmentState>();

/** The attachments an editor keeps outside its document. @internal */
export function attachmentState(editor: LexicalEditor): AttachmentState {
  let state = states.get(editor);
  if (!state) {
    state = {
      uploads: createStore<ReadonlyMap<string, Upload>>(new Map()),
      caption: createStore<NodeKey | null>(null),
      alt: createStore<NodeKey | null>(null),
      enabled: false,
      permitted: null,
      accept: () => true,
      start: () => {},
      stop: () => {},
    };
    states.set(editor, state);
  }
  return state;
}

/**
 * Whether a permitted type covers a type. It does when they are the same, or when the permitted
 * type names a whole kind, as `image/*` names every image. An image of an unknown kind, such as one
 * read from a page, is permitted wherever any image is.
 */
function matchesType(permitted: string, type: string) {
  if (permitted === type) {
    return true;
  }
  const [kind, subtype] = permitted.toLowerCase().split("/");
  const [typeKind, typeSubtype] = type.toLowerCase().split("/");
  return kind === typeKind && (subtype === "*" || typeSubtype === "*");
}

/** Whether the editor takes files of a type, as `permittedAttachmentTypes` says. @internal */
export function permits(state: AttachmentState, type: string) {
  return (
    state.enabled &&
    (state.permitted === null || state.permitted.some((permitted) => matchesType(permitted, type)))
  );
}

/**
 * Whether the editor keeps a pasted attachment, or one given to `insertAttachment`. Its type must be
 * permitted. A file with no type counts as `application/octet-stream`, as it did when it was
 * stored. Any upload the attachment waits on must be this editor's own, because no other editor's
 * upload can give it an address. An attachment copied while it was uploading in another editor
 * would otherwise wait for ever, and never be in the value. @internal
 */
export function keepsPasted(
  state: AttachmentState,
  { contentType, upload }: Pick<AttachmentData, "contentType" | "upload">,
) {
  const own = !upload || state.uploads.get().has(upload);
  return own && permits(state, contentType || "application/octet-stream");
}

/** Says where a file has got to. @internal */
export function setUpload(state: AttachmentState, key: string, upload: Upload) {
  state.uploads.set(new Map(state.uploads.get()).set(key, upload));
}

/** Whether any file is still being stored. @internal */
export function anyStoring(uploads: ReadonlyMap<string, Upload>) {
  return [...uploads.values()].some((upload) => upload.status === "storing");
}

/** Starts storing a file under a key, and shows it from the local file meanwhile. */
export function beginUpload(state: AttachmentState, key: string, file: File) {
  const preview = isImageType(file.type) ? URL.createObjectURL(file) : null;
  const controller = new AbortController();
  setUpload(state, key, { status: "storing", file, preview, progress: 0, controller });
  queueMicrotask(() => state.start(key));
}
