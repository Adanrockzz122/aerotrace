import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { api, type Sample, type Setup } from "../api";
import { Loading, PageHead, Panel, Problem } from "../ui";

export function Inspect() {
  const navigate = useNavigate();
  const setup = useQuery({ queryKey: ["setup"], queryFn: () => api<Setup>("/setup") });
  const [part, setPart] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sample, setSample] = useState<Sample | null>(null);
  const [dragging, setDragging] = useState(false);

  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const start = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.set("part_number", part);
      if (file) form.set("file", file);
      else if (sample) form.set("sample", sample.file);
      return api<{ id: string }>("/inspections", { method: "POST", body: form });
    },
    onSuccess: ({ id }) => navigate(`/cases/${id}`),
  });

  if (setup.isPending) return <Loading what="parts and samples" />;
  if (setup.isError) return <Problem error={setup.error} retry={() => setup.refetch()} />;
  const { parts, samples, max_upload_mb } = setup.data;

  const chooseFile = (chosen: File | undefined) => {
    if (!chosen) return;
    setFile(chosen);
    setSample(null);
    start.reset();
  };
  const image = preview ?? (sample ? `/api/samples/${sample.file}` : null);

  return (
    <>
      <PageHead title="Inspect a part">
        Choose a photo and the part it shows. The part number decides which reference photos and
        which acceptance limits are used.
      </PageHead>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,420px)_1fr]">
        <form
          className="lg:sticky lg:top-4"
          onSubmit={(event) => {
            event.preventDefault();
            start.mutate();
          }}
        >
          <Panel title="Photo and part">
            <label
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                chooseFile(event.dataTransfer.files[0]);
              }}
              className={`frame-marks block cursor-pointer focus-within:outline-2 focus-within:outline-accent ${dragging ? "bg-sunk" : ""}`}
            >
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/bmp"
                className="sr-only"
                onChange={(event) => chooseFile(event.target.files?.[0])}
              />
              {image ? (
                <img src={image} alt="Chosen part" className="mx-auto aspect-square max-h-80 object-contain" />
              ) : (
                <span className="flex aspect-square max-h-80 w-full flex-col items-center justify-center gap-1 bg-sunk text-center">
                  <span className="font-medium">Drop a photo here or browse</span>
                  <span className="text-ink-2">PNG, JPEG, WebP or BMP up to {max_upload_mb} MB. Do not upload private photos.</span>
                </span>
              )}
            </label>
            {image && (
              <p className="mt-2 text-[13px] break-all text-ink-2">
                {file ? file.name : `Sample: ${sample?.label}`}. Click the photo to choose another file.
              </p>
            )}
            <label className="mt-4 block">
              <span className="mb-1 block font-medium">Part number</span>
              <select className="field" required value={part} onChange={(e) => setPart(e.target.value)}>
                <option value="">Choose a part</option>
                {parts.map((p) => (
                  <option key={p.part_number} value={p.part_number}>
                    {p.part_number}, {p.name}
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-1 text-[13px] text-ink-2">
              Part records and their limits are synthetic, made for this demo.
            </p>
            {start.isError && (
              <div className="mt-3">
                <Problem error={start.error} />
              </div>
            )}
            <button
              className="btn btn-main mt-4 w-full"
              disabled={!part || (!file && !sample) || start.isPending}
            >
              {start.isPending ? "Uploading" : "Start inspection"}
            </button>
          </Panel>
        </form>
        <Panel title="Sample photos" side={<span className="text-[13px] text-ink-2">MVTec AD, CC BY-NC-SA 4.0</span>}>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {samples.map((s) => (
              <li key={s.file}>
                <button
                  type="button"
                  aria-pressed={sample?.file === s.file}
                  onClick={() => {
                    setSample(s);
                    setFile(null);
                    setPart(s.part_number);
                    start.reset();
                  }}
                  className="flex h-full w-full flex-col border bg-sheet p-2 text-left hover:border-rule-strong aria-pressed:border-accent aria-pressed:outline-1 aria-pressed:outline-accent"
                >
                  <img
                    src={`/api/samples/${s.file}`}
                    alt=""
                    loading="lazy"
                    className="aspect-square w-full object-cover"
                  />
                  <span className="mt-2 block font-medium">{s.label}</span>
                  <span className="block text-[13px] text-ink-2">{s.note}</span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
