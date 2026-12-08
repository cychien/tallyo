# Sourced by the preview's stages. The app's public origin is the preview's own, which the workflow
# passes to each target as PREVIEW_ORIGIN; a local run sets PARLOR_ORIGIN or PREVIEW_ORIGIN itself.
: "${PARLOR_ORIGIN:=${PREVIEW_ORIGIN:?Set PREVIEW_ORIGIN to the public origin of the preview, such as http://localhost:8080}}"
export PARLOR_ORIGIN
