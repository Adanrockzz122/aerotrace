import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { api, type Setup } from "../api";
import { Guide } from "../app/Guide";
import { useTitle } from "../app/title";
import { WorkButton } from "../ui/controls";
import { Icon } from "../ui/icons";
import { Loading, PageHead, Problem } from "../ui/status";
import { toast } from "../ui/toast";

export function Inspect() {
  useTitle("Inspect a part");
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const setup = useQuery({ queryKey: ["setup"], queryFn: () => api<Setup>("/setup"), staleTime: 60_000 });
  const sample = setup.data?.samples.find((s) => s.file === params.get("sample")) ?? null;
  const [file, setFile] = useState<File | null>(null);
  const [chosenPart, setPart] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const part = chosenPart ?? (file ? "" : (sample?.part_number ?? ""));

  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const start = useMutation({
    mutationFn: () => {
      const body = new FormData();
      body.set("part_number", part);
      if (file) body.set("file", file);
      else if (sample) body.set("sample", sample.file);
      return api<{ id: string }>("/inspections", { method: "POST", body });
    },
    onSuccess: ({ id }) => navigate(`/cases/${id}`),
  });

  const chooseFile = (chosen: File | undefined) => {
    if (!chosen) return;
    const before = { file, sample: params.get("sample"), part: chosenPart };
    setFile(chosen);
    setPart(null);
    start.reset();
    if (before.file || before.sample)
      toast("Photo replaced.", {
        undo: () => {
          setFile(before.file);
          setPart(before.part);
        },
      });
  };
  const chooseSample = (name: string) => {
    setParams({ sample: name }, { replace: true });
    setFile(null);
    setPart(null);
    start.reset();
    // On a phone the photo and the button are above the list.
    if (!matchMedia("(min-width: 1024px)").matches) form.current?.scrollIntoView({ block: "start" });
  };
  const image = preview ?? (sample ? `/api/samples/${sample.file}` : null);

  return (
    <>
      <PageHead title="Inspect a part">Choose a photo and the part it shows. The part number decides which rules apply.</PageHead>
      <Guide />
      {setup.isPending && <Loading what="parts and samples" />}
      {setup.isError && <Problem error={setup.error} retry={() => setup.refetch()} />}
      {setup.data && (
        <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <form
            ref={form}
            className="scroll-mt-4 lg:sticky lg:top-6"
            onSubmit={(event) => {
              event.preventDefault();
              start.mutate();
            }}
          >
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
              className={`group relative block overflow-hidden focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${image ? "aspect-square bg-plate" : "max-lg:min-h-32 lg:aspect-square"}`}
              style={{ viewTransitionName: "part-photo" }}
            >
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/bmp"
                className="sr-only"
                onChange={(event) => {
                  chooseFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              {image && <img src={image} alt={`Chosen photo: ${file?.name ?? sample?.label}`} className="absolute inset-0 size-full object-contain" />}
              <span
                className={`absolute flex items-center transition-colors duration-100 ${
                  image && !dragging
                    ? "inset-x-0 bottom-0 gap-3 bg-[#15191a] px-4 py-3 text-white"
                    : `inset-0 flex-col justify-center gap-2 border-2 border-dashed p-6 text-center ${dragging ? "border-accent bg-accent-wash text-ink" : "border-rule-strong group-hover:border-ink"}`
                }`}
              >
                <Icon name="upload" className={image && !dragging ? "size-4" : "size-6 max-lg:hidden"} />
                {dragging ? (
                  <span className="font-semibold">Drop the photo to use it</span>
                ) : image ? (
                  <>
                    <span className="min-w-0 flex-1 truncate">{file ? file.name : `Sample: ${sample!.label}`}</span>
                    <span className="font-semibold underline underline-offset-4">Change photo</span>
                  </>
                ) : (
                  <>
                    <span className="text-base font-semibold">Drop a photo here, or choose a file</span>
                    <span className="max-w-[40ch] text-ink-2">
                      PNG, JPEG, WebP or BMP, up to {setup.data.max_upload_mb} MB. No private photos. Or pick a sample.
                    </span>
                  </>
                )}
              </span>
            </label>
            <div className="mt-4 grid items-end gap-3 sm:grid-cols-[1fr_auto]">
              <label className="block min-w-0">
                <span className="mb-1.5 block font-medium">Part number</span>
                <select className="field" required value={part} onChange={(e) => setPart(e.target.value)}>
                  <option value="">Choose a part</option>
                  {setup.data.parts.map((p) => (
                    <option key={p.part_number} value={p.part_number}>
                      {p.part_number}, {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <WorkButton state={start.isPending ? "working" : "idle"} working="Uploading" className="btn-main" disabled={!part || !image}>
                Start inspection
              </WorkButton>
            </div>
            {start.isError && (
              <div className="mt-3">
                <Problem error={start.error} />
              </div>
            )}
            <p className="mt-3 text-xs text-ink-2">Part records and their rules are synthetic, written for this demo.</p>
          </form>
          <section aria-labelledby="samples">
            <h2 id="samples" className="title mb-3">
              Sample photos
            </h2>
            <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3">
              {setup.data.samples.map((s) => (
                <li key={s.file}>
                  <button
                    type="button"
                    aria-pressed={!file && sample?.file === s.file}
                    onClick={() => chooseSample(s.file)}
                    className="group/s w-full text-left"
                  >
                    <span className="block outline-offset-2 group-hover/s:outline-2 group-hover/s:outline-rule-strong group-aria-pressed/s:outline-3 group-aria-pressed/s:outline-accent">
                      <img src={`/api/samples/${s.file}`} alt="" loading="lazy" width={200} height={200} className="aspect-square w-full bg-plate object-cover" />
                    </span>
                    <span className="mt-2 flex items-center gap-1.5 font-medium">
                      {!file && sample?.file === s.file && <Icon name="check" className="size-4 text-accent" />}
                      {s.label}
                    </span>
                    <span className="block text-xs text-ink-2">{s.note}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}
