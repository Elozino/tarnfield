import { guessKind, type PickedFile, UPLOAD_KINDS } from '@/lib/uploads';
import { TEXT_BUTTON } from './buttons';
import { Field, INPUT } from './form';

export function FilePicker({
  files,
  onChange,
}: {
  files: PickedFile[];
  onChange: (files: PickedFile[]) => void;
}) {
  const add = (list: FileList | null) =>
    onChange([
      ...files,
      ...[...(list ?? [])].map((file) => ({ file, kind: guessKind(file.name) })),
    ]);
  const setKind = (index: number, value: string) => {
    const kind = UPLOAD_KINDS.find(([k]) => k === value)?.[0];
    if (kind) onChange(files.map((f, i) => (i === index ? { ...f, kind } : f)));
  };

  return (
    <>
      <Field
        label="Files"
        hint="PDF, Word, Excel, CSV or text, up to 8. Each one is checked for scripts and macros before it is opened."
      >
        {(id) => (
          <input
            id={id}
            type="file"
            multiple
            accept=".pdf,.docx,.doc,.xlsx,.xls,.csv,.txt,.md"
            className="w-full file:mr-3 file:min-h-10 file:cursor-pointer file:rounded-btn file:border file:border-solid file:border-control file:bg-sheet file:px-4"
            onChange={(e) => {
              add(e.target.files);
              // So that choosing the same file again still counts as a change.
              e.target.value = '';
            }}
          />
        )}
      </Field>
      <ul className="mb-4 space-y-1.5">
        {files.map(({ file, kind }, i) => (
          <li
            key={`${file.name}-${file.lastModified}`}
            className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 wrap-anywhere"
          >
            {file.name}
            <select
              aria-label={`What ${file.name} is`}
              className={INPUT}
              value={kind}
              onChange={(e) => setKind(i, e.target.value)}
            >
              {UPLOAD_KINDS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={TEXT_BUTTON}
              onClick={() => onChange(files.filter((_, j) => j !== i))}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
