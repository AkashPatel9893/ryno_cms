import { Button } from "@/components/ui/button";
import { CardSkeleton, Skeleton } from "@/components/cms/ops-ui";

/**
 * Loading or error state for a section. While loading it shows grey placeholders in the
 * shape of the content. `inline` is for use inside a card: no panel around it. A whole screen
 * that is still downloading shows PageSkeleton instead (see the workspace).
 */
export function LoadState({
  error,
  retry,
  inline = false,
}: {
  error?: string | null;
  retry: () => void;
  inline?: boolean;
}) {
  if (error) {
    const notDeployed = error === "Not Found";
    if (inline)
      return (
        <p className="dash-empty" role="alert">
          {notDeployed ? "Not available yet." : `Could not load: ${error}.`}{" "}
          <button type="button" className="dash-link" onClick={retry}>
            Try again
          </button>
        </p>
      );
    return (
      <section className="panel" role="alert">
        <h2>
          {notDeployed ? "Not available yet" : "Could not load this section"}
        </h2>
        <p className="muted">
          {notDeployed
            ? "This section needs backend endpoints that are not deployed yet. The rest of the workspace is unaffected."
            : error}
        </p>
        <div className="actions">
          <Button onClick={retry}>Try again</Button>
        </div>
      </section>
    );
  }
  if (inline) return <CardSkeleton rows={3} />;
  return (
    <section className="panel" aria-busy="true">
      <CardSkeleton rows={4} />
    </section>
  );
}

/** Placeholder for a whole screen: a row of number cards over two content cards. */
export function PageSkeleton() {
  return (
    <div
      className="skel-page"
      role="status"
      aria-live="polite"
      aria-label="Loading"
    >
      <div className="skel-kpis">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skel-box">
            <Skeleton width="55%" height={10} />
            <Skeleton width="40%" height={24} />
            <Skeleton width="70%" height={10} />
          </div>
        ))}
      </div>
      <div className="skel-box skel-tall">
        <Skeleton width="30%" height={14} />
        <CardSkeleton rows={4} />
      </div>
    </div>
  );
}
