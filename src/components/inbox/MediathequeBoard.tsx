"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FileText,
  Loader2,
  Megaphone,
  Pencil,
  Trash2,
  Upload,
} from "lucide-react";
import {
  LIBRARY_RETENTION_DAYS,
  libraryExpiresAt,
} from "@/lib/inbox/library-retention";
import { cn } from "@/lib/utils";

interface LibraryFile {
  id: string;
  mime: string;
  kind: "image" | "video" | "document" | string;
  filename: string | null;
  caption: string | null;
  createdByName: string | null;
  createdAt: string;
  fileUrl: string;
  sizeBytes?: number | null;
}

/** Au-delà, WhatsApp refuse le fichier : la Diffusion ne l'envoie qu'à Facebook et Instagram. */
const WHATSAPP_MAX_BYTES = 16 * 1024 * 1024;
const tropGrosPourWhatsApp = (f: { kind: string; sizeBytes?: number | null }) =>
  f.kind === "video" && (f.sizeBytes ?? 0) > WHATSAPP_MAX_BYTES;

interface Annonce {
  id: string;
  title: string;
  active: boolean;
}

type Filtre = "tous" | "maya" | "equipe";

const FILTRES: { value: Filtre; label: string }[] = [
  { value: "tous", label: "Tous" },
  { value: "maya", label: "Maya (agent marketing)" },
  { value: "equipe", label: "Équipe" },
];

/** Un fichier vient de l'agent marketing quand son auteur porte le nom de Maya. */
export const estDeMaya = (f: Pick<LibraryFile, "createdByName">) =>
  /maya/i.test(f.createdByName ?? "");

const quand = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

