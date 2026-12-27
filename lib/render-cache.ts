import * as React from "react";

type AsyncReader<Args extends unknown[], Result> = (...args: Args) => Promise<Result>;

/**
 * Shares one read during the render of a page. API routes and scripts have no render: they read every time,
 * so a permission checked before a write is never a remembered one.
 */
export function oncePerRender<Args extends unknown[], Result>(reader: AsyncReader<Args, Result>): AsyncReader<Args, Result> {
  const { cache } = React as { cache?: (fn: typeof reader) => typeof reader };
  return cache ? cache(reader) : reader;
}
