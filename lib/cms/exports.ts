import { post, downloadResponse } from "@/lib/cms/api";
import type { Period } from "@/lib/cms/types";

export async function download(path: string, fallback = "export.csv") {
  const response = await downloadResponse(path);
  const url = URL.createObjectURL(response.data);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    response.headers["content-disposition"]?.match(/filename="([^"]+)"/)?.[1] ||
    fallback;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Datasets that are global and reject period/market_id params on POST /admin/data/exports. */
const UNSCOPED_DATASETS = new Set(["business_accounts"]);

export async function exportData(
  dataset: string,
  period?: Period | null,
  filters: Record<string, string | boolean | number | null | undefined> = {},
  options?: { marketId?: string | null; fields?: string[] },
) {
  // Strip empty strings & nullish values so backend Pydantic enum/bool validation never 422s.
  const cleanedFilters: Record<string, string | boolean | number> = {};
  for (const [key, val] of Object.entries(filters)) {
    if (val === "" || val === null || val === undefined) continue;
    cleanedFilters[key] = val;
  }

  const body: Record<string, unknown> = {
    dataset,
    format: "csv",
    ...(Object.keys(cleanedFilters).length > 0
      ? { filters: cleanedFilters }
      : {}),
  };

  if (!UNSCOPED_DATASETS.has(dataset)) {
    if (period?.from) body.from_date = period.from;
    if (period?.to) body.to_date = period.to;
    if (options?.marketId) body.market_id = options.marketId;
  }
  if (options?.fields && options.fields.length > 0) {
    body.fields = options.fields;
  }

  const job = await post<{ download_url: string; record_count: number }>(
    "/admin/data/exports",
    body,
    true,
  );
  await download(job.download_url.replace("/api/v1", ""));
  return job.record_count;
}
