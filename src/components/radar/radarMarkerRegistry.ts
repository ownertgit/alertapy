export interface MarkerLike {
  currentHtml: string;
  setIconHtml: (html: string) => void;
  remove: () => void;
}

export type MarkerRegistry<T extends MarkerLike> = Map<string, T>;

export interface MarkerSyncItem {
  id: string;
  html: string;
}

/**
 * Sincroniza marcadores in-place: actualiza el HTML solo cuando cambia,
 * conserva la misma instancia Leaflet y elimina únicamente IDs ausentes.
 */
export function syncDepartmentMarkerRegistry<T extends MarkerLike>(params: {
  registry: MarkerRegistry<T>;
  nextItems: readonly MarkerSyncItem[];
  createMarker: (item: MarkerSyncItem) => T;
}): void {
  const { registry, nextItems, createMarker } = params;
  const activeIds = new Set<string>();

  for (const item of nextItems) {
    activeIds.add(item.id);
    const existing = registry.get(item.id);
    if (existing) {
      if (existing.currentHtml !== item.html) {
        existing.setIconHtml(item.html);
      }
    } else {
      registry.set(item.id, createMarker(item));
    }
  }

  for (const [id, marker] of registry.entries()) {
    if (!activeIds.has(id)) {
      marker.remove();
      registry.delete(id);
    }
  }
}

/**
 * Determina si el popup actualmente abierto debe refrescar su contenido HTML
 * (por ejemplo, al mover el deslizador de horas) sin cerrarlo ni recrearlo.
 */
export function resolveOpenPopupUpdate<T extends { department: { id: string } }>(
  isPopupOpen: boolean,
  openDeptId: string | null,
  departments: readonly T[],
  customPoint: T | null
): T | null {
  if (!isPopupOpen || !openDeptId) return null;
  if (customPoint && customPoint.department.id === openDeptId) {
    return customPoint;
  }
  return departments.find((d) => d.department.id === openDeptId) ?? null;
}
