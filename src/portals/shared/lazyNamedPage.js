import { lazy } from 'react';

export function lazyNamedPage(importer, exportName) {
  return lazy(async () => {
    const module = await importer();
    const Component = module[exportName];
    if (!Component) throw new Error(`Missing page export "${exportName}".`);
    return { default: Component };
  });
}
