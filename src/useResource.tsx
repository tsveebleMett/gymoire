import { useEffect, useState } from "react";
import { Skeleton } from "./components/ui";

export function useResource<T>(load: () => Promise<T>, dependencies: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  // Keep the loaded screen mounted during refresh, preserving calendar selection.
  useEffect(() => {
    let active = true;
    load()
      .then((data) => {
        if (active) setState({ data });
      })
      .catch((error) => {
        if (active) setState({ error: String(error) });
      });
    return () => {
      active = false;
    };
  }, dependencies);
  return state;
}
export function ResourceError({ error }: { error?: string }) {
  return error ? (
    <p role="alert" className="error">
      {error}
    </p>
  ) : (
    <Skeleton />
  );
}
