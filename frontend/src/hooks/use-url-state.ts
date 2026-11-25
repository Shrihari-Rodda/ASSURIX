/**
 * Filter/sort/pagination state lives in the URL (spec §6) so deep links and
 * back/forward work everywhere.
 */
import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

export function useUrlParam(key: string, fallback: string = ""): [string, (v: string) => void] {
  const [params, setParams] = useSearchParams();
  const value = params.get(key) ?? fallback;
  const setValue = useCallback(
    (v: string) => {
      const next = new URLSearchParams(params);
      if (v === fallback || v === "") next.delete(key);
      else next.set(key, v);
      setParams(next, { replace: false });
    },
    [params, key, fallback, setParams],
  );
  return [value, setValue];
}

export function useUrlParams(): {
  get: (key: string, fallback?: string) => string;
  getMulti: (key: string) => string[];
  set: (key: string, value: string | string[] | null) => void;
} {
  const [params, setParams] = useSearchParams();
  const get = useCallback((key: string, fallback = "") => params.get(key) ?? fallback, [params]);
  const getMulti = useCallback(
    (key: string) => {
      const raw = params.get(key);
      return raw ? raw.split(",").filter(Boolean) : [];
    },
    [params],
  );
  const set = useCallback(
    (key: string, value: string | string[] | null) => {
      const next = new URLSearchParams(params);
      if (value === null || value.length === 0 || value === "") next.delete(key);
      else if (Array.isArray(value)) next.set(key, value.join(","));
      else next.set(key, value);
      setParams(next, { replace: false });
    },
    [params, setParams],
  );
  return { get, getMulti, set };
}
