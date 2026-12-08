# Sourced by the preview's stages. The app's public origin is the preview's own Fly hostname,
# which only the Machine knows (FLY_APP_NAME); a local run sets PARLOR_ORIGIN itself.
if [ -z "${PARLOR_ORIGIN:-}" ]; then
  : "${FLY_APP_NAME:?Set PARLOR_ORIGIN, or run on a Fly Machine, which sets FLY_APP_NAME}"
  export PARLOR_ORIGIN="https://$FLY_APP_NAME.fly.dev"
fi
