/** A pull request's preview build (`PUBLIC_PREVIEW=true`, .preview/website.Dockerfile): nothing reaches production. */
export const PREVIEW: boolean = import.meta.env.PUBLIC_PREVIEW === "true";
