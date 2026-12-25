/** The model maps by name, apart from their colours (./scales): the settings every page reads only need to know the names. */
export const MODEL_FIELDS = ["wind", "temp", "gusts", "cape", "precip", "snow"] as const;
export type ModelFieldId = (typeof MODEL_FIELDS)[number];
/** The radar setting: a field, or the model maps off. */
export type ModelFieldSetting = ModelFieldId | "off";

export const isModelFieldSetting = (v: unknown): v is ModelFieldSetting => v === "off" || (MODEL_FIELDS as readonly unknown[]).includes(v);
