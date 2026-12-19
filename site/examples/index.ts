import type { ComponentType } from "react";
import { type ComponentName, componentNames } from "../catalogue";

const files = import.meta.glob<ComponentType<never>>("./*.tsx", { eager: true, import: "default" });

/**
 * The example for each component, the default export of the file named after it, such as
 * `accordion.tsx`. The workbench renders it as the preview and shows its source file as the usage
 * code, so the two always match. Each example takes the props its catalogue entry lists, with the
 * same names as the component's own props.
 */
export const examples = Object.fromEntries(
  componentNames.map((name) => {
    const example = files[`./${name}.tsx`];
    if (!example) {
      throw new Error(`Add site/examples/${name}.tsx, the example for ${name}`);
    }
    return [name, example];
  }),
) as Record<ComponentName, ComponentType<never>>;
