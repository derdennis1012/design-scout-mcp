/**
 * Names that come from foreign answers (registry directories, component indexes, font lists) end up in
 * install commands and URLs. Anything that does not match these patterns is dropped, so a hostile entry
 * such as "x; curl ... | sh" never reaches an agent as a command. Install commands are always built here,
 * never copied from a foreign answer.
 */

/** Registry name in the shadcn directory, for example "@animate-ui". */
export const REGISTRY_NAME = /^@[a-z0-9][a-z0-9._-]{0,60}$/i;
/** Component or item name, for example "button" or "backgrounds-bubble". */
export const ITEM_NAME = /^[a-z0-9][a-z0-9._-]{0,99}$/i;
/** Font id or npm package name part, for example "inter". */
export const FONT_ID = /^[a-z0-9][a-z0-9._-]{0,99}$/;
/** Opaque ids that are put into a URL path: Unsplash photo ids, Are.na channel slugs. */
export const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