async function api<T>(
  url: string,
  init?: { method?: string; body?: unknown },
): Promise<T> {
  const res = await fetch(url, {
    method: init?.method ?? "GET",
    headers:
      init?.body === undefined
        ? undefined
        : { "Content-Type": "application/json" },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Action impossible");
  return data as T;
}

/**
 * Médiathèque en grille : tous les fichiers (les plus récents d'abord), filtre Maya / équipe,
 * ajout depuis l'ordinateur, modification (nom, légende), suppression, et ajout ou retrait des annonces
 * de la Diffusion (60 au plus).
 */
export function MediathequeBoard() {
  const [fichiers, setFichiers] = useState<LibraryFile[] | null>(null);
  const [annonces, setAnnonces] = useState<Annonce[]>([]);
  const [filtre, setFiltre] = useState<Filtre>("tous");
  const [occupe, setOccupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [edition, setEdition] = useState<{
    id: string;
    filename: string;
    caption: string;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [tick, setTick] = useState(0);
  const recharger = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    let alive = true;
    Promise.all([
      api<{ items: LibraryFile[] }>("/api/inbox/library"),
      api<{ items: Annonce[] }>("/api/inbox/diffusion/media").catch(() => ({
        items: [] as Annonce[],
      })),
    ])
      .then(([lib, diff]) => {
        if (!alive) return;
        setFichiers(lib.items);
        setAnnonces(diff.items);
        setErreur(null);
      })
      .catch((e) => {
        if (!alive) return;
        setFichiers([]);
        setErreur(e instanceof Error ? e.message : "Médiathèque indisponible");
      });
    return () => {
      alive = false;
    };
  }, [tick]);

  const visibles = useMemo(
    () =>
      (fichiers ?? []).filter((f) =>
        filtre === "tous"
          ? true
          : filtre === "maya"
            ? estDeMaya(f)
            : !estDeMaya(f),
      ),
    [fichiers, filtre],
  );
  const enDiffusion = useMemo(
    () => new Map(annonces.map((a) => [a.id, a])),
    [annonces],
  );

  const televerser = async (file: File) => {
    setOccupe("upload");
    setErreur(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/inbox/library", {
        method: "POST",
        body: form,
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error ?? "Téléversement impossible");
      recharger();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Téléversement impossible");
    } finally {
      setOccupe(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const basculer = async (f: LibraryFile) => {
    setOccupe(f.id);
    setErreur(null);
    try {
      const present = enDiffusion.has(f.id);
      const d = await api<{ items: Annonce[] }>("/api/inbox/diffusion/media", {
        method: present ? "DELETE" : "POST",
        body: present
          ? { id: f.id }
          : { id: f.id, caption: f.caption ?? undefined },
      });
      setAnnonces(d.items);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Action impossible");
    } finally {
      setOccupe(null);
    }
  };

  const enregistrer = async () => {
    if (!edition) return;
    setOccupe(edition.id);
    setErreur(null);
    try {
      const d = await api<{ item: LibraryFile }>(
        `/api/inbox/library/${edition.id}`,
        {
          method: "PATCH",
          body: { filename: edition.filename, caption: edition.caption },
        },
      );
      setFichiers((list) =>
        (list ?? []).map((f) => (f.id === d.item.id ? d.item : f)),
      );
      setEdition(null);
      recharger();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Enregistrement impossible");
    } finally {
      setOccupe(null);
    }
  };

  const supprimer = async (f: LibraryFile) => {
    const nom = f.filename ?? f.caption ?? "ce fichier";
    if (
      !window.confirm(
        `Supprimer définitivement « ${nom} » ? Il sera aussi retiré de la Diffusion.`,
      )
    )
      return;
    setOccupe(f.id);
    setErreur(null);
    try {
      await api(`/api/inbox/library/${f.id}`, { method: "DELETE" });
      setFichiers((list) => (list ?? []).filter((x) => x.id !== f.id));
      setAnnonces((list) => list.filter((a) => a.id !== f.id));
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Suppression impossible");
    } finally {
      setOccupe(null);
    }
  };

  return (
    // WHY: le layout de la messagerie fixe la hauteur (overflow hidden) : la page porte son propre défilement.
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-6xl space-y-4 p-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Médiathèque</h1>
            <p className="text-sm text-slate-500">
              Visuels et vidéos de la messagerie, dont ceux générés chaque jour
              par Maya. {annonces.length}/60 dans la Diffusion. Chaque fichier
              est supprimé automatiquement {LIBRARY_RETENTION_DAYS} jours après
              son ajout.
            </p>
          </div>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={occupe === "upload"}
            className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {occupe === "upload" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Upload className="size-4" />
            )}
            Ajouter un fichier
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void televerser(f);
            }}
          />
        </header>

        <div
          className="flex flex-wrap gap-2"
          role="tablist"
          aria-label="Filtrer les fichiers"
        >
          {FILTRES.map((f) => (
            <button
              key={f.value}
              type="button"
              role="tab"
              aria-selected={filtre === f.value}
              onClick={() => setFiltre(f.value)}
              className={cn(
                "rounded-full border px-3 py-1 text-sm",
                filtre === f.value
                  ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                  : "text-slate-600",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        {erreur && (
          <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">
            {erreur}
          </p>
        )}

        {!fichiers ? (
          <Loader2 className="size-5 animate-spin text-slate-400" />
        ) : visibles.length === 0 ? (
          <p className="text-sm text-slate-500">Aucun fichier.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {visibles.map((f) => {
              const annonce = enDiffusion.get(f.id);
              const diffusable = f.kind === "image" || f.kind === "video";
              return (
                <li
                  key={f.id}
                  className="flex flex-col overflow-hidden rounded-lg border bg-white dark:bg-slate-900"
                >
                  <a
                    href={f.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex aspect-[4/5] items-center justify-center bg-slate-100"
                  >
                    {f.kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={f.fileUrl}
                        alt={f.caption ?? f.filename ?? "Visuel"}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : f.kind === "video" ? (
                      <video
                        src={f.fileUrl}
                        className="h-full w-full object-cover"
                        muted
                        preload="metadata"
                        controls
                      />
                    ) : (
                      <FileText className="size-10 text-slate-400" />
                    )}
                  </a>
                  <div className="flex flex-1 flex-col gap-1 p-2 text-xs">
                    <p className="line-clamp-2 font-medium text-slate-800 dark:text-slate-100">
                      {annonce?.title ||
                        f.caption ||
                        f.filename ||
                        "Sans titre"}
                    </p>
                    <p className="text-slate-500">
                      {quand(f.createdAt)} · {f.createdByName ?? "Équipe"}
                    </p>
                    <p className="text-slate-500">
                      Suppression le{" "}
                      {quand(libraryExpiresAt(f.createdAt).toISOString())}
                    </p>
                    {tropGrosPourWhatsApp(f) && (
                      <p className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">
                        Plus de 16 Mo : Facebook et Instagram seulement (pas
                        WhatsApp)
                      </p>
                    )}
                    {edition?.id === f.id ? (
                      <div className="space-y-1">
                        <input
                          aria-label="Nom du fichier"
                          value={edition.filename}
                          onChange={(e) =>
                            setEdition({ ...edition, filename: e.target.value })
                          }
                          className="w-full rounded border px-2 py-1"
                          placeholder="Nom"
                        />
                        <textarea
                          aria-label="Légende"
                          value={edition.caption}
                          onChange={(e) =>
                            setEdition({ ...edition, caption: e.target.value })
                          }
                          className="w-full rounded border px-2 py-1"
                          rows={3}
                          placeholder="Légende"
                        />
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => void enregistrer()}
                            disabled={occupe === f.id}
                            className="flex-1 rounded bg-emerald-600 px-2 py-1 text-white disabled:opacity-60"
                          >
                            Enregistrer
                          </button>
                          <button
                            type="button"
                            onClick={() => setEdition(null)}
                            className="flex-1 rounded border px-2 py-1"
                          >
                            Annuler
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setEdition({
                              id: f.id,
                              filename: f.filename ?? "",
                              caption: f.caption ?? "",
                            })
                          }
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded border px-2 py-1 text-slate-600 hover:bg-slate-50"
                        >
                          <Pencil className="size-3" /> Modifier
                        </button>
                        <button
                          type="button"
                          onClick={() => void supprimer(f)}
                          disabled={occupe === f.id}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-red-200 px-2 py-1 text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="size-3" /> Supprimer
                        </button>
                      </div>
                    )}
                    {diffusable && (
                      <button
                        type="button"
                        onClick={() => void basculer(f)}
                        disabled={occupe === f.id}
                        className={cn(
                          "mt-auto inline-flex items-center justify-center gap-1 rounded border px-2 py-1",
                          annonce
                            ? "border-emerald-600 text-emerald-700"
                            : "text-slate-600 hover:bg-slate-50",
                        )}
                      >
                        {occupe === f.id ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : (
                          <Megaphone className="size-3" />
                        )}
                        {annonce
                          ? annonce.active
                            ? "Dans la Diffusion · retirer"
                            : "Dans la Diffusion (inactif) · retirer"
                          : "Ajouter à la Diffusion"}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
