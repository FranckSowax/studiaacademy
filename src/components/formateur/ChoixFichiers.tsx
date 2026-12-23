'use client'

import { Upload, X } from 'lucide-react'
import { ACCEPT_DOCUMENTS } from '@/lib/formateur/depots-regles'

const taille = (o: number) => (o >= 1024 * 1024 ? `${(o / 1024 / 1024).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`)

/** Sélection de plusieurs supports, avec retrait un par un. */
export function ChoixFichiers({ id, fichiers, onChange, disabled }: { id: string; fichiers: File[]; onChange: (f: File[]) => void; disabled?: boolean }) {
  return (
    <div>
      <label
        htmlFor={id}
        className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#e5dccd] bg-white px-4 py-6 text-center text-sm text-gray-600 focus-within:border-[#e97e42] hover:border-[#e97e42]"
      >
        <Upload className="h-4 w-4 shrink-0" aria-hidden />
        Choisir des fichiers
        <input
          id={id}
          type="file"
          multiple
          accept={ACCEPT_DOCUMENTS}
          disabled={disabled}
          className="sr-only"
          onChange={(e) => {
            onChange([...fichiers, ...Array.from(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
      </label>
      {fichiers.length > 0 && (
        <ul className="mt-2 space-y-1">
          {fichiers.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm text-gray-700">
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="shrink-0 text-xs text-gray-500">{taille(f.size)}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(fichiers.filter((_, j) => j !== i))}
                aria-label={`Retirer ${f.name}`}
                className="rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
