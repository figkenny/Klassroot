import { useLocation, useNavigate } from "react-router-dom";

export function positiveId(value: string | null): number | null {
  if (!value || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export function updatePageSearch(search: string, changes: Record<string, string | number | null>): string {
  const next = new URLSearchParams(search);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === "") next.delete(key);
    else next.set(key, String(value));
  }
  const result = next.toString();
  return result ? `?${result}` : "";
}

export function usePageQuery() {
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  const update = (changes: Record<string, string | number | null>, replace = false) => {
    const search = updatePageSearch(location.search, changes);
    navigate({ pathname: location.pathname, search, hash: location.hash }, { replace, preventScrollReset: true });
  };
  return { params, update };
}
