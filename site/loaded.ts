import { useEffect, useState } from "react";

/**
 * A document the site makes from the library's source as it builds, such as a styling contract,
 * loaded when the panel that shows it opens. `slow` is set once it has taken a while, for a
 * skeleton to stand in for it only then. After a failure, `retry` loads it again.
 */
export function useLoaded<Document>(path: string) {
  const [loaded, setLoaded] = useState<{ path: string; document: Document }>();
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // A new path starts with neither flag set. They are cleared as the hook renders, not in the
  // effect, so the last path's flags never show with the new path.
  const [previousPath, setPreviousPath] = useState(path);
  if (path !== previousPath) {
    setPreviousPath(path);
    setFailed(false);
    setSlow(false);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: `retry` loads it once more.
  useEffect(() => {
    const controller = new AbortController();
    const late = setTimeout(() => setSlow(true), 300);
    fetch(path, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`${path} is unavailable`);
        }
        return response.json() as Promise<Document>;
      })
      .then((document) => setLoaded({ path, document }))
      .catch((error) => {
        if (error.name !== "AbortError") {
          setFailed(true);
        }
      })
      .finally(() => clearTimeout(late));
    return () => {
      controller.abort();
      clearTimeout(late);
    };
  }, [path, attempt]);

  return {
    // A document loaded for another path, such as the last component's, is not this one's.
    document: loaded?.path === path ? loaded.document : undefined,
    failed,
    slow,
    retry: () => {
      setFailed(false);
      setSlow(false);
      setAttempt((value) => value + 1);
    },
  };
}
