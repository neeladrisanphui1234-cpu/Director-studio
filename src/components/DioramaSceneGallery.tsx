import React, { useMemo, useState } from 'react';
import { Clapperboard, Plus, Search } from 'lucide-react';
import {
  type ActionPresetId,
  type ActionRegistryEntry,
  getActiveCloseUpPresets,
} from '../sim/dioramaRegistry';

export type SceneGalleryCategory =
  | 'All'
  | 'Sea'
  | 'Air'
  | 'Ground'
  | 'Space'
  | 'Urban/Infra';

const GALLERY_CATEGORIES: ReadonlyArray<SceneGalleryCategory> = [
  'All',
  'Sea',
  'Air',
  'Ground',
  'Space',
  'Urban/Infra',
];

function classifyActionPreset(entry: ActionRegistryEntry): Exclude<SceneGalleryCategory, 'All'> {
  const id = entry.id.toUpperCase();
  const terrain = entry.defaults.world.terrain;
  const backdrop = entry.defaults.world.backdrop;
  const text = `${id} ${entry.title} ${entry.subtitle}`.toLowerCase();

  if (terrain === 'orbital_earth' || backdrop === 'orbital_earth' || /orbital|asat|kessler|reentry/.test(text)) {
    return 'Space';
  }
  if (
    backdrop === 'city_blocks' ||
    backdrop === 'fuel_tanks' ||
    backdrop === 'harbor_cranes' ||
    /bridge|cooling_tower|harbor|oil_strike|city_pass|airfield/.test(text)
  ) {
    return 'Urban/Infra';
  }
  if (
    terrain === 'ocean' ||
    /naval|ciws|minefield|sub_|submarine|fleet|strait|carrier|coastal_mine/.test(text)
  ) {
    return 'Sea';
  }
  if (
    /dogfight|air_to_ground|heli_|awacs|cargo_airdrop|stealth_intercept|fpv_drone|air_raid/.test(text)
  ) {
    return 'Air';
  }
  return 'Ground';
}

export interface DioramaSceneGalleryProps {
  onPreviewInStudio?: (presetId: ActionPresetId) => void;
  onAddBeat: (entry: ActionRegistryEntry) => void;
  disabled?: boolean;
}

export const DioramaSceneGallery: React.FC<DioramaSceneGalleryProps> = ({
  onPreviewInStudio,
  onAddBeat,
  disabled = false,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<SceneGalleryCategory>('All');
  const [open, setOpen] = useState(true);

  const items = useMemo(
    () =>
      getActiveCloseUpPresets().map((entry) => ({
        entry,
        category: classifyActionPreset(entry),
      })),
    [],
  );

  const counts = useMemo(() => {
    const map: Record<SceneGalleryCategory, number> = {
      All: items.length,
      Sea: 0,
      Air: 0,
      Ground: 0,
      Space: 0,
      'Urban/Infra': 0,
    };
    for (const item of items) {
      map[item.category] += 1;
    }
    return map;
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(({ entry, category: itemCat }) => {
      if (category !== 'All' && itemCat !== category) return false;
      if (!q) return true;
      return (
        entry.id.toLowerCase().includes(q) ||
        entry.title.toLowerCase().includes(q) ||
        entry.shortLabel.toLowerCase().includes(q) ||
        entry.subtitle.toLowerCase().includes(q) ||
        entry.defaults.world.terrain.toLowerCase().includes(q) ||
        entry.defaults.world.backdrop.toLowerCase().includes(q)
      );
    });
  }, [items, category, query]);

  return (
    <section className="space-y-2.5 rounded-xl border border-amber-400/25 bg-[#0a131f]/80 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 text-left"
        >
          <Clapperboard className="h-3.5 w-3.5 text-amber-300" />
          <span className="text-xs font-semibold text-amber-200">
            3D Scene Gallery ({items.length})
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            {open ? 'Hide' : 'Show'}
          </span>
        </button>

        {open && (
          <div className="relative flex-1 sm:max-w-[240px]">
            <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search presets, terrain..."
              className="w-full rounded-lg border border-white/15 bg-black/50 py-1 pr-2.5 pl-7 text-[11px] text-slate-100 placeholder:text-slate-500 outline-none focus:border-amber-400/60"
            />
          </div>
        )}
      </div>

      {open && (
        <>
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
            {GALLERY_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap transition ${
                    active
                      ? 'border-amber-400/80 bg-amber-500/25 text-amber-200'
                      : 'border-white/10 bg-black/35 text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {cat} <span className="font-mono opacity-75">{counts[cat]}</span>
                </button>
              );
            })}
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/10 bg-black/25 p-4 text-center text-xs text-slate-400">
              No 3D presets match “{query}”.
            </div>
          ) : (
            <div className="grid max-h-[300px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {filtered.map(({ entry, category: itemCat }) => (
                <div
                  key={entry.id}
                  className="flex flex-col justify-between gap-2 rounded-lg border border-white/10 bg-black/40 p-2.5 transition hover:border-amber-400/40"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100 leading-tight">
                        {entry.title}
                      </span>
                      <span className="shrink-0 rounded border border-white/15 bg-slate-900/90 px-1.5 py-0.5 font-mono text-[9px] text-sky-300">
                        {itemCat}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-[10px] text-slate-400">
                      {entry.subtitle}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 pt-0.5 font-mono text-[9px] text-slate-500">
                      <span>{entry.defaults.world.terrain}</span>
                      <span>·</span>
                      <span>{entry.defaults.world.backdrop}</span>
                      <span>·</span>
                      <span>{entry.defaults.duration.toFixed(1)}s</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 pt-1">
                    {onPreviewInStudio && (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onPreviewInStudio(entry.id)}
                        className="flex flex-1 items-center justify-center gap-1 rounded border border-sky-400/40 bg-sky-950/50 px-2 py-1 text-[10px] font-medium text-sky-200 transition hover:bg-sky-900/60 disabled:opacity-40"
                      >
                        <Clapperboard className="h-3 w-3" />
                        <span>Preview in Action Studio</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onAddBeat(entry)}
                      className="flex shrink-0 items-center gap-1 rounded border border-amber-400/60 bg-amber-500/20 px-2 py-1 text-[10px] font-semibold text-amber-100 transition hover:bg-amber-500/35 disabled:opacity-40"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add Beat</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
};
