import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import {
  emptyFilters,
  filtersAreActive,
  toggleValue,
  type FilterHabit,
  type PlantFilterState,
  type PlantTrait,
} from "@/data/filters";
import { useOptionalLocation } from "@/hooks/useOptionalLocation";
import { deviceFavorites } from "@/services/deviceFavorites";
import { CatalogProvider } from "@/state/CatalogProvider";
import { FieldQueueFlusher } from "@/state/FieldQueueFlusher";
import { TeamAuthProvider } from "@/state/TeamAuth";

export { useCatalog } from "@/state/CatalogProvider";

type LocationValue = ReturnType<typeof useOptionalLocation>;

const LocationContext = createContext<LocationValue | null>(null);
const FilterContext = createContext<{
  filters: PlantFilterState;
  active: boolean;
  toggleCategory: (category: string) => void;
  toggleFamily: (family: string) => void;
  toggleHabit: (habit: FilterHabit) => void;
  toggleTrait: (trait: import("@/data/filters").PlantTrait) => void;
  clear: () => void;
} | null>(null);

const FavoritesContext = createContext<{
  ready: boolean;
  ids: readonly string[];
  isSaved: (id: string) => boolean;
  toggle: (id: string) => void;
} | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  return (
    <CatalogProvider>
      <TeamAuthProvider>
      <FieldQueueFlusher />
      <LocationProvider>
        <FilterProvider>
          <FavoritesProvider>{children}</FavoritesProvider>
        </FilterProvider>
      </LocationProvider>
      </TeamAuthProvider>
    </CatalogProvider>
  );
}

function LocationProvider({ children }: { children: ReactNode }) {
  const value = useOptionalLocation();
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useUserLocation(): LocationValue {
  const value = useContext(LocationContext);
  if (!value) throw new Error("Location is unavailable outside the app shell.");
  return value;
}

function FilterProvider({ children }: { children: ReactNode }) {
  const [filters, setFilters] = useState<PlantFilterState>(emptyFilters);
  const value = useMemo(
    () => ({
      filters,
      active: filtersAreActive(filters),
      toggleCategory: (category: string) =>
        setFilters((current) => ({ ...current, categories: toggleValue(current.categories, category) })),
      toggleFamily: (family: string) =>
        setFilters((current) => ({ ...current, families: toggleValue(current.families, family) })),
      toggleHabit: (habit: FilterHabit) =>
        setFilters((current) => ({ ...current, habits: toggleValue(current.habits, habit) })),
      toggleTrait: (trait: PlantTrait) =>
        setFilters((current) => ({ ...current, traits: toggleValue(current.traits, trait) })),
      clear: () => setFilters(emptyFilters()),
    }),
    [filters],
  );
  return <FilterContext.Provider value={value}>{children}</FilterContext.Provider>;
}

export function usePlantFilters() {
  const value = useContext(FilterContext);
  if (!value) throw new Error("Filters are unavailable outside the app shell.");
  return value;
}

function FavoritesProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<readonly string[] | null>(null);

  useEffect(() => {
    let active = true;
    deviceFavorites.load().then((saved) => {
      if (active) setIds(saved);
    });
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo(
    () => ({
      ready: ids !== null,
      ids: ids ?? [],
      isSaved: (id: string) => (ids ?? []).includes(id),
      toggle: (id: string) => {
        setIds((current) => {
          const list = current ?? [];
          const next = list.includes(id) ? list.filter((item) => item !== id) : [id, ...list];
          void deviceFavorites.save(next);
          return next;
        });
      },
    }),
    [ids],
  );

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavorites() {
  const value = useContext(FavoritesContext);
  if (!value) throw new Error("Saved plants are unavailable outside the app shell.");
  return value;
}
